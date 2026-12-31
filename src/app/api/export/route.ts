import { NextResponse } from "next/server";
import JSZip from "jszip";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError } from "@/lib/security/errors";
import { logAuditEvent } from "@/lib/audit/logger";

export async function GET(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "export:get", userId, 5, 60_000);

    const [
      profile,
      preferences,
      notificationPreferences,
      trainingConsents,
      documents,
      folders,
      conversations,
      messages,
      quizzes,
      quizQuestions,
      quizAttempts,
      flashcardDecks,
      flashcards,
      flashcardReviews,
      studyPlans,
      studySessions,
      analytics,
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("user_preferences").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("notification_preferences").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("training_consents").select("*").eq("user_id", userId),
      supabase.from("documents").select("id, folder_id, title, original_filename, mime_type, file_extension, file_size_bytes, status, page_count, word_count, created_at").eq("user_id", userId),
      supabase.from("document_folders").select("*").eq("user_id", userId),
      supabase.from("conversations").select("*").eq("user_id", userId),
      supabase.from("messages").select("*").eq("user_id", userId),
      supabase.from("quizzes").select("*").eq("user_id", userId),
      supabase.from("quiz_questions").select("*").eq("user_id", userId),
      supabase.from("quiz_attempts").select("*, quiz_answers(*)").eq("user_id", userId),
      supabase.from("flashcard_decks").select("*").eq("user_id", userId),
      supabase.from("flashcards").select("*").eq("user_id", userId),
      supabase.from("flashcard_reviews").select("*").eq("user_id", userId),
      supabase.from("study_plans").select("*").eq("user_id", userId),
      supabase.from("study_sessions").select("*").eq("user_id", userId),
      supabase.from("learning_analytics").select("*").eq("user_id", userId),
    ]);

    const zip = new JSZip();
    zip.file(
      "README.txt",
      [
        "AI StudyMate — Personal Data Export",
        `Exported at: ${new Date().toISOString()}`,
        "",
        "Contains your profile, preferences, notification settings, consent history,",
        "document metadata, conversations, quizzes, attempts, flashcards, reviews,",
        "study plans, sessions, and learning analytics in JSON format.",
        "Original binary uploaded files can be downloaded individually from your Library.",
      ].join("\n")
    );
    zip.file("profile.json", JSON.stringify(profile.data, null, 2));
    zip.file("preferences.json", JSON.stringify({ user_preferences: preferences.data, notification_preferences: notificationPreferences.data }, null, 2));
    zip.file("training_consents.json", JSON.stringify(trainingConsents.data || [], null, 2));
    zip.file("documents.json", JSON.stringify({ folders: folders.data || [], documents: documents.data || [] }, null, 2));
    zip.file("conversations.json", JSON.stringify({ conversations: conversations.data || [], messages: messages.data || [] }, null, 2));
    zip.file("quizzes.json", JSON.stringify({ quizzes: quizzes.data || [], questions: quizQuestions.data || [], attempts: quizAttempts.data || [] }, null, 2));
    zip.file("flashcards.json", JSON.stringify({ decks: flashcardDecks.data || [], cards: flashcards.data || [], reviews: flashcardReviews.data || [] }, null, 2));
    zip.file("study_plans.json", JSON.stringify({ plans: studyPlans.data || [], sessions: studySessions.data || [] }, null, 2));
    zip.file("learning_analytics.json", JSON.stringify(analytics.data || [], null, 2));

    const archive = await zip.generateAsync({ type: "uint8array" });

    await logAuditEvent({
      actorId: userId,
      actorRole: "user",
      action: "account.export",
      targetType: "profiles",
      targetId: userId,
      outcome: "success",
    });

    return new NextResponse(Buffer.from(archive), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="ai-studymate-export-${new Date().toISOString().slice(0, 10)}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
