/**
 * Sanitization helpers to prevent path traversal, XSS, and sensitive log leaks.
 */

const SECRET_KEY_PATTERN = /(api[_-]?key|token|secret|password|authorization|cookie|service[_-]?role)/i;

export function sanitizeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "file";
  const cleaned = base
    .normalize("NFKD")
    .replace(/[^\w.\-\u0600-\u06FF ]+/g, "_")
    .replace(/\s+/g, "_")
    .replace(/\.{2,}/g, ".")
    .slice(0, 120);
  return cleaned || "document";
}

export function buildSafeStoragePath(userId: string, documentId: string, originalFilename: string): string {
  const safeUser = userId.replace(/[^a-f0-9-]/gi, "");
  const safeDoc = documentId.replace(/[^a-f0-9-]/gi, "");
  const safeName = sanitizeFilename(originalFilename);
  return `${safeUser}/${safeDoc}/${safeName}`;
}

export function sanitizeText(input: string, maxLength = 5000): string {
  return input
    .replace(/\u0000/g, "")
    .trim()
    .slice(0, maxLength);
}

export function redactSensitiveMetadata(
  input: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  if (!input || typeof input !== "object") return {};
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SECRET_KEY_PATTERN.test(key)) {
      result[key] = "[REDACTED]";
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      result[key] = redactSensitiveMetadata(value as Record<string, unknown>);
    } else if (typeof value === "string" && value.length > 500) {
      result[key] = value.slice(0, 500) + "...[truncated]";
    } else {
      result[key] = value;
    }
  }
  return result;
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}
