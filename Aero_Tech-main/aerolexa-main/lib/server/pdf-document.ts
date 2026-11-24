/**
 * Minimal text PDF writer.
 *
 * Exports (Form 16, audit trails) must produce a PDF a firm can forward or
 * archive, without pulling in a browser renderer or a PDF library. This writes
 * a valid PDF using the built-in Helvetica fonts: A4, fixed margins, ASCII
 * text only, unlimited pages with page numbers.
 *
 * The writer is deliberately narrow. If richer output (images, tables with
 * rules, embedded fonts) is needed later, replace this module rather than
 * growing it.
 */

import { Buffer } from "node:buffer";

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 48;
const BOTTOM = 56;
const TOP = 792;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

/** A block of text. Long text wraps automatically; blocks never split mid-word. */
export interface PdfBlock {
  text: string;
  /** Font size in points. Defaults to 10. */
  size?: number;
  /** Render with Helvetica-Bold. Defaults to false. */
  bold?: boolean;
  /** Extra vertical space after the block, in points. Defaults to 0. */
  spaceAfter?: number;
}

export interface PdfDocument {
  blocks: PdfBlock[];
  /** Small line repeated at the top of every page. */
  header?: string;
  /** Footer line; "Page X of Y" is appended automatically. */
  footer?: string;
}

interface Line {
  text: string;
  size: number;
  bold: boolean;
  spaceAfter: number;
}

/** Transliterate common typographic characters and drop anything non-ASCII. */
function ascii(value: string): string {
  return value
    .replace(/₹/g, "INR ")
    .replace(/[—–]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/·/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7E]/g, "?");
}

function escapePdf(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function maxCharsFor(size: number): number {
  // Helvetica averages ~0.5em per character; leave a small safety margin.
  return Math.max(28, Math.floor(CONTENT_WIDTH / (size * 0.52)));
}

function wrap(value: string, maxChars: number): string[] {
  const words = ascii(value).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (current === "") {
      current = word;
    } else if (`${current} ${word}`.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function toLines(blocks: PdfBlock[]): Line[] {
  const lines: Line[] = [];
  for (const block of blocks) {
    const size = block.size ?? 10;
    const bold = block.bold ?? false;
    const parts = wrap(block.text, maxCharsFor(size));
    parts.forEach((part, index) => {
      lines.push({
        text: part,
        size,
        bold,
        spaceAfter: index === parts.length - 1 ? (block.spaceAfter ?? 0) : 0,
      });
    });
  }
  return lines;
}

function paginate(lines: Line[], headerReserve: number): Line[][] {
  const pages: Line[][] = [];
  let page: Line[] = [];
  let y = TOP - headerReserve;
  for (const line of lines) {
    const height = line.size + 4 + line.spaceAfter;
    if (y - height < BOTTOM && page.length > 0) {
      pages.push(page);
      page = [];
      y = TOP - headerReserve;
    }
    page.push(line);
    y -= height;
  }
  if (page.length > 0) pages.push(page);
  return pages.length > 0 ? pages : [[]];
}

function contentFor(
  lines: Line[],
  header: string | undefined,
  footer: string | undefined,
  pageNumber: number,
  pageCount: number,
): string {
  const commands: string[] = [];
  let y = TOP;
  if (header) {
    commands.push(`BT /F1 8 Tf ${MARGIN} ${y + 14} Td (${escapePdf(ascii(header))}) Tj ET`);
    y -= 18;
  }
  for (const line of lines) {
    y -= line.size + 4 + line.spaceAfter;
    const font = line.bold ? "F2" : "F1";
    commands.push(`BT /${font} ${line.size} Tf ${MARGIN} ${y} Td (${escapePdf(line.text)}) Tj ET`);
  }
  const footerText = `${footer ? `${footer} - ` : ""}Page ${pageNumber} of ${pageCount}`;
  commands.push(`BT /F1 8 Tf ${MARGIN} 30 Td (${escapePdf(ascii(footerText))}) Tj ET`);
  return commands.join("\n");
}

/** Render a document to a valid PDF byte sequence. */
export function renderTextPdf(doc: PdfDocument): Buffer {
  const lines = toLines(doc.blocks);
  const headerReserve = doc.header ? 18 : 0;
  const pages = paginate(lines, headerReserve);

  const font1 = 3;
  const font2 = 4;
  const firstPage = 5;
  const pageIds = pages.map((_, index) => firstPage + index * 2);
  const objects: string[] = [];

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objects[font1] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objects[font2] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";

  pages.forEach((pageLines, index) => {
    const pageId = pageIds[index]!;
    const contentId = pageId + 1;
    const content = contentFor(pageLines, doc.header, doc.footer, index + 1, pages.length);
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
  });

  const chunks: Buffer[] = [];
  let offset = 0;
  const append = (value: string) => {
    const buffer = Buffer.from(value, "latin1");
    chunks.push(buffer);
    offset += buffer.length;
  };

  append("%PDF-1.4\n");
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    const body = objects[id];
    if (!body) continue;
    offsets[id] = offset;
    append(`${id} 0 obj\n${body}\nendobj\n`);
  }

  const xrefOffset = offset;
  const size = objects.length;
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let id = 1; id < size; id++) {
    xref += `${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  append(xref);
  append(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return Buffer.concat(chunks);
}
