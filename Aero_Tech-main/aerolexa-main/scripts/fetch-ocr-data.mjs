#!/usr/bin/env node
/**
 * Fetch local tesseract language data so server OCR works without a network
 * call at request time. Idempotent: an existing file is kept unless --force.
 *
 *   npm run ocr:fetch-data -- [lang] [--force]
 *
 * Files land in data/tessdata/<lang>.traineddata.gz, which the OCR adapter
 * picks up automatically (or set OCR_LANG_PATH to another folder).
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const force = args.includes("--force");
const lang = args.find((arg) => !arg.startsWith("--")) || "eng";
const base = process.env.OCR_TESSDATA_BASE || "https://tessdata.projectnaptha.com/4.0.0";
const dir = path.resolve(process.cwd(), "data", "tessdata");
const target = path.join(dir, `${lang}.traineddata.gz`);
const url = `${base.replace(/\/$/, "")}/${lang}.traineddata.gz`;

mkdirSync(dir, { recursive: true });

if (existsSync(target) && statSync(target).size > 0 && !force) {
  console.log(`[ocr:fetch-data] ${path.relative(process.cwd(), target)} already present (${statSync(target).size} bytes)`);
  process.exit(0);
}

console.log(`[ocr:fetch-data] downloading ${url}`);
const response = await fetch(url);
if (!response.ok) {
  console.error(`[ocr:fetch-data] failed: HTTP ${response.status} for ${url}`);
  process.exit(1);
}
const bytes = new Uint8Array(await response.arrayBuffer());
if (bytes.length < 1024) {
  console.error(`[ocr:fetch-data] failed: downloaded file is too small (${bytes.length} bytes)`);
  process.exit(1);
}
writeFileSync(target, bytes);
console.log(`[ocr:fetch-data] saved ${path.relative(process.cwd(), target)} (${bytes.length} bytes)`);
