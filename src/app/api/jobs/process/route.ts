import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { processQueuedJobs } from "@/lib/jobs/queue";
import { handleApiError, UnauthorizedError, ServiceNotConfiguredError } from "@/lib/security/errors";
import { isSupabaseAdminConfigured } from "@/lib/env";

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function handleRun(request: Request) {
  try {
    if (!isSupabaseAdminConfigured()) {
      throw new ServiceNotConfiguredError("Supabase Admin Service Role");
    }
    if (!isAuthorizedCron(request)) {
      throw new UnauthorizedError("Valid CRON_SECRET bearer token required.");
    }
    const workerId = `worker-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const summary = await processQueuedJobs(workerId, 3);
    return NextResponse.json({ workerId, ...summary });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = handleRun;
export const POST = handleRun;
