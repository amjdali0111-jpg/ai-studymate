import JSZip from "jszip";
import mammoth from "mammoth";
import { normalizeText, type ExtractedSegment } from "./chunker";

/**
 * Extracts text from TXT files with UTF-8 decoding.
 */
export function extractTxtSegments(buffer: Buffer): ExtractedSegment[] {
  const text = normalizeText(buffer.toString("utf-8"));
  if (!text) return [];
  // Split logical sections separated by markdown headings if present
  const sections = text.split(/(?=^#{1,3}\s+)/m).filter((s) => s.trim().length > 0);
  if (sections.length <= 1) {
    return [{ pageNumber: 1, content: text }];
  }
  return sections.map((sec, i) => {
    const firstLine = sec.split("\n")[0]?.trim() || "";
    const heading = /^#{1,3}\s+/.test(firstLine) ? firstLine.replace(/^#{1,3}\s+/, "").trim() : undefined;
    return {
      pageNumber: i + 1,
      sectionHeading: heading,
      content: normalizeText(sec),
    };
  });
}

/**
 * Extracts text from DOCX preserving structural sections/headings via mammoth.
 */
export async function extractDocxSegments(buffer: Buffer): Promise<ExtractedSegment[]> {
  const result = await mammoth.extractRawText({ buffer });
  const raw = normalizeText(result.value || "");
  if (!raw) return [];

  // Group into logical page-sized sections (~3000 chars) so citations stay navigable
  const paragraphs = raw.split(/\n{2,}/).filter(Boolean);
  const segments: ExtractedSegment[] = [];
  let current: string[] = [];
  let currentLen = 0;
  let sectionIdx = 1;

  for (const para of paragraphs) {
    if (currentLen + para.length > 3000 && current.length > 0) {
      const heading = current[0].length < 100 ? current[0] : undefined;
      segments.push({
        pageNumber: sectionIdx++,
        sectionHeading: heading,
        content: current.join("\n\n"),
      });
      current = [];
      currentLen = 0;
    }
    current.push(para);
    currentLen += para.length;
  }

  if (current.length > 0) {
    const heading = current[0].length < 100 ? current[0] : undefined;
    segments.push({
      pageNumber: sectionIdx,
      sectionHeading: heading,
      content: current.join("\n\n"),
    });
  }

  return segments;
}

/**
 * Extracts slide text from PPTX OOXML archives preserving exact slide numbers.
 */
export async function extractPptxSegments(buffer: Buffer): Promise<ExtractedSegment[]> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      const numB = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      return numA - numB;
    });

  const segments: ExtractedSegment[] = [];
  for (const file of slideFiles) {
    const slideNumber = parseInt(file.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
    const xml = await zip.files[file].async("string");
    // Extract text runs inside <a:t>...</a:t> XML tags safely without executing markup
    const matches = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi)].map((m) =>
      m[1]
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
    );
    const content = normalizeText(matches.join(" "));
    if (content) {
      const heading = matches[0]?.trim().slice(0, 120) || `Slide ${slideNumber}`;
      segments.push({
        slideNumber,
        sectionHeading: heading,
        content,
      });
    }
  }
  return segments;
}

/**
 * Extracts text from PDF preserving page numbers using unpdf (serverless-safe).
 */
export async function extractPdfSegments(buffer: Buffer): Promise<{
  segments: ExtractedSegment[];
  needsOcr: boolean;
}> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = Array.isArray(text) ? text : [String(text || "")];

  const segments: ExtractedSegment[] = [];
  let totalChars = 0;

  pages.forEach((pageContent, idx) => {
    const cleaned = normalizeText(String(pageContent || ""));
    totalChars += cleaned.length;
    if (cleaned) {
      segments.push({
        pageNumber: idx + 1,
        content: cleaned,
      });
    }
  });

  // Heuristic: scanned PDFs typically have almost no embedded text per page
  const avgCharsPerPage = pages.length > 0 ? totalChars / pages.length : 0;
  return {
    segments,
    needsOcr: pages.length > 0 && avgCharsPerPage < 40,
  };
}
