import { runChatWithFallback } from "@/lib/ai/orchestrator";

export type QuizQuestionType =
  | "mcq"
  | "true_false"
  | "fill_blank"
  | "short_answer"
  | "essay"
  | "matching";

export interface GradableQuestion {
  id: string;
  question_type: QuizQuestionType;
  prompt: string;
  correct_answer: unknown;
  rubric?: { criteria?: string[]; key_points?: string[] } | null;
  explanation?: string;
  points: number;
  source_citation?: { excerpt?: string; source_location?: string } | null;
}

export interface GradeResult {
  isCorrect: boolean;
  scoreEarned: number;
  scoreMax: number;
  feedback: string;
  gradingMethod: "auto" | "ai_rubric";
}

function normalizeStr(val: unknown): string {
  return String(val ?? "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.,;:!?؟،۔"'`()[\]]/g, "");
}

/**
 * Deterministic grading for all four objective question types:
 * mcq, true_false, fill_blank, matching.
 */
export function gradeObjectiveQuestion(question: GradableQuestion, userAnswer: unknown): GradeResult {
  const max = Number(question.points || 1);

  if (question.question_type === "mcq" || question.question_type === "true_false") {
    const expected = normalizeStr(question.correct_answer);
    const actual = normalizeStr(userAnswer);
    const correct = expected.length > 0 && actual === expected;
    return {
      isCorrect: correct,
      scoreEarned: correct ? max : 0,
      scoreMax: max,
      feedback: correct
        ? question.explanation || "Correct answer."
        : question.explanation || `Expected answer: ${String(question.correct_answer)}.`,
      gradingMethod: "auto",
    };
  }

  if (question.question_type === "fill_blank") {
    const accepted = Array.isArray(question.correct_answer)
      ? question.correct_answer.map(normalizeStr)
      : [normalizeStr(question.correct_answer)];
    const actual = normalizeStr(userAnswer);
    const correct = actual.length > 0 && accepted.includes(actual);
    return {
      isCorrect: correct,
      scoreEarned: correct ? max : 0,
      scoreMax: max,
      feedback: correct
        ? question.explanation || "Correct answer."
        : question.explanation ||
          `Expected: ${Array.isArray(question.correct_answer) ? question.correct_answer.join(" / ") : String(question.correct_answer)}.`,
      gradingMethod: "auto",
    };
  }

  if (question.question_type === "matching") {
    const expectedMap =
      question.correct_answer && typeof question.correct_answer === "object"
        ? (question.correct_answer as Record<string, string>)
        : {};
    const userMap =
      userAnswer && typeof userAnswer === "object" ? (userAnswer as Record<string, string>) : {};
    const keys = Object.keys(expectedMap);
    if (keys.length === 0) {
      return {
        isCorrect: false,
        scoreEarned: 0,
        scoreMax: max,
        feedback: "Invalid matching answer key.",
        gradingMethod: "auto",
      };
    }
    let matched = 0;
    for (const k of keys) {
      if (normalizeStr(userMap[k]) === normalizeStr(expectedMap[k])) matched++;
    }
    const ratio = matched / keys.length;
    const scoreEarned = Math.round(max * ratio * 100) / 100;
    return {
      isCorrect: matched === keys.length,
      scoreEarned,
      scoreMax: max,
      feedback: `${matched}/${keys.length} pairs matched correctly. ${question.explanation || ""}`.trim(),
      gradingMethod: "auto",
    };
  }

  throw new Error(`Question type ${question.question_type} requires rubric grading.`);
}

/**
 * Rubric-based AI grading for subjective questions (short_answer, essay).
 * Grounded strictly in the source excerpt & rubric; clearly discloses advisory nature.
 */
export async function gradeSubjectiveQuestion(
  question: GradableQuestion,
  userAnswer: unknown,
  userId: string,
  language: "en" | "ar" = "en"
): Promise<GradeResult> {
  const max = Number(question.points || 1);
  const answerText = String(userAnswer ?? "").trim();

  if (!answerText) {
    return {
      isCorrect: false,
      scoreEarned: 0,
      scoreMax: max,
      feedback: language === "ar" ? "لم يتم تقديم إجابة." : "No answer was submitted.",
      gradingMethod: "ai_rubric",
    };
  }

  try {
    const res = await runChatWithFallback(
      [
        {
          role: "system",
          content: `You are an objective rubric grader. Grade strictly using the reference answer, rubric criteria, and source excerpt. Respond ONLY in JSON: {"score_ratio": number between 0 and 1, "feedback": "concise explanation in ${language === "ar" ? "Arabic" : "English"}"}`,
        },
        {
          role: "user",
          content: JSON.stringify({
            prompt: question.prompt,
            reference_answer: question.correct_answer,
            rubric: question.rubric || {},
            source_excerpt: question.source_citation?.excerpt || "",
            learner_answer: answerText,
          }),
        },
      ],
      { userId, operation: "quiz_grade", temperature: 0.1, jsonMode: true }
    );

    const parsed = JSON.parse(res.text) as { score_ratio?: number; feedback?: string };
    const ratio = Math.max(0, Math.min(1, Number(parsed.score_ratio ?? 0)));
    const scoreEarned = Math.round(max * ratio * 100) / 100;
    const advisory =
      language === "ar"
        ? " (تقييم استرشادي مبني على معيار التصحيح والمصدر)"
        : " (Advisory AI rubric grade grounded in your source)";

    return {
      isCorrect: ratio >= 0.7,
      scoreEarned,
      scoreMax: max,
      feedback: `${parsed.feedback || ""}${advisory}`.trim(),
      gradingMethod: "ai_rubric",
    };
  } catch {
    return {
      isCorrect: false,
      scoreEarned: 0,
      scoreMax: max,
      feedback:
        language === "ar"
          ? "تعذر تشغيل التصحيح الذكي حاليًا. يرجى مقارنة إجابتك بالإجابة المرجعية."
          : "AI rubric grading is temporarily unavailable. Please compare your response with the reference answer.",
      gradingMethod: "ai_rubric",
    };
  }
}
