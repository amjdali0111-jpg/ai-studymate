import { describe, expect, it } from "vitest";
import { computeRemaining, isQuotaAvailable } from "@/lib/quotas/service";
import { rescheduleDelayedSessions, type SchedulableSession } from "@/lib/planner/scheduler";
import { validateUploadedFile } from "@/lib/security/file-signature";
import { rolesHavePermission, getHighestRole } from "@/lib/security/auth";
import { buildSafeStoragePath, redactSensitiveMetadata, escapeCsvCell } from "@/lib/security/sanitize";
import { checkRateLimit, resetRateLimitsForTest } from "@/lib/security/rate-limit";
import { en } from "@/lib/i18n/dictionaries/en";
import { ar } from "@/lib/i18n/dictionaries/ar";

describe("Quota Calculations", () => {
  it("clamps remaining quota at zero and enforces limits", () => {
    expect(computeRemaining(120, 150)).toBe(30);
    expect(computeRemaining(200, 150)).toBe(0);
    expect(isQuotaAvailable(149, 1, 150)).toBe(true);
    expect(isQuotaAvailable(150, 1, 150)).toBe(false);
  });
});

describe("Study Planner Rescheduler", () => {
  it("preserves completed sessions and reschedules only delayed planned sessions", () => {
    const sessions: SchedulableSession[] = [
      { id: "1", title: "Done", topic: "T", session_type: "reading", scheduled_date: "2026-01-01", duration_minutes: 30, status: "completed", sort_order: 0 },
      { id: "2", title: "Late A", topic: "T", session_type: "quiz", scheduled_date: "2026-01-02", duration_minutes: 30, status: "planned", sort_order: 1 },
      { id: "3", title: "Late B", topic: "T", session_type: "review", scheduled_date: "2026-01-03", duration_minutes: 30, status: "planned", sort_order: 2 },
    ];
    const updates = rescheduleDelayedSessions(sessions, 45, "2026-01-10");
    expect(updates.map((u) => u.id)).toEqual(["2", "3"]);
    expect(updates[0]).toEqual({ id: "2", scheduled_date: "2026-01-10", status: "rescheduled" });
    expect(updates[1]).toEqual({ id: "3", scheduled_date: "2026-01-11", status: "rescheduled" });
  });
});

describe("Security, File Validation, RBAC & Rate Limiting", () => {
  it("accepts valid PDF magic bytes and rejects spoofed PDF", () => {
    const realPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const fakePdf = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]); // MZ executable bytes
    expect(validateUploadedFile("notes.pdf", "application/pdf", realPdf.length, realPdf).valid).toBe(true);
    expect(validateUploadedFile("evil.pdf", "application/pdf", fakePdf.length, fakePdf).valid).toBe(false);
    expect(validateUploadedFile("script.exe", "application/octet-stream", fakePdf.length, fakePdf).valid).toBe(false);
  });

  it("rejects TXT files containing binary null bytes", () => {
    const binary = new Uint8Array([0x41, 0x00, 0x42]);
    expect(validateUploadedFile("fake.txt", "text/plain", binary.length, binary).valid).toBe(false);
  });

  it("enforces RBAC permissions strictly (support cannot access super_admin actions)", () => {
    expect(rolesHavePermission(["support"], "tickets.respond")).toBe(true);
    expect(rolesHavePermission(["support"], "providers.manage")).toBe(false);
    expect(rolesHavePermission(["support"], "quotas.global")).toBe(false);
    expect(rolesHavePermission(["admin"], "users.ban")).toBe(true);
    expect(rolesHavePermission(["admin"], "roles.manage")).toBe(false);
    expect(rolesHavePermission(["super_admin"], "providers.manage")).toBe(true);
    expect(getHighestRole(["support", "admin"])).toBe("admin");
  });

  it("sanitizes storage paths, redacts secrets, and neutralizes CSV injection", () => {
    const userId = "11111111-2222-3333-4444-555555555555";
    const docId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const path = buildSafeStoragePath(userId, docId, "../../etc/passwd;rm -rf.pdf");
    expect(path).not.toContain("..");
    expect(path.startsWith(`${userId}/${docId}/`)).toBe(true);

    const redacted = redactSensitiveMetadata({ api_key: "sk-123", safe: "ok", nested: { password: "pw" } });
    expect(redacted.api_key).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).password).toBe("[REDACTED]");
    expect(redacted.safe).toBe("ok");

    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe(`"'=CMD|' /C calc'!A0"`);
  });

  it("blocks requests exceeding sliding-window rate limit", () => {
    resetRateLimitsForTest();
    expect(checkRateLimit("k", 2, 10_000, 1000).allowed).toBe(true);
    expect(checkRateLimit("k", 2, 10_000, 2000).allowed).toBe(true);
    const blocked = checkRateLimit("k", 2, 10_000, 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(checkRateLimit("k", 2, 10_000, 12_000).allowed).toBe(true);
  });

  it("maintains exact key parity between English and Arabic i18n dictionaries", () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(ar.nav).sort()).toEqual(Object.keys(en.nav).sort());
    expect(Object.keys(ar.settings.tabs).sort()).toEqual(Object.keys(en.settings.tabs).sort());
    expect(ar.landing.features.length).toBe(en.landing.features.length);
  });
});
