import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import { readUpload } from "@/lib/storage";
import { logger } from "@/lib/logger";
import { streamZip, storageKeyOf } from "@/server/services/export-zip";
import {
  listAllAdmissions,
  type AdmissionDocument,
} from "@/server/services/admission-document-service";

/**
 * Real, server-generated PDFs — one per student, zipped.
 *
 * The single-student download and the "all on one page" download both print
 * from the browser, which cannot hand back a *separate* file per learner. The
 * office asked for exactly that ("sabhi students ke alag-alag PDF ki ZIP"), so
 * here we draw each record into its own PDF with `pdf-lib` and stream them into
 * a ZIP. `pdf-lib` is pure JS — no headless browser, no native binary, no wasm —
 * so it survives the standalone build on the VPS where Playwright's browser is
 * not installed.
 *
 * Helvetica (a StandardFont) can only encode WinAnsi, so any text drawn is first
 * passed through `clean()` — a Devanagari name or an emoji would otherwise throw
 * and, mid-stream, abort the whole download. Each learner is also rendered in
 * its own try/catch so one unprintable record can't take the rest down with it.
 */

const PAGE = { w: 595.28, h: 841.89 }; // A4 portrait, points
const MARGIN = 46;
const CONTENT_W = PAGE.w - MARGIN * 2;
const TOP = PAGE.h - 50;
const BOTTOM = 54;
const LABEL_W = 162;
const LINE_H = 14;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  } catch {
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }
}

/** Keep only what Helvetica's WinAnsi encoding can draw; normalise the common
 *  typographic characters first so they survive rather than vanish. */
function clean(v: string | number | null | undefined): string {
  if (v == null) return "";
  const s = String(v)
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014\u2015]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u20B9/g, "Rs.")
    .replace(/[\u00A0\u202F\u2007\u2009]/g, " ")
    .replace(/[\u2022\u25CF]/g, "-");
  return Array.from(s)
    .filter((ch) => {
      const c = ch.codePointAt(0)!;
      if (c === 9) return true; // tab
      if (c < 0x20) return false; // other control chars
      if (c >= 0x7f && c <= 0x9f) return false; // C1 controls WinAnsi can't draw
      return c <= 0xff; // drop anything above Latin-1 (Devanagari, emoji, …)
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/** Wrap text to a width, hard-breaking any single token that itself overflows. */
function wrap(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const out: string[] = [];
  let line = "";
  const push = () => {
    out.push(line);
    line = "";
  };
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (font.widthOfTextAtSize(word, size) > maxW && word.length > 1) {
      let i = 1;
      while (i < word.length && font.widthOfTextAtSize(word.slice(0, i + 1), size) <= maxW) i += 1;
      if (line) push();
      out.push(word.slice(0, i));
      word = word.slice(i);
    }
    const test = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(test, size) > maxW) {
      push();
      line = word;
    } else {
      line = test;
    }
  }
  if (line) push();
  return out.length ? out : [""];
}

/** A tiny stateful layout engine over one PDFDocument: a cursor that flows down
 *  the page and starts a new one when it runs out of room. */
class Sheet {
  page: PDFPage;
  y = TOP;
  constructor(
    private readonly pdf: PDFDocument,
    readonly font: PDFFont,
    readonly bold: PDFFont,
  ) {
    this.page = pdf.addPage([PAGE.w, PAGE.h]);
  }

  private ensure(need: number) {
    if (this.y - need < BOTTOM) {
      this.page = this.pdf.addPage([PAGE.w, PAGE.h]);
      this.y = TOP;
    }
  }

