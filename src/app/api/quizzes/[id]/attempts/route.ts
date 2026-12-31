import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";
import {
  gradeObjectiveQuestion,
  gradeSubjectiveQuestion,
  type GradableQuestion,
} from "@/lib/quiz/grader";

const submitSchema = z.object({
  mode: z.enum(["immediate", "final"]).default("final"),
  duration_seconds: z.number().int().min(0).optional(),
  answers: z.array(
    z.object({
      question_id: uuidSchema,
      answer: z.unknown(),
    })
  ),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid quiz ID.");
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "quizzes:attempt", userId, 30, 60_000);

    const parsed = submitSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid exam submission.");

    const [{ data: quiz }, { data: questions }] = await Promise.all([
      supabase.from("quizzes").select("*").eq("id", id).eq("user_id", userId).maybeSingle(),
      supabase.from("quiz_questions").select("*").eq("quiz_id", id).eq("user_id", userId),
    ]);

    if (!quiz || !questions) throw new NotFoundError("Quiz not found.");

    const answerMap = new Map(parsed.data.answers.map((a) => [a.question_id, a.answer]));
    const results: Array<{
      question_id: string;
      user_answer: unknown;
      is_correct: boolean;
      score_earned: number;
      score_max: number;
      feedback: string;
      grading_method: "auto" | "ai_rubric";
      correct_answer: unknown;
      topic: string;
    }> = [];

    let totalEarned = 0;
    let totalMax = 0;

    for (const rawQ of questions) {
      const q = rawQ as GradableQuestion & { topic: string };
      const userAnswer = answerMap.get(q.id);
      if (parsed.data.mode === "immediate" && !answerMap.has(q.id)) {
        continue;
      }

      const graded =
        q.question_type === "short_answer" || q.question_type === "essay"
          ? await gradeSubjectiveQuestion(q, userAnswer, userId, quiz.language)
          : gradeObjectiveQuestion(q, userAnswer);

      totalEarned += graded.scoreEarned;
      totalMax += graded.scoreMax;

      results.push({
        question_id: q.id,
        user_answer: userAnswer ?? null,
        is_correct: graded.isCorrect,
        score_earned: graded.scoreEarned,
        score_max: graded.scoreMax,
        feedback: graded.feedback,
        grading_method: graded.gradingMethod,
        correct_answer: q.correct_answer,
        topic: q.topic || "General",
      });
    }

    const percentage = totalMax > 0 ? Math.round((totalEarned / totalMax) * 10000) / 100 : 0;
    const passed = percentage >= Number(quiz.passing_score || 70);

    // If immediate single-question check, return grade directly without closing full attempt
    if (parsed.data.mode === "immediate" && parsed.data.answers.length === 1) {
      return NextResponse.json({ immediateResult: results[0] || null });
    }

    const { data: attempt, error: attErr } = await supabase
      .from("quiz_attempts")
      .insert({
        quiz_id: quiz.id,
        user_id: userId,
        status: "graded",
        grading_mode: parsed.data.mode,
        score_earned: totalEarned,
        score_total: totalMax,
        percentage,
        passed,
        duration_seconds: parsed.data.duration_seconds ?? null,
        submitted_at: new Date().toISOString(),
        summary: {
          total_questions: results.length,
          correct_count: results.filter((r) => r.is_correct).length,
        },
      })
      .select("*")
      .single();

    if (attErr || !attempt) throw attErr || new Error("Failed to save quiz attempt.");

    await supabase.from("quiz_answers").insert(
      results.map((r) => ({
        attempt_id: attempt.id,
        question_id: r.question_id,
        user_id: userId,
        user_answer: r.user_answer,
        is_correct: r.is_correct,
        score_earned: r.score_earned,
        score_max: r.score_max,
        feedback: r.feedback,
        grading_method: r.grading_method,
        graded_at: new Date().toISOString(),
      }))
    );

    // Update real learning analytics per topic
    const today = new Date().toISOString().slice(0, 10);
    const byTopic = new Map<string, { answered: number; correct: number }>();
    for (const r of results) {
      const entry = byTopic.get(r.topic) || { answered: 0, correct: 0 };
      entry.answered += 1;
      if (r.is_correct) entry.correct += 1;
      byTopic.set(r.topic, entry);
    }

    for (const [topic, counts] of byTopic.entries()) {
      const { data: existing } = await supabase
        .from("learning_analytics")
        .select("*")
        .eq("user_id", userId)
        .eq("metric_date", today)
        .eq("topic", topic)
        .eq("skill", "assessment")
        .maybeSingle();

      if (existing) {
        await supabase
          .from("learning_analytics")
          .update({
            quizzes_taken: existing.quizzes_taken + 1,
            questions_answered: existing.questions_answered + counts.answered,
            questions_correct: existing.questions_correct + counts.correct,
            study_minutes: existing.study_minutes + Math.max(1, Math.round((parsed.data.duration_seconds || 60) / 60)),
          })
          .eq("id", existing.id);
      } else {
        await supabase.from("learning_analytics").insert({
          user_id: userId,
          metric_date: today,
          topic,
          skill: "assessment",
          quizzes_taken: 1,
          questions_answered: counts.answered,
          questions_correct: counts.correct,
          study_minutes: Math.max(1, Math.round((parsed.data.duration_seconds || 60) / 60)),
        });
      }
    }

    return NextResponse.json({ attempt, results });
  } catch (err) {
    return handleApiError(err);
  }
}
