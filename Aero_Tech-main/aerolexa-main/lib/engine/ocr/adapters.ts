/**
 * OCR provider adapters behind the vendor-neutral `OcrProvider` port.
 *
 * Honest defaults:
 *   - OCR is OFF unless OCR_ENABLED=true. Disabled OCR returns the same
 *     "send OCR text from the device" 422 the app always gave.
 *   - `tesseract` runs locally (tesseract.js). It reads images directly and
 *     renders PDF pages locally with `pdf-to-png-converter`; nothing leaves
 *     the server.
 *   - `http` posts the file to a configured OCR endpoint. It also reads PDFs,
 *     so it is an external send: it requires OCR_CONSENT_RECORDED=true.
 *
 * Limits (file size, page count, timeout) are enforced before any work starts.
 */

import { existsSync } from "node:fs";
import path from "node:path";

import { serverEnv } from "@/lib/env";

import {
  NoOpOcrProvider,
  type OcrBlock,
  type OcrOptions,
  type OcrPage,
  type OcrProvider,
} from "./provider-port";

/** Mime types the local tesseract adapter accepts. */
export const OCR_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/bmp"] as const;

export type OcrImageMime = (typeof OCR_IMAGE_MIMES)[number];

export class OcrConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OcrConfigError";
  }
}

export class OcrLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OcrLimitError";
  }
}

export interface OcrExtraction {
  text: string;
  pages: OcrPage[];
  provider: string;
  modelVersion: string;
  language: string;
  confidence: number;
}

export interface ResolvedOcrProvider {
  readonly enabled: boolean;
  readonly providerName: "disabled" | "tesseract" | "http";
  readonly provider: OcrProvider;
  /** True when the active provider can read PDF bytes (local render or HTTP). */
  readonly supportsPdf: boolean;
  readonly maxFileBytes: number;
  readonly maxPages: number;
  readonly timeoutMs: number;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new OcrConfigError(`${label} timed out after ${ms} ms.`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function toNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toBlocks(raw: unknown): OcrBlock[] {
  if (!Array.isArray(raw)) return [];
  const blocks: OcrBlock[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const block = item as Record<string, unknown>;
    const text = typeof block.text === "string" ? block.text : "";
    if (!text.trim()) continue;
    const bboxRaw = (block.bbox ?? {}) as Record<string, unknown>;
    const x0 = toNumber(bboxRaw.x0);
    const y0 = toNumber(bboxRaw.y0);
    const x1 = toNumber(bboxRaw.x1);
    const y1 = toNumber(bboxRaw.y1);
    blocks.push({
      text,
      bbox: [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)],
      type: "text",
      confidence: toNumber(block.confidence),
    });
  }
  return blocks;
}

/** Local tesseract.js adapter. Reads images; never sends data off-box. */
export class TesseractOcrProvider implements OcrProvider {
  constructor(
    private readonly config: {
      langs: string;
      timeoutMs: number;
      maxFileBytes: number;
      maxPages: number;
      /** Local folder holding <lang>.traineddata.gz; unset uses tesseract.js CDN. */
      langPath?: string;
    },
  ) {}

  async extract(
    buffer: Buffer,
    mime: string,
    _options: OcrOptions,
  ): Promise<{
    pages: OcrPage[];
    overallConfidence: number;
    provider: string;
    modelVersion: string;
    language: string;
    hasText: boolean;
  }> {
    if (!OCR_IMAGE_MIMES.includes(mime as OcrImageMime)) {
      throw new OcrConfigError(
        `The local OCR provider reads images (${OCR_IMAGE_MIMES.join(", ")}). Got "${mime || "unknown"}".`,
      );
    }
    if (buffer.length > this.config.maxFileBytes) {
      throw new OcrLimitError(`OCR file is ${buffer.length} bytes; the limit is ${this.config.maxFileBytes} bytes.`);
    }

    type RecognizeResult = { data?: { text?: unknown; confidence?: unknown; blocks?: unknown } };
    type WorkerLike = {
      recognize: (image: Buffer) => Promise<RecognizeResult>;
      terminate: () => Promise<unknown>;
    };
    type WorkerOptions = { langPath?: string };
    type CreateWorker = (langs: string, oem?: number, options?: WorkerOptions) => Promise<WorkerLike>;
    type TesseractModule = {
      createWorker?: CreateWorker;
      default?: { createWorker?: CreateWorker };
    };

    const mod = (await import("tesseract.js")) as unknown as TesseractModule;
    const createWorker = mod.createWorker ?? mod.default?.createWorker;
    if (typeof createWorker !== "function") {
      throw new OcrConfigError("tesseract.js did not expose createWorker.");
    }

    let worker: WorkerLike | null = null;
    try {
      const options: WorkerOptions = this.config.langPath ? { langPath: this.config.langPath } : {};
      worker = await withTimeout(
        createWorker(this.config.langs, 1, options),
        this.config.timeoutMs,
        "OCR worker start",
      );
      const result = await withTimeout(worker.recognize(buffer), this.config.timeoutMs, "OCR recognize");
      const data = result?.data ?? {};
      const text = typeof data.text === "string" ? data.text : "";
      const confidence = toNumber(data.confidence);
      const page: OcrPage = { page: 1, text, blocks: toBlocks(data.blocks), confidence };
      return {
        pages: [page],
        overallConfidence: confidence,
        provider: "tesseract",
        modelVersion: "tesseract.js@7",
        language: this.config.langs,
        hasText: text.trim().length > 0,
      };
    } finally {
      if (worker) {
        try {
          await worker.terminate();
        } catch {
          // Best-effort cleanup; the call result is already settled.
        }
      }
    }
  }
}

/**
 * Generic HTTP OCR adapter. Sends `{ imageBase64, mime, maxPages, dpi }` and
 * accepts either `{ text, confidence, pages? }` or `{ pages: [{ page, text,
 * confidence, blocks? }] }`. The endpoint may live on the firm's own network
 * or behind a vendor account; the app only knows the env contract.
 */
export class HttpOcrProvider implements OcrProvider {
  constructor(
    private readonly config: {
      url: string;
      token?: string;
      timeoutMs: number;
      maxFileBytes: number;
      maxPages: number;
    },
  ) {}

