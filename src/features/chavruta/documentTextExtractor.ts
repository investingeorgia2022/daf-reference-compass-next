import {
  CHAVRUTA_MAX_FILE_BYTES,
  CHAVRUTA_MAX_RAW_TEXT_CHARS,
  type ContextSourceType,
} from './contextTextTypes';

export interface ExtractedDocumentResult {
  ok: true;
  title: string;
  sourceType: ContextSourceType;
  text: string;
  truncated: boolean;
  pageCount?: number;
}

export interface ExtractedDocumentError {
  ok: false;
  code: 'unsupported_type' | 'file_too_large' | 'empty_text' | 'scanned_pdf' | 'extract_failed';
  message: string;
}

function stripExtension(name: string): string {
  return name.replace(/\.(txt|md|pdf|docx)$/i, '').replace(/[_]+/g, ' ').trim() || 'ატვირთული ტექსტი';
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\0')
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function detectSourceType(file: File): ContextSourceType | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type === 'text/plain' || file.type === 'text/markdown') {
    return 'txt';
  }
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return 'pdf';
  }
  if (
    lower.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  return null;
}

async function readFileBytes(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('file_read_failed'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('file_read_failed'));
    reader.readAsArrayBuffer(file);
  });
}

async function extractTxtText(file: File): Promise<string> {
  const buf = await readFileBytes(file);
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  const replacementCount = (utf8.match(/\uFFFD/g) ?? []).length;
  if (replacementCount > Math.max(3, utf8.length * 0.02)) {
    try {
      return new TextDecoder('windows-1255').decode(buf);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

async function extractPdfText(file: File): Promise<{ text: string; pageCount: number }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (typeof window !== 'undefined' && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  const data = new Uint8Array(await readFileBytes(file));
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: data.slice(0), useSystemFonts: true }).promise;
  } catch {
    const g = globalThis as { pdfjsWorker?: { WorkerMessageHandler?: unknown } };
    if (!g.pdfjsWorker?.WorkerMessageHandler) {
      // @ts-expect-error pdfjs-dist ships legacy/build/pdf.worker.mjs without type declarations
      g.pdfjsWorker = (await import('pdfjs-dist/legacy/build/pdf.worker.mjs')) as {
        WorkerMessageHandler?: unknown;
      };
    }
    const workerCls = (pdfjs as unknown as { PDFWorker?: Record<string, unknown> }).PDFWorker;
    if (g.pdfjsWorker?.WorkerMessageHandler && workerCls) {
      try {
        Object.defineProperty(workerCls, '_setupFakeWorkerGlobal', {
          value: Promise.resolve(g.pdfjsWorker.WorkerMessageHandler),
          configurable: true,
          writable: false,
        });
      } catch {
        // Ignore non-configurable property errors
      }
    }
    doc = await pdfjs.getDocument({ data: data.slice(0), useSystemFonts: true }).promise;
  }
  const maxPages = Math.min(doc.numPages, 120);
  const pages: string[] = [];
  for (let p = 1; p <= maxPages; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const lines: string[] = [];
    for (const item of content.items as Array<{ str?: string; hasEOL?: boolean }>) {
      if (typeof item.str === 'string') {
        lines.push(item.str);
        if (item.hasEOL) lines.push('\n');
        else lines.push(' ');
      }
    }
    const pageText = lines.join('').replace(/[ \t]+\n/g, '\n').trim();
    if (pageText) pages.push(pageText);
  }
  const destroyFn = (doc as unknown as { destroy?: () => Promise<void> }).destroy;
  if (typeof destroyFn === 'function') {
    await destroyFn.call(doc).catch(() => undefined);
  }
  return { text: pages.join('\n\n'), pageCount: doc.numPages };
}

function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('docx_inflate_unsupported');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  await writer.write(copy);
  await writer.close();
  const resp = new Response(ds.readable);
  return new Uint8Array(await resp.arrayBuffer());
}

/**
 * Lightweight client-side ZIP + OOXML extractor for DOCX files (`word/document.xml`).
 * Avoids heavy runtime bundle dependencies while preserving paragraph & line boundaries.
 */
