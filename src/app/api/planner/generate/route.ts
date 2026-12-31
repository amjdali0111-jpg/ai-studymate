import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { localeSchema } from "@/lib/security/validation";
import { enforceAiQuota, recordAiUsage } from "@/lib/quotas/service";
import { runChatWithFallback } from "@/lib/ai/orchestrator";

const generatePlanSchema = z.object({
  title: z.string().trim().min(2).max(200),
  subjects: z.array(z.string().trim().min(1).max(120)).min(1).max(12),
  daily_goal_minutes: z.number().int().min(15).max(480).default(45),
  days: z.number().int().min(3).max(30).default(7),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  include_reviews: z.boolean().default(true),
  language: localeSchema.default("en"),
});

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "planner:generate", userId, 10, 60_000);
    const parsed = generatePlanSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid AI study plan parameters.");
    const cfg = parsed.data;

    await enforceAiQuota(userId, 1000);

    const { count: dueCardsCount } = await supabase
      .from("flashcards")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .lte("due_at", new Date().toISOString());

    const langLabel = cfg.language === "ar" ? "Arabic (العربية)" : "English";
    const aiRes = await runChatWithFallback(
      [
        {
          role: "system",
          content: `Create a practical, editable study plan in ${langLabel}.
Return ONLY JSON:
{
  "assumptions": ["explicit assumption 1", "explicit assumption 2"],
  "sessions": [
    {
      "title": "string",
      "topic": "string",
      "session_type": "reading" | "tutor" | "quiz" | "flashcards" | "review" | "summary",
      "day_offset": 0,
      "duration_minutes": 30
    }
  ]
}
Keep each day's total duration <= ${cfg.daily_goal_minutes} minutes across ${cfg.days} days (day_offset 0..${cfg.days - 1}). Include spaced-repetition review sessions when requested.`,
        },
        {
          role: "user",
          content: JSON.stringify({
            title: cfg.title,
            subjects: cfg.subjects,
            daily_goal_minutes: cfg.daily_goal_minutes,
            days: cfg.days,
            include_reviews: cfg.include_reviews,
            current_due_flashcards: dueCardsCount ?? 0,
          }),
        },
      ],
      { userId, operation: "plan_generate", temperature: 0.3, jsonMode: true }
    );

    await recordAiUsage(userId, 1, aiRes.tokensIn + aiRes.tokensOut);

    const generated = JSON.parse(aiRes.text) as {
      assumptions?: string[];
      sessions?: Array<{
        title: string;
        topic?: string;
        session_type?: string;
        day_offset?: number;
        duration_minutes?: number;
      }>;
    };

    const validTypes = new Set(["reading", "tutor", "quiz", "flashcards", "review", "summary"]);
    const [y, m, d] = cfg.start_date.split("-").map(Number);
    const endDt = new Date(Date.UTC(y, m - 1, d + cfg.days - 1)).toISOString().slice(0, 10);

    const { data: plan, error: pErr } = await supabase
      .from("study_plans")
      .insert({
        user_id: userId,
        title: cfg.title,
        is_ai_generated: true,
        assumptions:
          generated.assumptions && generated.assumptions.length > 0
            ? generated.assumptions
            : [`Daily cap of ${cfg.daily_goal_minutes} minutes over ${cfg.days} days.`],
        daily_goal_minutes: cfg.daily_goal_minutes,
        weekly_goal_minutes: cfg.daily_goal_minutes * Math.min(7, cfg.days),
        start_date: cfg.start_date,
        end_date: endDt,
        status: "active",
      })
      .select("*")
      .single();

    if (pErr || !plan) throw pErr || new Error("Failed to save generated study plan.");

    const sessionRows = (generated.sessions || [])
      .filter((s) => s.title)
      .slice(0, 60)
      .map((s, idx) => {
        const offset = Math.max(0, Math.min(cfg.days - 1, Number(s.day_offset || 0)));
        const scheduledDate = new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
        return {
          plan_id: plan.id,
          user_id: userId,
          title: s.title,
          topic: s.topic || cfg.subjects[0],
          session_type: validTypes.has(String(s.session_type)) ? s.session_type : "reading",
          scheduled_date: scheduledDate,
          duration_minutes: Math.max(10, Math.min(cfg.daily_goal_minutes, Number(s.duration_minutes || 25))),
          status: "planned",
          sort_order: idx,
        };
      });

    const { data: sessions } =
      sessionRows.length > 0
        ? await supabase.from("study_sessions").insert(sessionRows).select("*")
        : { data: [] };

    return NextResponse.json({ plan, sessions: sessions || [] }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