  section(title: string) {
    this.ensure(30);
    this.y -= 10;
    this.page.drawText(clean(title), {
      x: MARGIN,
      y: this.y - 11,
      size: 11,
      font: this.bold,
      color: rgb(0.1, 0.1, 0.1),
    });
    this.y -= 16;
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: MARGIN + CONTENT_W, y: this.y },
      thickness: 0.75,
      color: rgb(0.82, 0.82, 0.82),
    });
    this.y -= 8;
  }

  row(label: string, value: string | number | null | undefined) {
    const text = clean(value) || "—";
    const valueX = MARGIN + LABEL_W;
    const lines = wrap(text, this.font, 10.5, CONTENT_W - LABEL_W);
    const h = lines.length * LINE_H;
    this.ensure(h + 6);
    this.page.drawText(clean(label), {
      x: MARGIN,
      y: this.y - 11,
      size: 9,
      font: this.bold,
      color: rgb(0.34, 0.34, 0.34),
    });
    lines.forEach((ln, i) => {
      this.page.drawText(ln, {
        x: valueX,
        y: this.y - 11 - i * LINE_H,
        size: 10.5,
        font: this.font,
        color: rgb(0.12, 0.12, 0.12),
      });
    });
    this.y -= h + 4;
    this.page.drawLine({
      start: { x: MARGIN, y: this.y + 2 },
      end: { x: MARGIN + CONTENT_W, y: this.y + 2 },
      thickness: 0.5,
      color: rgb(0.9, 0.9, 0.9),
      dashArray: [2, 2],
    });
    this.y -= 5;
  }

  note(text: string) {
    const lines = wrap(clean(text), this.font, 9, CONTENT_W - 16);
    this.ensure(lines.length * 12 + 12);
    this.y -= 6;
    const h = lines.length * 12 + 8;
    this.page.drawRectangle({
      x: MARGIN,
      y: this.y - h + 4,
      width: CONTENT_W,
      height: h,
      color: rgb(0.99, 0.96, 0.89),
    });
    lines.forEach((ln, i) => {
      this.page.drawText(ln, {
        x: MARGIN + 8,
        y: this.y - 6 - i * 12,
        size: 9,
        font: this.font,
        color: rgb(0.55, 0.4, 0.05),
      });
    });
    this.y -= h + 4;
  }

  footer(text: string) {
    this.ensure(24);
    this.y -= 8;
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: MARGIN + CONTENT_W, y: this.y },
      thickness: 0.5,
      color: rgb(0.85, 0.85, 0.85),
    });
    this.y -= 12;
    this.page.drawText(clean(text), {
      x: MARGIN,
      y: this.y,
      size: 8,
      font: this.font,
      color: rgb(0.55, 0.55, 0.55),
    });
  }
}

export interface AdmissionLogo {
  bytes: Uint8Array;
  kind: "png" | "jpg";
}