async function extractZipEntryText(buffer: ArrayBuffer, entryName: string): Promise<string | null> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Locate End of Central Directory signature (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (readUint32LE(view, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const cdOffset = readUint32LE(view, eocdOffset + 16);
  const cdEntries = readUint16LE(view, eocdOffset + 10);
  const decoder = new TextDecoder('utf-8');

  let pos = cdOffset;
  for (let i = 0; i < cdEntries; i += 1) {
    if (pos + 46 > bytes.length || readUint32LE(view, pos) !== 0x02014b50) break;
    const method = readUint16LE(view, pos + 10);
    const compressedSize = readUint32LE(view, pos + 20);
    const nameLen = readUint16LE(view, pos + 28);
    const extraLen = readUint16LE(view, pos + 30);
    const commentLen = readUint16LE(view, pos + 32);
    const localHeaderOffset = readUint32LE(view, pos + 42);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));

    if (name === entryName) {
      if (localHeaderOffset + 30 > bytes.length || readUint32LE(view, localHeaderOffset) !== 0x04034b50) {
        return null;
      }
      const localNameLen = readUint16LE(view, localHeaderOffset + 26);
      const localExtraLen = readUint16LE(view, localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + compressedSize);
      const rawBytes =
        method === 0 ? slice : method === 8 ? await inflateRawBytes(slice) : null;
      if (!rawBytes) return null;
      return decoder.decode(rawBytes);
    }

    pos += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => {
      const code = Number.parseInt(h, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function parseDocxXmlToText(xml: string): string {
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/?>/gi, '\t')
    .replace(/<w:br\b[^>]*\/?>/gi, '\n')
    .replace(/<\/w:p>/gi, '\n\n')
    .replace(/<\/w:tr>/gi, '\n')
    .replace(/<\/w:tc>/gi, ' \t ');
  const parts: string[] = [];
  const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|(\n+)/gi;
  let match: RegExpExecArray | null = tokenRe.exec(withBreaks);
  while (match) {
    if (match[1] !== undefined) parts.push(decodeXmlEntities(match[1]));
    else if (match[2] !== undefined) parts.push(match[2]);
    match = tokenRe.exec(withBreaks);
  }
  return parts.join('');
}

async function extractDocxText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const docXml = await extractZipEntryText(buffer, 'word/document.xml');
  if (!docXml) {
    throw new Error('docx_missing_body');
  }
  const footnotesXml = await extractZipEntryText(buffer, 'word/footnotes.xml').catch(() => null);
  const body = parseDocxXmlToText(docXml);
  const notes = footnotesXml ? parseDocxXmlToText(footnotesXml) : '';
  return [body, notes].filter((s) => s.trim().length > 0).join('\n\n');
}

export async function extractDocumentTextFromFile(
  file: File
): Promise<ExtractedDocumentResult | ExtractedDocumentError> {
  const sourceType = detectSourceType(file);
  if (!sourceType) {
    return {
      ok: false,
      code: 'unsupported_type',
      message: 'მხარდაჭერილია მხოლოდ TXT, MD, PDF და DOCX ფაილები.',
    };
  }
  if (file.size > CHAVRUTA_MAX_FILE_BYTES) {
    return {
      ok: false,
      code: 'file_too_large',
      message: 'ფაილი ძალიან დიდია (მაქსიმუმ 15 MB).',
    };
  }

  try {
    let rawText = '';
    let pageCount: number | undefined;
    if (sourceType === 'txt') {
      rawText = await extractTxtText(file);
    } else if (sourceType === 'pdf') {
      const pdf = await extractPdfText(file);
      rawText = pdf.text;
      pageCount = pdf.pageCount;
    } else {
      rawText = await extractDocxText(file);
    }

    const cleaned = normalizeExtractedText(rawText);
    if (!cleaned) {
      if (sourceType === 'pdf') {
        return {
          ok: false,
          code: 'scanned_pdf',
          message: 'ამ PDF-ში ტექსტური ფენა ვერ მოიძებნა (შესაძლოა სკანირებული სურათია). სცადეთ ტექსტის ჩასმა.',
        };
      }
      return {
        ok: false,
        code: 'empty_text',
        message: 'ფაილში ტექსტი ვერ მოიძებნა.',
      };
    }

    const truncated = cleaned.length > CHAVRUTA_MAX_RAW_TEXT_CHARS;
    return {
      ok: true,
      title: stripExtension(file.name),
      sourceType,
      text: truncated ? cleaned.slice(0, CHAVRUTA_MAX_RAW_TEXT_CHARS) : cleaned,
      truncated,
      ...(pageCount !== undefined ? { pageCount } : {}),
    };
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'docx_inflate_unsupported') {
      return {
        ok: false,
        code: 'extract_failed',
        message: 'ეს ბრაუზერი DOCX გაშლას ვერ უჭერს მხარს — გთხოვთ ჩასვით ტექსტი ან ატვირთეთ TXT/PDF.',
      };
    }
    if (code === 'docx_missing_body') {
      return {
        ok: false,
        code: 'extract_failed',
        message: 'DOCX ფაილი დაზიანებულია ან დაცულია პაროლით.',
      };
    }
    return {
      ok: false,
      code: 'extract_failed',
      message: 'ფაილის წაკითხვა ვერ მოხერხდა. შეამოწმეთ ფორმატი ან ჩასვით ტექსტი პირდაპირ.',
    };
  }
}

export { parseDocxXmlToText };
