/**
 * SM-2 Spaced Repetition Scheduling Algorithm (pure, testable, UI-independent).
 *
 * Ratings:
 *  1 = Again (complete failure -> reset repetitions, review in 1 day)
 *  2 = Hard  (recalled with difficulty -> modest interval growth, ease penalty)
 *  3 = Good  (normal recall -> standard SM-2 interval)
 *  4 = Easy  (effortless recall -> accelerated interval, ease bonus)
 */

export type ReviewRating = 1 | 2 | 3 | 4;
export type FlashcardStatus = "new" | "learning" | "review" | "mastered";

export interface Sm2State {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  status: FlashcardStatus;
}

export interface Sm2Result extends Sm2State {
  dueAt: Date;
  previousIntervalDays: number;
  previousEase: number;
}

const MIN_EASE_FACTOR = 1.3;
const DAY_MS = 24 * 60 * 60 * 1000;

export function roundEase(value: number): number {
  return Math.max(MIN_EASE_FACTOR, Math.round(value * 100) / 100);
}

export function calculateNextReview(
  current: Sm2State,
  rating: ReviewRating,
  now: Date = new Date()
): Sm2Result {
  const previousIntervalDays = Math.max(0, current.intervalDays);
  const previousEase = roundEase(current.easeFactor || 2.5);

  let easeFactor = previousEase;
  let repetitions = Math.max(0, current.repetitions);
  let lapses = Math.max(0, current.lapses);
  let intervalDays = 1;
  let status: FlashcardStatus = "learning";

  if (rating === 1) {
    // Again: reset streak
    repetitions = 0;
    lapses += 1;
    intervalDays = 1;
    easeFactor = roundEase(previousEase - 0.2);
    status = "learning";
  } else if (rating === 2) {
    // Hard
    easeFactor = roundEase(previousEase - 0.15);
    if (repetitions === 0) {
      intervalDays = 1;
      status = "learning";
    } else if (repetitions === 1) {
      intervalDays = 3;
      status = "review";
    } else {
      intervalDays = Math.max(2, Math.round(previousIntervalDays * 1.2));
      status = intervalDays >= 21 ? "mastered" : "review";
    }
    repetitions += 1;
  } else if (rating === 3) {
    // Good (classic SM-2 progression)
    if (repetitions === 0) {
      intervalDays = 1;
      status = "learning";
    } else if (repetitions === 1) {
      intervalDays = 6;
      status = "review";
    } else {
      intervalDays = Math.max(6, Math.round(previousIntervalDays * easeFactor));
      status = intervalDays >= 21 ? "mastered" : "review";
    }
    repetitions += 1;
  } else {
    // Easy (4)
    easeFactor = roundEase(previousEase + 0.15);
    if (repetitions === 0) {
      intervalDays = 4;
      status = "review";
    } else if (repetitions === 1) {
      intervalDays = 10;
      status = "review";
    } else {
      intervalDays = Math.max(10, Math.round(previousIntervalDays * easeFactor * 1.3));
      status = intervalDays >= 21 ? "mastered" : "review";
    }
    repetitions += 1;
  }

  // Cap single interval at 365 days for practical study planning
  intervalDays = Math.min(365, Math.max(1, intervalDays));
  const dueAt = new Date(now.getTime() + intervalDays * DAY_MS);

  return {
    easeFactor,
    intervalDays,
    repetitions,
    lapses,
    status,
    dueAt,
    previousIntervalDays,
    previousEase,
  };
}
