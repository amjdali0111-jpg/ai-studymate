import { NextResponse } from "next/server";
import { requireUser, enforceRateLimitAsync } from "@/lib/security/auth";
import { handleApiError } from "@/lib/security/errors";

export async function GET(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    await enforceRateLimitAsync(request, "analytics:get", userId, 60, 60_000);
    const view = new URL(request.url).searchParams.get("view") || "full";
    const today = new Date().toISOString().slice(0, 10);
    const fourteenDaysAgo = new Date(Date.now() - 13 * 86400_000).toISOString().slice(0, 10);

    const [
      { data: profile },
      { count: docsCount },
      { data: recentDocs },
      { count: dueReviewsCount },
      { data: attempts },
      { data: todaySessions },
      { data: analyticsRows },
      { data: notifications },
    ] = await Promise.all([
      supabase.from("profiles").select("full_name, learning_goals, learning_level").eq("id", userId).maybeSingle(),
      supabase.from("documents").select("id", { count: "exact", head: true }).eq("user_id", userId),
      supabase
        .from("documents")
        .select("id, title, file_extension, status, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("flashcards")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .lte("due_at", new Date().toISOString()),
      supabase
        .from("quiz_attempts")
        .select("id, percentage, passed, submitted_at, quizzes(title)")
        .eq("user_id", userId)
        .eq("status", "graded")
        .order("submitted_at", { ascending: false })
        .limit(20),
      supabase
        .from("study_sessions")
        .select("id, title, duration_minutes, status, session_type")
        .eq("user_id", userId)
        .eq("scheduled_date", today)
        .limit(8),
      supabase
        .from("learning_analytics")
        .select("*")
        .eq("user_id", userId)
        .gte("metric_date", fourteenDaysAgo)
        .order("metric_date", { ascending: true }),
      supabase
        .from("notifications")
        .select("id, title, body, created_at, is_read")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

    const avgQuizScore =
      attempts && attempts.length > 0
        ? Math.round(
            attempts.reduce((sum, a) => sum + Number(a.percentage || 0), 0) / attempts.length
          )
        : null;

    const sevenDaysAgo = new Date(Date.now() - 6 * 86400_000).toISOString().slice(0, 10);
    const studyMinutes7d = (analyticsRows || [])
      .filter((r) => r.metric_date >= sevenDaysAgo)
      .reduce((sum, r) => sum + Number(r.study_minutes || 0), 0);

    if (view === "dashboard") {
      return NextResponse.json({
        profile,
        stats: {
          documentsCount: docsCount ?? 0,
          dueReviewsCount: dueReviewsCount ?? 0,
          avgQuizScore,
          studyMinutes7d,
        },
        recentDocuments: recentDocs || [],
        todaySessions: todaySessions || [],
        recentNotifications: notifications || [],
      });
    }

    // Aggregate topic mastery strictly from real stored records
    const topicMap = new Map<string, { topic: string; answered: number; correct: number; reviews: number; minutes: number }>();
    const dailyMap = new Map<string, { date: string; minutes: number; reviews: number; questions: number }>();

    for (const r of analyticsRows || []) {
      const t = topicMap.get(r.topic) || { topic: r.topic, answered: 0, correct: 0, reviews: 0, minutes: 0 };
      t.answered += Number(r.questions_answered || 0);
      t.correct += Number(r.questions_correct || 0);
      t.reviews += Number(r.flashcards_reviewed || 0);
      t.minutes += Number(r.study_minutes || 0);
      topicMap.set(r.topic, t);

      const d = dailyMap.get(r.metric_date) || { date: r.metric_date, minutes: 0, reviews: 0, questions: 0 };
      d.minutes += Number(r.study_minutes || 0);
      d.reviews += Number(r.flashcards_reviewed || 0);
      d.questions += Number(r.questions_answered || 0);
      dailyMap.set(r.metric_date, d);
    }

    const byTopic = [...topicMap.values()].map((t) => ({
      ...t,
      accuracy: t.answered > 0 ? Math.round((t.correct / t.answered) * 100) : null,
    }));

    const gradedTopics = byTopic.filter((t) => t.accuracy !== null);
    const weakTopics = gradedTopics.filter((t) => (t.accuracy ?? 0) < 70).sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0));
    const strongTopics = gradedTopics.filter((t) => (t.accuracy ?? 0) >= 80).sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0));

    return NextResponse.json({
      stats: {
        documentsCount: docsCount ?? 0,
        dueReviewsCount: dueReviewsCount ?? 0,
        avgQuizScore,
        studyMinutes14d: (analyticsRows || []).reduce((s, r) => s + Number(r.study_minutes || 0), 0),
        totalFlashcardReviews: (analyticsRows || []).reduce((s, r) => s + Number(r.flashcards_reviewed || 0), 0),
        totalSessionsCompleted: (analyticsRows || []).reduce((s, r) => s + Number(r.sessions_completed || 0), 0),
      },
      byTopic,
      weakTopics,
      strongTopics,
      dailyActivity: [...dailyMap.values()],
      quizHistory: (attempts || []).reverse().map((a) => {
        const quizJoin = a.quizzes as unknown as { title?: string } | Array<{ title?: string }> | null;
        const quizTitle = Array.isArray(quizJoin) ? quizJoin[0]?.title : quizJoin?.title;
        return {
          id: a.id,
          title: quizTitle || "Quiz",
          percentage: Number(a.percentage || 0),
          passed: Boolean(a.passed),
          date: a.submitted_at,
        };
      }),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
