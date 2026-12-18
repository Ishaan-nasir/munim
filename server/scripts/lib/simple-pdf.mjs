/**
 * Feature: Minimal Zero-Dependency PDF 1.4 Generator (`scripts/lib/simple-pdf.mjs`)
 * Use Cases:
 * - Adapted from Ishaan's CLYVE synthetic document fabricator to render crisp, multi-line
 *   Indian GST tax invoices and kacha bills into valid PDF buffers with zero external libraries.
 */
import { Buffer } from 'node:buffer';

const ASCII_FALLBACKS = {
  '—': '--',
  '–': '-',
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '…': '...',
  '₹': 'Rs.',
};

/**
 * Normalizes UTF-8 symbols into Base-14 WinAnsi/ASCII equivalents so PDFs never render mojibake.
 */
function toAsciiSafe(text) {
  return String(text).replace(/[—–‘’“”…₹]/g, (ch) => ASCII_FALLBACKS[ch] || ch);
}

/**
 * Escapes PDF literal string delimiters.
 */
function escapePdfText(text) {
  return toAsciiSafe(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

const FONT_KEYS = { regular: 'F1', bold: 'F2' };

/**
 * Builds one PDF page content stream from positioned text items and optional colored divider rules.
 */
function buildPageContentStream(items, rules = []) {
  const parts = [];
  for (const rule of rules) {
    const [r, g, b] = rule.color || [0.85, 0.85, 0.85];
    parts.push(`${r} ${g} ${b} RG`);
    parts.push(`${rule.width || 0.75} w`);
    parts.push(`${rule.x1} ${rule.y1} m ${rule.x2} ${rule.y2} l S`);
  }
  for (const item of items) {
    const { x, y, text, size = 10, font = 'regular', color = [0, 0, 0] } = item;
    const [r, g, b] = color;
    parts.push('BT');
    parts.push(`${r} ${g} ${b} rg`);
    parts.push(`/${FONT_KEYS[font]} ${size} Tf`);
    parts.push(`${x} ${y} Td`);
    parts.push(`(${escapePdfText(text)}) Tj`);
    parts.push('ET');
  }
  return parts.join('\n');
}

/**
 * Builds a complete valid PDF 1.4 buffer (US Letter 612x792) from page specs.
 */
export function buildPdf(pages) {
  const objects = [];
  const catalogRef = 1;
  const pagesRef = 2;
  const fontRegularRef = 3;
  const fontBoldRef = 4;
  let nextRef = 5;

  const pageRefs = [];
  const pageObjects = [];
  for (const pageSpec of pages) {
    const items = Array.isArray(pageSpec) ? pageSpec : pageSpec.items;
    const rules = Array.isArray(pageSpec) ? [] : pageSpec.rules || [];
    const pageRef = nextRef++;
    const contentRef = nextRef++;
    pageRefs.push(pageRef);
    const stream = buildPageContentStream(items, rules);
    pageObjects.push({
      ref: pageRef,
      body: `<< /Type /Page /Parent ${pagesRef} 0 R /Resources << /Font << /F1 ${fontRegularRef} 0 R /F2 ${fontBoldRef} 0 R >> >> /MediaBox [0 0 612 792] /Contents ${contentRef} 0 R >>`,
    });
    pageObjects.push({ ref: contentRef, body: null, stream });
  }

  objects.push({ ref: catalogRef, body: `<< /Type /Catalog /Pages ${pagesRef} 0 R >>` });
  objects.push({
    ref: pagesRef,
    body: `<< /Type /Pages /Kids [${pageRefs.map((r) => `${r} 0 R`).join(' ')}] /Count ${pageRefs.length} >>`,
  });
  objects.push({
    ref: fontRegularRef,
    body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  });
  objects.push({
    ref: fontBoldRef,
    body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  });
  objects.push(...pageObjects);

  objects.sort((a, b) => a.ref - b.ref);

  const chunks = ['%PDF-1.4\n%\xFF\xFF\xFF\xFF\n'];
  const offsets = new Map();
  let bytePos = Buffer.byteLength(chunks[0], 'latin1');

  for (const obj of objects) {
    offsets.set(obj.ref, bytePos);
    let bodyStr;
    if (obj.stream !== undefined) {
      const len = Buffer.byteLength(obj.stream, 'latin1');
      bodyStr = `${obj.ref} 0 obj\n<< /Length ${len} >>\nstream\n${obj.stream}\nendstream\nendobj\n`;
    } else {
      bodyStr = `${obj.ref} 0 obj\n${obj.body}\nendobj\n`;
    }
    chunks.push(bodyStr);
    bytePos += Buffer.byteLength(bodyStr, 'latin1');
  }

  const xrefPos = bytePos;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n'];
  for (const obj of objects) {
    xrefLines.push(`${String(offsets.get(obj.ref)).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root ${catalogRef} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  chunks.push(xrefLines.join(''), trailer);

  return Buffer.from(chunks.join(''), 'latin1');
}
