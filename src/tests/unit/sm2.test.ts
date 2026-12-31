import { describe, expect, it } from "vitest";
import { calculateNextReview, type Sm2State } from "@/lib/spaced-repetition/sm2";

const baseCard: Sm2State = {
  easeFactor: 2.5,
  intervalDays: 0,
  repetitions: 0,
  lapses: 0,
  status: "new",
};

describe("SM-2 Spaced Repetition Scheduler", () => {
  const fixedNow = new Date("2026-01-01T00:00:00.000Z");

  it("progresses Good ratings through 1 -> 6 -> EF*6 days", () => {
    const r1 = calculateNextReview(baseCard, 3, fixedNow);
    expect(r1.intervalDays).toBe(1);
    expect(r1.repetitions).toBe(1);
    expect(r1.status).toBe("learning");

    const r2 = calculateNextReview(r1, 3, fixedNow);
    expect(r2.intervalDays).toBe(6);
    expect(r2.repetitions).toBe(2);
    expect(r2.status).toBe("review");

    const r3 = calculateNextReview(r2, 3, fixedNow);
    expect(r3.intervalDays).toBe(15);
    expect(r3.repetitions).toBe(3);

    const r4 = calculateNextReview(r3, 3, fixedNow);
    expect(r4.intervalDays).toBeGreaterThanOrEqual(21);
    expect(r4.status).toBe("mastered");
  });

  it("resets repetitions and increments lapses on Again rating", () => {
    const mature: Sm2State = {
      easeFactor: 2.5,
      intervalDays: 30,
      repetitions: 5,
      lapses: 0,
      status: "mastered",
    };
    const next = calculateNextReview(mature, 1, fixedNow);
    expect(next.intervalDays).toBe(1);
    expect(next.repetitions).toBe(0);
    expect(next.lapses).toBe(1);
    expect(next.easeFactor).toBe(2.3);
    expect(next.status).toBe("learning");
  });

  it("never drops ease factor below 1.3", () => {
    const lowEase: Sm2State = {
      easeFactor: 1.35,
      intervalDays: 2,
      repetitions: 1,
      lapses: 3,
      status: "learning",
    };
    const next = calculateNextReview(lowEase, 1, fixedNow);
    expect(next.easeFactor).toBe(1.3);
  });

  it("increases ease factor and interval on Easy rating", () => {
    const next = calculateNextReview(baseCard, 4, fixedNow);
    expect(next.easeFactor).toBe(2.65);
    expect(next.intervalDays).toBe(4);
    expect(next.dueAt.toISOString()).toBe("2026-01-05T00:00:00.000Z");
  });
});
