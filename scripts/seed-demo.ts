/**
 * OPTIONAL Development Demo Seed Script
 * ---------------------------------------------------------------------------
 * NEVER executed automatically. Production databases start completely empty.
 * To run locally for testing:
 *   ALLOW_DEMO_SEED=true NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/seed-demo.ts
 */

import { createClient } from "@supabase/supabase-js";

async function main() {
  if (process.env.ALLOW_DEMO_SEED !== "true") {
    console.error("Refusing to seed: set ALLOW_DEMO_SEED=true explicitly.");
    process.exit(1);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const email = "demo-learner@example.invalid";
  const password = `Demo-${Math.random().toString(36).slice(2, 14)}!A1`;

  const { data: userRes, error: userErr } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Demo Learner (Development Only)" },
  });

  if (userErr || !userRes.user) {
    console.error("Failed to create demo user:", userErr?.message);
    process.exit(1);
  }

  const userId = userRes.user.id;
  await supabase.from("document_folders").insert({ user_id: userId, name: "Demo — Biology Basics" });
  await supabase.from("flashcard_decks").insert({
    user_id: userId,
    title: "Demo — Cellular Energy",
    topic: "Biology",
    language: "en",
  });

  console.log("Optional development demo seed completed for fictional user:", email);
  console.log("Remove this user via Supabase Auth admin when finished testing.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
