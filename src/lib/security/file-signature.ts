/**
 * Binary magic-byte & extension validation for uploaded educational materials.
 * Never trusts client-provided Content-Type alone.
 */

export const SUPPORTED_EXTENSIONS = ["pdf", "docx", "pptx", "txt", "jpg", "jpeg", "png", "mp3", "wav"] as const;
export type SupportedExtension = (typeof SUPPORTED_EXTENSIONS)[number];

export const ALLOWED_MIME_BY_EXTENSION: Record<SupportedExtension, string[]> = {
  pdf: ["application/pdf"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  txt: ["text/plain"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  mp3: ["audio/mpeg", "audio/mp3"],
  wav: ["audio/wav", "audio/x-wav", "audio/wave"],
};

export const DEFAULT_MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export function getFileExtension(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  if (parts.length < 2) return "";
  return parts.pop() || "";
}

export function isSupportedExtension(ext: string): ext is SupportedExtension {
  return (SUPPORTED_EXTENSIONS as readonly string[]).includes(ext.toLowerCase());
}

function startsWithBytes(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

export function verifyFileMagicBytes(ext: SupportedExtension, bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;

  switch (ext) {
    case "pdf":
      // %PDF-
      return startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]);
    case "docx":
    case "pptx":
      // OOXML files are ZIP containers (PK\x03\x04 or empty/spanned PK headers)
      return (
        startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
        startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
        startsWithBytes(bytes, [0x50, 0x4b, 0x07, 0x08])
      );
    case "png":
      return startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "jpg":
    case "jpeg":
      return startsWithBytes(bytes, [0xff, 0xd8, 0xff]);
    case "wav":
      // RIFF....WAVE
      return (
        startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46], 0) &&
        startsWithBytes(bytes, [0x57, 0x41, 0x56, 0x45], 8)
      );
    case "mp3":
      // ID3 tag OR MPEG audio frame sync (0xFF 0xE0..0xFF)
      return (
        startsWithBytes(bytes, [0x49, 0x44, 0x33]) ||
        (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
      );
    case "txt": {
      // Reject binary files containing null bytes in the initial sample
      const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
      for (let i = 0; i < sample.length; i++) {
        if (sample[i] === 0x00) return false;
      }
      return true;
    }
    default:
      return false;
  }
}

export interface FileValidationResult {
  valid: boolean;
  extension?: SupportedExtension;
  canonicalMimeType?: string;
  error?: string;
}

export function validateUploadedFile(
  filename: string,
  mimeType: string,
  sizeBytes: number,
  bytes: Uint8Array,
  maxBytes = DEFAULT_MAX_FILE_SIZE_BYTES
): FileValidationResult {
  const ext = getFileExtension(filename);
  if (!isSupportedExtension(ext)) {
    return {
      valid: false,
      error: `Unsupported file type ".${ext || "unknown"}". Supported types: ${SUPPORTED_EXTENSIONS.join(", ")}.`,
    };
  }

  if (sizeBytes <= 0) {
    return { valid: false, error: "File is empty." };
  }

  if (sizeBytes > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return { valid: false, error: `File exceeds the maximum allowed size of ${maxMb} MB.` };
  }

  const normalizedMime = mimeType.toLowerCase().trim();
  const allowedMimes = ALLOWED_MIME_BY_EXTENSION[ext];
  if (normalizedMime && normalizedMime !== "application/octet-stream" && !allowedMimes.includes(normalizedMime)) {
    return {
      valid: false,
      error: `MIME type "${normalizedMime}" does not match file extension ".${ext}".`,
    };
  }

  if (!verifyFileMagicBytes(ext, bytes)) {
    return {
      valid: false,
      error: `File contents do not appear to be a valid .${ext} file.`,
    };
  }

  return {
    valid: true,
    extension: ext,
    canonicalMimeType: allowedMimes[0],
  };
}
