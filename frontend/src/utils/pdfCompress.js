// In-browser compression for PDFs over the upload limit (D058).
// Each page is rendered with PDF.js to a JPEG and the JPEGs are written into a new PDF.
// The result has no text layer, so Claude reads it like a scan; content checks run on the
// original file before this is used. No dependency: the PDF writer below is minimal.

// Tried in order until the output fits. 2000px on the long edge is ~170 DPI on A4,
// the lower step ~135 DPI, both readable for statement figures.
const ATTEMPTS = [
  { longEdge: 2000, quality: 0.72 },
  { longEdge: 1600, quality: 0.55 },
];
const MAX_SCALE = 3;   // never upscale tiny pages beyond 3x

const enc = new TextEncoder();

function canvasToJpeg(canvas, quality) {
  return new Promise((res, rej) =>
    canvas.toBlob((b) => (b ? b.arrayBuffer().then((a) => res(new Uint8Array(a)), rej) : rej(new Error("toBlob failed"))),
      "image/jpeg", quality));
}

// Writes pages [{ w, h, jpeg, pw, ph }] (pw/ph in points) as a PDF Blob.
function writePdf(pages) {
  const chunks = [];
  const offsets = [];
  let pos = 0;
  const push = (data) => {
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(bytes);
    pos += bytes.length;
  };
  const obj = (id, body) => { offsets[id] = pos; push(`${id} 0 obj\n`); body(); push("\nendobj\n"); };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = pages.length;
  // ids: 1 catalog, 2 pages, then per page i: page 3+3i, content 4+3i, image 5+3i
  const kids = pages.map((_, i) => `${3 + 3 * i} 0 R`).join(" ");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
  pages.forEach((p, i) => {
    const pageId = 3 + 3 * i, contentId = pageId + 1, imageId = pageId + 2;
    const pw = p.pw.toFixed(2), ph = p.ph.toFixed(2);
    obj(pageId, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] ` +
      `/Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`));
    const stream = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(contentId, () => push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`));
    obj(imageId, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB ` +
        `/BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg);
      push("\nendstream");
    });
  });
  const total = 3 + 3 * n;
  const xref = pos;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let id = 1; id < total; id++) table += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  push(table + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}

// One pass at fixed settings. Returns a Blob, or null as soon as the JPEGs pass maxBytes.
async function renderPass(pdf, { longEdge, quality }, maxBytes, onPage) {
  const pages = [];
  let bytes = 0;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page  = await pdf.getPage(i);
      const base  = page.getViewport({ scale: 1 });
      const scale = Math.min(longEdge / Math.max(base.width, base.height), MAX_SCALE);
      const vp    = page.getViewport({ scale });
      canvas.width  = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const jpeg = await canvasToJpeg(canvas, quality);
      pages.push({ w: canvas.width, h: canvas.height, jpeg, pw: base.width, ph: base.height });
      page.cleanup();
      bytes += jpeg.length;
      if (bytes > maxBytes) return null;
      onPage(i);
    }
  } finally {
    canvas.width = 0; canvas.height = 0;   // frees canvas memory on mobile
  }
  return writePdf(pages);
}

// Returns { file } (a smaller PDF File) or { error }. onProgress(pct) is optional.
export async function compressPdf(lib, file, maxBytes, maxPages, onProgress = () => {}) {
  let pdf;
  try {
    pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  } catch (e) {
    if (e?.name === "PasswordException") {
      return { error: "This PDF is password-protected. Save an unlocked copy and try again." };
    }
    return { error: "This PDF is damaged or unreadable. Re-save or re-scan it and try again." };
  }
  try {
    if (!pdf.numPages) return { error: "This PDF has no pages." };
    if (pdf.numPages > maxPages) {
      return { error: `This PDF has ${pdf.numPages} pages. The limit is ${maxPages}; upload only the financial statements section.` };
    }
    for (let a = 0; a < ATTEMPTS.length; a++) {
      const blob = await renderPass(pdf, ATTEMPTS[a], maxBytes, (i) =>
        onProgress(Math.round(((a + i / pdf.numPages) / ATTEMPTS.length) * 100)));
      if (blob && blob.size <= maxBytes) {
        onProgress(100);
        return { file: new File([blob], file.name, { type: "application/pdf", lastModified: Date.now() }) };
      }
    }
    return { error: null };   // could not get under the limit
  } catch {
    return { error: null };   // render failure or out of memory: fall back to the size error
  } finally {
    pdf.destroy();
  }
}
