import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { quizGenerateSchema } from "@/lib/security/validation";
import { enforceAiQuota, recordAiUsage } from "@/lib/quotas/service";
import { runChatWithFallback } from "@/lib/ai/orchestrator";

export async function GET() {
  try {
    const { supabase, userId } = await requireUser();
    const { data: quizzes, error } = await supabase
      .from("quizzes")
      .select("*, documents(title), quiz_attempts(id, percentage, passed, status, submitted_at)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json({ quizzes: quizzes || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "quizzes:generate", userId, 10, 60_000);

    const parsed = quizGenerateSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new ValidationError("Invalid quiz configuration.", { issues: parsed.error.flatten().fieldErrors });
    }
    const cfg = parsed.data;

    const { data: doc } = await supabase
      .from("documents")
      .select("id, title, status")
      .eq("id", cfg.document_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!doc) throw new NotFoundError("Source document not found.");
    if (doc.status !== "ready") {
      throw new ValidationError("Source document must be processed before generating a quiz.");
    }

    await enforceAiQuota(userId, 1500);

    const { data: chunks } = await supabase
      .from("document_chunks")
      .select("source_location, content, page_number, slide_number")
      .eq("document_id", doc.id)
      .eq("user_id", userId)
      .order("chunk_index", { ascending: true })
      .limit(16);

    if (!chunks || chunks.length === 0) {
      throw new ValidationError("No indexed content found for this document.");
    }

    const excerptText = chunks
      .map((c) => `[${c.source_location}] ${c.content}`)
      .join("\n\n")
      .slice(0, 12000);

    const langLabel = cfg.language === "ar" ? "Arabic (العربية)" : "English";
    const aiRes = await runChatWithFallback(
      [
        {
          role: "system",
          content: `Generate a customizable exam strictly grounded in the provided excerpts.
Language: ${langLabel}.
Return ONLY valid JSON with shape:
{
  "questions": [
    {
      "question_type": one of ${JSON.stringify(cfg.question_types)},
      "prompt": "string",
      "options": array of strings (for mcq, true_false; for matching, array of {"left":"...","right":"..."}),
      "correct_answer": string (for mcq/true_false/fill_blank/short_answer/essay) OR object mapping left->right (for matching),
      "rubric": { "key_points": ["..."] },
      "explanation": "string",
      "topic": "string",
      "difficulty": "easy" | "intermediate" | "hard",
      "points": 1,
      "source_citation": { "source_location": "exact [location] from excerpt", "excerpt": "short quote" }
    }
  ]
}
Never invent facts or source locations absent from the excerpts. Generate exactly ${cfg.question_count} questions distributed across ${cfg.question_types.join(", ")}.`,
        },
        {
          role: "user",
          content: `Title: ${cfg.title}\nDifficulty: ${cfg.difficulty}\nFocus Topics: ${cfg.topics.join(", ") || "All covered topics"}\n\nEXCERPTS:\n${excerptText}`,
        },
      ],
      { userId, operation: "quiz_generate", temperature: 0.3, maxTokens: 3500, jsonMode: true }
    );

    await recordAiUsage(userId, 1, aiRes.tokensIn + aiRes.tokensOut);

    const generated = JSON.parse(aiRes.text) as {
      questions?: Array<{
        question_type: string;
        prompt: string;
        options?: unknown[];
        correct_answer: unknown;
        rubric?: Record<string, unknown>;
        explanation?: string;
        topic?: string;
        difficulty?: string;
        points?: number;
        source_citation?: Record<string, unknown>;
      }>;
    };

    const validQuestions = (generated.questions || []).filter(
      (q) => q && q.prompt && q.correct_answer !== undefined
    );

    if (validQuestions.length === 0) {
      throw new Error("AI provider did not return valid quiz questions. Please retry.");
    }

    const { data: quiz, error: quizErr } = await supabase
      .from("quizzes")
      .insert({
        user_id: userId,
        document_id: doc.id,
        title: cfg.title,
        language: cfg.language,
        difficulty: cfg.difficulty,
        grading_mode: cfg.grading_mode,
        passing_score: cfg.passing_score,
        time_limit_minutes: cfg.time_limit_minutes ?? null,
        randomize_questions: cfg.randomize_questions,
        randomize_options: cfg.randomize_options,
        total_questions: validQuestions.length,
        config: { topics: cfg.topics, question_types: cfg.question_types },
      })
      .select("*")
      .single();

    if (quizErr || !quiz) throw quizErr || new Error("Failed to save quiz.");

    const qRows = validQuestions.map((q, idx) => ({
      quiz_id: quiz.id,
      user_id: userId,
      question_index: idx,
      question_type: cfg.question_types.includes(q.question_type as (typeof cfg.question_types)[number])
        ? q.question_type
        : cfg.question_types[0],
      prompt: q.prompt,
      options: q.options ?? [],
      correct_answer: q.correct_answer,
      rubric: q.rubric ?? {},
      explanation: q.explanation || "",
      topic: q.topic || "General",
      difficulty:
        q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : "intermediate",
      points: Math.max(1, Number(q.points || 1)),
      source_citation: q.source_citation ?? {},
    }));

    const { data: savedQuestions, error: qErr } = await supabase
      .from("quiz_questions")
      .insert(qRows)
      .select("*");

    if (qErr) throw qErr;

    return NextResponse.json({ quiz, questions: savedQuestions || [] }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
