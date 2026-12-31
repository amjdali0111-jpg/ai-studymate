import { z } from "zod";

export const uuidSchema = z.string().uuid();

export const localeSchema = z.enum(["en", "ar"]);
export const aiLanguageSchema = z.enum(["auto", "en", "ar"]);
export const explanationLevelSchema = z.enum(["simple", "intermediate", "advanced"]);
export const themeSchema = z.enum(["light", "dark", "system"]);
export const fontSizeSchema = z.enum(["small", "medium", "large", "xlarge"]);

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(1).max(120).optional(),
  learning_level: z.enum(["beginner", "intermediate", "advanced"]).optional(),
  learning_goals: z.array(z.string().trim().min(1).max(100)).max(10).optional(),
});

export const preferencesUpdateSchema = z.object({
  interface_language: localeSchema.optional(),
  ai_question_language: aiLanguageSchema.optional(),
  ai_answer_language: aiLanguageSchema.optional(),
  explanation_level: explanationLevelSchema.optional(),
  theme: themeSchema.optional(),
  font_size: fontSizeSchema.optional(),
  reduced_motion: z.boolean().optional(),
  high_contrast: z.boolean().optional(),
  keyboard_shortcuts_enabled: z.boolean().optional(),
  onboarding_completed: z.boolean().optional(),
  onboarding_step: z.number().int().min(0).max(5).optional(),
});

export const notificationPreferencesSchema = z.object({
  due_reviews: z.boolean().optional(),
  daily_goals: z.boolean().optional(),
  file_processing: z.boolean().optional(),
  plan_reminders: z.boolean().optional(),
  weekly_summaries: z.boolean().optional(),
});

export const trainingConsentSchema = z.object({
  opted_in: z.boolean(),
  scope: z.enum(["none", "anonymized_feedback", "future_model_improvement"]),
  reason: z.string().trim().max(500).optional(),
});

export const folderCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  parent_id: uuidSchema.nullable().optional(),
});

export const documentPatchSchema = z.object({
  title: z.string().trim().min(1).max(240).optional(),
  folder_id: uuidSchema.nullable().optional(),
});

export const chatRequestSchema = z.object({
  conversation_id: uuidSchema.optional(),
  document_id: uuidSchema.optional(),
  message: z.string().trim().min(1).max(4000),
  mode: z.enum(["chat", "tutor"]).default("chat"),
  explanation_level: explanationLevelSchema.default("intermediate"),
  question_language: aiLanguageSchema.default("auto"),
  answer_language: aiLanguageSchema.default("auto"),
  tutor_action: z.enum(["start", "answer", "hint", "next", "resume"]).optional(),
});

export const quizQuestionTypeSchema = z.enum([
  "mcq",
  "true_false",
  "fill_blank",
  "short_answer",
  "essay",
  "matching",
]);

export const quizGenerateSchema = z.object({
  document_id: uuidSchema,
  title: z.string().trim().min(2).max(240),
  topics: z.array(z.string().trim().min(1).max(100)).max(10).default([]),
  question_count: z.number().int().min(1).max(30).default(6),
  question_types: z.array(quizQuestionTypeSchema).min(1).default(["mcq", "true_false", "short_answer"]),
  difficulty: z.enum(["easy", "intermediate", "hard", "mixed"]).default("intermediate"),
  time_limit_minutes: z.number().int().min(1).max(180).nullable().optional(),
  randomize_questions: z.boolean().default(false),
  randomize_options: z.boolean().default(false),
  passing_score: z.number().min(0).max(100).default(70),
  grading_mode: z.enum(["immediate", "final"]).default("final"),
  language: localeSchema.default("en"),
});

export const flashcardDeckCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(500).default(""),
  topic: z.string().trim().max(100).default("General"),
  document_id: uuidSchema.nullable().optional(),
  language: localeSchema.default("en"),
});

export const flashcardCreateSchema = z.object({
  deck_id: uuidSchema,
  front: z.string().trim().min(1).max(2000),
  back: z.string().trim().min(1).max(4000),
  topic: z.string().trim().max(100).default("General"),
  difficulty: z.enum(["easy", "intermediate", "hard"]).default("intermediate"),
  document_id: uuidSchema.nullable().optional(),
});

export const flashcardReviewSchema = z.object({
  flashcard_id: uuidSchema,
  rating: z.number().int().min(1).max(4),
  response_time_ms: z.number().int().min(0).max(600000).optional(),
});

export const studyPlanCreateSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).default(""),
  daily_goal_minutes: z.number().int().min(10).max(600).default(45),
  weekly_goal_minutes: z.number().int().min(30).max(3600).default(300),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  sessions: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(240),
        topic: z.string().trim().max(100).default("General"),
        session_type: z.enum(["reading", "tutor", "quiz", "flashcards", "review", "summary"]).default("reading"),
        scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        duration_minutes: z.number().int().min(5).max(360).default(30),
        document_id: uuidSchema.nullable().optional(),
        notes: z.string().trim().max(500).default(""),
      })
    )
    .max(60)
    .default([]),
});

export const supportTicketCreateSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  category: z.enum(["general", "documents", "ai", "quizzes", "privacy", "bug", "feature"]).default("general"),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  message: z.string().trim().min(5).max(5000),
});

export const quotaUpdateSchema = z.object({
  user_id: uuidSchema.nullable(),
  monthly_ai_requests: z.number().int().min(0).max(1_000_000),
  monthly_ai_tokens: z.number().int().min(0).max(1_000_000_000),
  max_storage_bytes: z.number().int().min(0).max(100 * 1024 * 1024 * 1024),
  max_file_size_bytes: z.number().int().min(1024).max(100 * 1024 * 1024),
  max_documents: z.number().int().min(0).max(100_000),
});