  async extract(
    buffer: Buffer,
    mime: string,
    options: OcrOptions,
  ): Promise<{
    pages: OcrPage[];
    overallConfidence: number;
    provider: string;
    modelVersion: string;
    language: string;
    hasText: boolean;
  }> {
    if (buffer.length > this.config.maxFileBytes) {
      throw new OcrLimitError(`OCR file is ${buffer.length} bytes; the limit is ${this.config.maxFileBytes} bytes.`);
    }

    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
    if (this.config.token) headers.authorization = `Bearer ${this.config.token}`;

    const response = await withTimeout(
      fetch(this.config.url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          imageBase64: buffer.toString("base64"),
          mime,
          maxPages: options.maxPages ?? this.config.maxPages,
          dpi: options.dpi ?? 300,
        }),
      }),
      options.timeoutMs ?? this.config.timeoutMs,
      "OCR provider request",
    );

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new OcrConfigError(
        `OCR provider returned HTTP ${response.status}${body ? `: ${body.slice(0, 200)}` : ""}.`,
      );
    }

    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!payload) throw new OcrConfigError("OCR provider returned a non-JSON response.");

    let pages: OcrPage[] = [];
    if (Array.isArray(payload.pages)) {
      pages = payload.pages
        .map((raw, index): OcrPage | null => {
          if (!raw || typeof raw !== "object") return null;
          const page = raw as Record<string, unknown>;
          const text = typeof page.text === "string" ? page.text : "";
          return {
            page: toNumber(page.page, index + 1),
            text,
            blocks: toBlocks(page.blocks),
            confidence: toNumber(page.confidence),
          };
        })
        .filter((page): page is OcrPage => page !== null)
        .slice(0, options.maxPages ?? this.config.maxPages)
        .map((page, index) => ({ ...page, page: page.page || index + 1 }));
    } else if (typeof payload.text === "string") {
      pages = [
        {
          page: 1,
          text: payload.text,
          blocks: toBlocks(payload.blocks),
          confidence: toNumber(payload.confidence),
        },
      ];
    }

    const text = pages
      .map((page) => page.text)
      .join("\n")
      .trim();
    const overallConfidence =
      pages.length > 0
        ? Math.round(pages.reduce((sum, page) => sum + page.confidence, 0) / pages.length)
        : toNumber(payload.confidence);
    const modelVersion =
      typeof payload.modelVersion === "string"
        ? payload.modelVersion
        : typeof payload.model === "string"
          ? payload.model
          : "http-ocr";
    const language = typeof payload.language === "string" ? payload.language : "unknown";

    return {
      pages,
      overallConfidence,
      provider: "http",
      modelVersion,
      language,
      hasText: text.length > 0,
    };
  }
}

