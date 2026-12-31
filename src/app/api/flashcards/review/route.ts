import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { flashcardReviewSchema } from "@/lib/security/validation";
import { calculateNextReview, type ReviewRating } from "@/lib/spaced-repetition/sm2";

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "flashcards:review", userId, 120, 60_000);
    const parsed = flashcardReviewSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid review rating.");

    const { data: card } = await supabase
      .from("flashcards")
      .select("*")
      .eq("id", parsed.data.flashcard_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!card) throw new NotFoundError("Flashcard not found.");

    const next = calculateNextReview(
      {
        easeFactor: Number(card.ease_factor || 2.5),
        intervalDays: Number(card.interval_days || 0),
        repetitions: Number(card.repetitions || 0),
        lapses: Number(card.lapses || 0),
        status: card.status,
      },
      parsed.data.rating as ReviewRating
    );

    const [{ data: updated }, { error: revErr }] = await Promise.all([
      supabase
        .from("flashcards")
        .update({
          ease_factor: next.easeFactor,
          interval_days: next.intervalDays,
          repetitions: next.repetitions,
          lapses: next.lapses,
          status: next.status,
          due_at: next.dueAt.toISOString(),
          last_reviewed_at: new Date().toISOString(),
        })
        .eq("id", card.id)
        .eq("user_id", userId)
        .select("*")
        .single(),
      supabase.from("flashcard_reviews").insert({
        flashcard_id: card.id,
        user_id: userId,
        rating: parsed.data.rating,
        previous_interval_days: next.previousIntervalDays,
        new_interval_days: next.intervalDays,
        previous_ease: next.previousEase,
        new_ease: next.easeFactor,
        response_time_ms: parsed.data.response_time_ms ?? null,
      }),
    ]);

    if (revErr) throw revErr;

    // Record real spaced-repetition activity in learning_analytics
    const today = new Date().toISOString().slice(0, 10);
    const topic = card.topic || "General";
    const { data: existing } = await supabase
      .from("learning_analytics")
      .select("*")
      .eq("user_id", userId)
      .eq("metric_date", today)
      .eq("topic", topic)
      .eq("skill", "recall")
      .maybeSingle();

    if (existing) {
      await supabase
        .from("learning_analytics")
        .update({
          flashcards_reviewed: existing.flashcards_reviewed + 1,
          study_minutes: existing.study_minutes + 1,
        })
        .eq("id", existing.id);
    } else {
      await supabase.from("learning_analytics").insert({
        user_id: userId,
        metric_date: today,
        topic,
        skill: "recall",
        flashcards_reviewed: 1,
        study_minutes: 1,
      });
    }

    return NextResponse.json({ card: updated, schedule: next });
  } catch (err) {
    return handleApiError(err);
  }
}
