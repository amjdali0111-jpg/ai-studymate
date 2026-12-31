export interface SchedulableSession {
  id: string;
  title: string;
  topic: string;
  session_type: "reading" | "tutor" | "quiz" | "flashcards" | "review" | "summary";
  scheduled_date: string; // YYYY-MM-DD
  duration_minutes: number;
  status: "planned" | "in_progress" | "completed" | "skipped" | "rescheduled";
  sort_order: number;
}

function addDaysIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Pure, testable rescheduler for delayed study sessions.
 * ALWAYS preserves completed and in_progress sessions untouched.
 */
export function rescheduleDelayedSessions(
  sessions: SchedulableSession[],
  dailyGoalMinutes: number,
  todayIso: string
): Array<{ id: string; scheduled_date: string; status: "rescheduled" }> {
  const safeDailyCap = Math.max(15, dailyGoalMinutes);
  const usedMinutesByDate = new Map<string, number>();

  const delayed: SchedulableSession[] = [];
  for (const s of sessions) {
    if (s.status === "completed" || s.status === "in_progress") {
      usedMinutesByDate.set(
        s.scheduled_date,
        (usedMinutesByDate.get(s.scheduled_date) || 0) + s.duration_minutes
      );
      continue;
    }
    if ((s.status === "planned" || s.status === "rescheduled") && s.scheduled_date < todayIso) {
      delayed.push(s);
    } else if (s.status === "planned" || s.status === "rescheduled") {
      usedMinutesByDate.set(
        s.scheduled_date,
        (usedMinutesByDate.get(s.scheduled_date) || 0) + s.duration_minutes
      );
    }
  }

  delayed.sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date) || a.sort_order - b.sort_order);

  const updates: Array<{ id: string; scheduled_date: string; status: "rescheduled" }> = [];
  let cursorDate = todayIso;

  for (const session of delayed) {
    let attempts = 0;
    while (attempts < 60) {
      const used = usedMinutesByDate.get(cursorDate) || 0;
      if (used + session.duration_minutes <= safeDailyCap || used === 0) {
        usedMinutesByDate.set(cursorDate, used + session.duration_minutes);
        updates.push({ id: session.id, scheduled_date: cursorDate, status: "rescheduled" });
        break;
      }
      cursorDate = addDaysIso(cursorDate, 1);
      attempts++;
    }
  }

  return updates;
}