/** Resolve the configured provider. Returns the NoOp provider when OCR is off. */
export function resolveOcrProvider(): ResolvedOcrProvider {
  const env = serverEnv();
  const maxFileBytes = env.OCR_MAX_FILE_BYTES;
  const maxPages = env.OCR_MAX_PAGES;
  const timeoutMs = env.OCR_TIMEOUT_MS;

  if (!env.OCR_ENABLED) {
    return {
      enabled: false,
      providerName: "disabled",
      provider: new NoOpOcrProvider(),
      supportsPdf: false,
      maxFileBytes,
      maxPages,
      timeoutMs,
    };
  }

  const providerName = (env.OCR_PROVIDER || "tesseract").trim();
  if (providerName === "http") {
    if (!env.OCR_HTTP_URL) {
      throw new OcrConfigError("OCR_PROVIDER=http requires OCR_HTTP_URL.");
    }
    if (!env.OCR_CONSENT_RECORDED) {
      throw new OcrConfigError(
        "OCR_PROVIDER=http sends documents to an external service. Set OCR_CONSENT_RECORDED=true after recording tenant consent.",
      );
    }
    return {
      enabled: true,
      providerName: "http",
      provider: new HttpOcrProvider({
        url: env.OCR_HTTP_URL,
        token: env.OCR_HTTP_TOKEN || undefined,
        timeoutMs: env.OCR_HTTP_TIMEOUT_MS,
        maxFileBytes,
        maxPages,
      }),
      supportsPdf: true,
      maxFileBytes,
      maxPages,
      timeoutMs: env.OCR_HTTP_TIMEOUT_MS,
    };
  }

  if (providerName === "tesseract") {
    const langs = (env.OCR_LANG || "eng").trim() || "eng";
    const langPath = resolveLocalLangPath(env.OCR_LANG_PATH, langs);
    return {
      enabled: true,
      providerName: "tesseract",
      provider: new TesseractOcrProvider({
        langs,
        langPath: langPath ?? undefined,
        timeoutMs,
        maxFileBytes,
        maxPages,
      }),
      supportsPdf: true,
      maxFileBytes,
      maxPages,
      timeoutMs,
    };
  }

  throw new OcrConfigError(`Unknown OCR_PROVIDER "${providerName}". Use "tesseract" or "http".`);
}

/**
 * Prefer a locally installed language file (OCR_LANG_PATH, else the default
 * data/tessdata folder fetched by `npm run ocr:fetch-data`) so OCR works
 * without any network call. Falls back to undefined, which lets tesseract.js
 * use its CDN download.
 */
export function resolveLocalLangPath(configuredPath: string | undefined, langs: string): string | null {
  const firstLang = langs.split("+")[0]?.trim() || "eng";
  const candidates: string[] = [];
  if (configuredPath && configuredPath.trim()) candidates.push(configuredPath.trim());
  candidates.push(path.join(process.cwd(), "data", "tessdata"));
  for (const dir of candidates) {
    if (existsSync(path.join(dir, `${firstLang}.traineddata.gz`))) return dir;
  }
  return null;
}

export interface RenderedPdfPage {
  pageNumber: number;
  png: Buffer;
  width: number;
  height: number;
}

/**
 * Render PDF pages to PNG buffers locally so the tesseract adapter can read
 * scanned PDFs without an external OCR service. Bounded by `maxPages` and
 * `maxFileBytes`.
 */
export async function renderPdfPagesToPng(
  buffer: Buffer,
  options: { maxPages: number; maxFileBytes: number; scale?: number },
): Promise<RenderedPdfPage[]> {
  if (buffer.length > options.maxFileBytes) {
    throw new OcrLimitError(
      `OCR file is ${buffer.length} bytes; the limit is ${options.maxFileBytes} bytes.`,
    );
  }
  if (buffer.length === 0) return [];
  const maxPages = Math.max(1, Math.trunc(options.maxPages));
  const pagesToProcess = Array.from({ length: maxPages }, (_, index) => index + 1);
  const { pdfToPng } = await import("pdf-to-png-converter");
  const rendered = await pdfToPng(new Uint8Array(buffer), {
    viewportScale: options.scale ?? 2,
    returnPageContent: true,
    pagesToProcess,
  });
  return rendered
    .filter(
      (page): page is typeof page & { content: Buffer } =>
        page.pageNumber <= maxPages && Buffer.isBuffer(page.content) && page.content.length > 0,
    )
    .map((page) => ({
      pageNumber: page.pageNumber,
      png: page.content,
      width: page.width,
      height: page.height,
    }));
}

/**
 * Extract text from a scanned PDF when and only when the configured provider
 * can read PDFs. Local tesseract renders pages locally first; the HTTP provider
 * gets the PDF bytes directly. Returns null when OCR is off, the provider
 * cannot read PDFs, or no text was found.
 */
export async function ocrPdfText(
  buffer: Buffer,
  deps: {
    resolve?: () => ResolvedOcrProvider;
    render?: typeof renderPdfPagesToPng;
  } = {},
): Promise<string | null> {
  const resolved = (deps.resolve ?? resolveOcrProvider)();
  if (!resolved.enabled || !resolved.supportsPdf) return null;

  if (resolved.providerName === "tesseract") {
    const render = deps.render ?? renderPdfPagesToPng;
    const pages = await render(buffer, {
      maxPages: resolved.maxPages,
      maxFileBytes: resolved.maxFileBytes,
      scale: 2,
    });
    const texts: string[] = [];
    for (const page of pages) {
      const result = await resolved.provider.extract(page.png, "image/png", {
        maxPages: resolved.maxPages,
        timeoutMs: resolved.timeoutMs,
      });
      const text = result.pages
        .map((part) => part.text)
        .join("\n")
        .trim();
      if (text) texts.push(text);
    }
    const combined = texts.join("\n").trim();
    return combined || null;
  }

  const result = await resolved.provider.extract(buffer, "application/pdf", {
    maxPages: resolved.maxPages,
    timeoutMs: resolved.timeoutMs,
  });
  if (!result.hasText) return null;
  return result.pages
    .map((page) => page.text)
    .join("\n")
    .trim();
}