/** One learner's admission record as a standalone PDF. */
export async function renderAdmissionPdf(
  doc: AdmissionDocument,
  logo?: AdmissionLogo | null,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const sheet = new Sheet(pdf, font, bold);
  const s = doc.student;

  // ── Header: logo (if any), academy name, date ──
  let headerX = MARGIN;
  if (logo) {
    try {
      const img = logo.kind === "png" ? await pdf.embedPng(logo.bytes) : await pdf.embedJpg(logo.bytes);
      const h = 30;
      const w = (img.width / img.height) * h;
      if (w <= 180) {
        sheet.page.drawImage(img, { x: MARGIN, y: sheet.y - h, width: w, height: h });
        headerX = MARGIN + w + 14;
      }
    } catch {
      /* unembeddable logo — fall back to text only */
    }
  }
  sheet.page.drawText(clean(doc.academyName), {
    x: headerX,
    y: sheet.y - 18,
    size: 16,
    font: bold,
    color: rgb(0.08, 0.08, 0.08),
  });
  sheet.page.drawText("Student Admission Details", {
    x: headerX,
    y: sheet.y - 31,
    size: 9,
    font,
    color: rgb(0.45, 0.45, 0.45),
  });
  const dateStr = clean(`Generated ${fmtDate(doc.generatedOn)}`);
  sheet.page.drawText(dateStr, {
    x: MARGIN + CONTENT_W - font.widthOfTextAtSize(dateStr, 8),
    y: sheet.y - 18,
    size: 8,
    font,
    color: rgb(0.55, 0.55, 0.55),
  });
  sheet.y -= 42;
  sheet.page.drawLine({
    start: { x: MARGIN, y: sheet.y },
    end: { x: MARGIN + CONTENT_W, y: sheet.y },
    thickness: 1,
    color: rgb(0.7, 0.7, 0.7),
  });
  sheet.y -= 6;

  // ── Student ──
  sheet.section("Student");
  sheet.row("Full name", s.name);
  sheet.row("Father's / Guardian's name", s.fatherName);
  sheet.row("Email", s.email);
  sheet.row("Mobile", s.phone);
  sheet.row("WhatsApp", s.whatsapp);
  sheet.row("Alternate phone", s.alternatePhone);
  sheet.row("Gender", s.gender);
  sheet.row("Guardian phone", s.guardianPhone);
  sheet.row("ID proof", s.idProof);
  sheet.row("Address", s.address);

  // ── Education & status ──
  sheet.section("Education & status");
  sheet.row("Highest qualification", s.highestQualification);
  sheet.row("Specialization / stream", s.specialization);
  sheet.row("College / university", s.collegeName);
  sheet.row("Passing year", s.passingYear != null ? String(s.passingYear) : null);
  sheet.row("Current status", s.jobStatus);

  // ── Enrolment ──
  sheet.section("Enrolment");
  if (doc.enrollments.length === 0) {
    sheet.row("Courses", "No course enrolment yet.");
  } else {
    for (const e of doc.enrollments) {
      const parts = [
        e.batchName ? `Batch: ${e.batchName}` : null,
        e.status ? e.status.toLowerCase() : null,
        e.enrolledAt ? `enrolled ${fmtDate(e.enrolledAt)}` : null,
      ].filter(Boolean);
      sheet.row(e.courseTitle, parts.join(" · "));
    }
  }

  if (!s.submitted) {
    sheet.note(
      "Note: the student hasn't submitted their full profile yet — some fields may be blank.",
    );
  }

  sheet.footer(`Generated on ${fmtDate(doc.generatedOn)}  ·  ${doc.academyName}`);

  return pdf.save();
}

/** The academy logo's raw bytes, read once and reused across every learner's
 *  PDF. Read from storage when it's a stored upload, else fetched if remote. */
async function loadLogo(url: string | null | undefined): Promise<AdmissionLogo | null> {
  if (!url) return null;
  try {
    let bytes: Uint8Array | null = null;
    const key = storageKeyOf(url);
    if (key) {
      const file = await readUpload(key);
      bytes = file ? new Uint8Array(file.data) : null;
    } else if (/^https?:\/\//i.test(url)) {
      const res = await fetch(url);
      if (res.ok) bytes = new Uint8Array(await res.arrayBuffer());
    }
    if (!bytes || bytes.length < 4) return null;
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return { bytes, kind: "png" };
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return { bytes, kind: "jpg" };
    return null;
  } catch {
    return null;
  }
}

const safeName = (s: string | null | undefined) =>
  clean(s)
    .replace(/[/\\:*?"<>|]/g, "")
    .trim()
    .slice(0, 80);

/** Every student's admission record, each a separate PDF, streamed as one ZIP. */
export function streamAdmissionsZip(): Response {
  return streamZip("admissions-pdfs.zip", async (add) => {
    const docs = await listAllAdmissions();
    const logo = await loadLogo(docs[0]?.logoUrl ?? null);
    for (const doc of docs) {
      const base = safeName(doc.student.name) || safeName(doc.student.email) || "student";
      try {
        const bytes = await renderAdmissionPdf(doc, logo);
        await add({ path: `${base}.pdf`, content: Buffer.from(bytes) });
      } catch (err) {
        logger.error("admission pdf render failed", {
          email: doc.student.email,
          err: err instanceof Error ? err.message : String(err),
        });
        await add({
          path: `${base} (could not generate).txt`,
          content: "This student's admission PDF could not be generated.",
        });
      }
    }
  });
}
