/**
 * Client-side HTML5 Canvas Image Processing, Accurate Auto-Crop,
 * 4-Dot Perspective Warp (with Alpha Transparency Preservation),
 * Color Filters & 300-DPI Free-Form Page Layout Engine.
 */

export const ID_CARD_MM = { width: 85.6, height: 53.98 };

export const PAPER_MM = {
  A4: { width: 210, height: 297 },
  A3: { width: 297, height: 420 },
  Legal: { width: 215.9, height: 355.6 }
};

export const PX_PER_MM_300DPI = 300 / 25.4;

export const A4_300DPI = {
  width: 2480,
  height: 3508
};

export const ID_CARD_300DPI = {
  width: Math.round(ID_CARD_MM.width * PX_PER_MM_300DPI),   // 1011 px
  height: Math.round(ID_CARD_MM.height * PX_PER_MM_300DPI)  // 638 px
};

export const DEFAULT_CORNERS = [
  { x: 0.08, y: 0.1 },
  { x: 0.92, y: 0.1 },
  { x: 0.92, y: 0.9 },
  { x: 0.08, y: 0.9 }
];

export const FULL_CORNERS = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 }
];

export function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

/**
 * Reads exact raw File bytes into a Data URL with ZERO compression and ZERO resizing.
 */
export function readFileRawLosslessDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export async function readFileAsNormalizedDataUrl(file) {
  return readFileRawLosslessDataUrl(file);
}

/**
 * Rotate any image Data URL 90 degrees clockwise losslessly (PNG with alpha preserved)
 */
export async function rotateImage90(dataUrl) {
  const img = await loadImageElement(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.height;
  canvas.height = img.width;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  return canvas.toDataURL('image/png');
}

/**
 * Improved Auto-Edge Detection:
 * Uses 3x3 Gaussian smoothing + Sobel gradient projection + corner cluster refinement.
 */
export async function detectAutoEdges(dataUrl) {
  const img = await loadImageElement(dataUrl);
  const targetMax = 280;
  const scale = Math.min(1, targetMax / Math.max(img.width, img.height));
  const w = Math.max(48, Math.round(img.width * scale));
  const h = Math.max(48, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const rawGray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    // Treat transparent pixels as bright white background for edge detection
    const a = data[idx + 3] / 255;
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    rawGray[i] = lum * a + 255 * (1 - a);
  }

  const gray = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      gray[y * w + x] = (
        rawGray[(y - 1) * w + (x - 1)] + 2 * rawGray[(y - 1) * w + x] + rawGray[(y - 1) * w + (x + 1)] +
        2 * rawGray[y * w + (x - 1)] + 4 * rawGray[y * w + x] + 2 * rawGray[y * w + (x + 1)] +
        rawGray[(y + 1) * w + (x - 1)] + 2 * rawGray[(y + 1) * w + x] + rawGray[(y + 1) * w + (x + 1)]
      ) / 16;
    }
  }

  const edges = new Float32Array(w * h);
  const rowEnergy = new Float32Array(h);
  const colEnergy = new Float32Array(w);
  let sumEdge = 0;

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const gx =
        -gray[(y - 1) * w + (x - 1)] + gray[(y - 1) * w + (x + 1)] +
        -2 * gray[y * w + (x - 1)] + 2 * gray[y * w + (x + 1)] +
        -gray[(y + 1) * w + (x - 1)] + gray[(y + 1) * w + (x + 1)];
      const gy =
        -gray[(y - 1) * w + (x - 1)] - 2 * gray[(y - 1) * w + x] - gray[(y - 1) * w + (x + 1)] +
        gray[(y + 1) * w + (x - 1)] + 2 * gray[(y + 1) * w + x] + gray[(y + 1) * w + (x + 1)];
      const mag = Math.hypot(gx, gy);
      edges[y * w + x] = mag;
      rowEnergy[y] += mag;
      colEnergy[x] += mag;
      sumEdge += mag;
    }
  }

  const meanEdge = sumEdge / (w * h);
  const thresh = Math.max(30, meanEdge * 1.85);

  const rowMean = rowEnergy.reduce((a, b) => a + b, 0) / h;
  const colMean = colEnergy.reduce((a, b) => a + b, 0) / w;

  const padX = Math.max(3, Math.floor(w * 0.02));
  const padY = Math.max(3, Math.floor(h * 0.02));

  let topY = padY;
  for (let y = padY; y < Math.floor(h * 0.45); y++) {
    if (rowEnergy[y] > rowMean * 1.15) {
      topY = y;
      break;
    }
  }
  let botY = h - padY;
  for (let y = h - padY; y > Math.floor(h * 0.55); y--) {
    if (rowEnergy[y] > rowMean * 1.15) {
      botY = y;
      break;
    }
  }
  let leftX = padX;
  for (let x = padX; x < Math.floor(w * 0.45); x++) {
    if (colEnergy[x] > colMean * 1.15) {
      leftX = x;
      break;
    }
  }
  let rightX = w - padX;
  for (let x = w - padX; x > Math.floor(w * 0.55); x--) {
    if (colEnergy[x] > colMean * 1.15) {
      rightX = x;
      break;
    }
  }

  const boxW = (rightX - leftX) / w;
  const boxH = (botY - topY) / h;
  if (boxW < 0.25 || boxH < 0.22) {
    return DEFAULT_CORNERS.map(c => ({ ...c }));
  }

  const cornerTargets = [
    { x: leftX, y: topY },
    { x: rightX, y: topY },
    { x: rightX, y: botY },
    { x: leftX, y: botY }
  ];

  const searchR = Math.round(Math.min(w, h) * 0.12);
  return cornerTargets.map((target) => {
    let bestScore = -1;
    let bestPt = { x: target.x, y: target.y };

    const y0 = Math.max(padY, target.y - searchR);
    const y1 = Math.min(h - padY, target.y + searchR);
    const x0 = Math.max(padX, target.x - searchR);
    const x1 = Math.min(w - padX, target.x + searchR);

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const mag = edges[y * w + x];
        if (mag > thresh) {
          const dist = Math.hypot(x - target.x, y - target.y);
          const score = mag / (1 + dist * 0.35);
          if (score > bestScore) {
            bestScore = score;
            bestPt = { x, y };
          }
        }
      }
    }

    return {
      x: Math.min(0.985, Math.max(0.015, bestPt.x / w)),
      y: Math.min(0.985, Math.max(0.015, bestPt.y / h))
    };
  });
}

function computeHomography(dstPts, srcPts) {
  const A = [];
  const b = [];

  for (let i = 0; i < 4; i++) {
    const u = dstPts[i].x;
    const v = dstPts[i].y;
    const x = srcPts[i].x;
    const y = srcPts[i].y;

    A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
    b.push(y);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) {
        pivot = row;
      }
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    const div = A[col][col] || 1e-10;
    for (let j = col; j < n; j++) A[col][j] /= div;
    b[col] /= div;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < n; j++) A[row][j] -= factor * A[col][j];
      b[row] -= factor * b[col];
    }
  }

  return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
}

/**
 * Apply Document Scan Filters + Brightness/Contrast while preserving PNG Alpha Transparency
 * filter: 'original' | 'magic_color' | 'bw_scan' | 'grayscale_hd'
 */
export function applyDocumentFilter(imageData, filter = 'original', brightness = 0, contrast = 0) {
  const d = imageData.data;
  const len = d.length;

  let whiteGain = 1;
  if (filter === 'magic_color') {
    let maxLum = 185;
    for (let i = 0; i < len; i += 16) {
      if (d[i + 3] < 20) continue;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum > maxLum && lum < 252) maxLum = lum;
    }
    whiteGain = Math.min(1.42, 248 / Math.max(168, maxLum));
  }

  const contrastFactor = contrast !== 0 ? (259 * (contrast + 255)) / (255 * (259 - contrast)) : 1;

  for (let i = 0; i < len; i += 4) {
    // Preserve transparent pixels untouched
    if (d[i + 3] < 8) continue;

    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];

    if (filter === 'magic_color') {
      r *= whiteGain;
      g *= whiteGain;
      b *= whiteGain;
      r = ((r / 255 - 0.5) * 1.16 + 0.5) * 255;
      g = ((g / 255 - 0.5) * 1.16 + 0.5) * 255;
      b = ((b / 255 - 0.5) * 1.16 + 0.5) * 255;
      const avg = (r + g + b) / 3;
      r = avg + (r - avg) * 1.18;
      g = avg + (g - avg) * 1.18;
      b = avg + (b - avg) * 1.18;
    } else if (filter === 'bw_scan') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      let v = ((lum - 44) / (190 - 44)) * 255;
      v = Math.max(0, Math.min(255, v));
      v = Math.pow(v / 255, 1.15) * 255;
      if (v > 224) v = 255;
      r = g = b = v;
    } else if (filter === 'grayscale_hd') {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = g = b = lum;
    }

    if (brightness !== 0) {
      r += brightness * 2.2;
      g += brightness * 2.2;
      b += brightness * 2.2;
    }
    if (contrast !== 0) {
      r = contrastFactor * (r - 128) + 128;
      g = contrastFactor * (g - 128) + 128;
      b = contrastFactor * (b - 128) + 128;
    }

    d[i] = Math.max(0, Math.min(255, r));
    d[i + 1] = Math.max(0, Math.min(255, g));
    d[i + 2] = Math.max(0, Math.min(255, b));
  }

  return imageData;
}

export function estimateQuadAspectDimensions(imgWidth, imgHeight, corners, maxDim = 2200) {
  const pts = corners.map(c => ({ x: c.x * imgWidth, y: c.y * imgHeight }));
  const topW = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  const botW = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
  const leftH = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
  const rightH = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);

  const outW = Math.max(64, Math.round((topW + botW) / 2));
  const outH = Math.max(64, Math.round((leftH + rightH) / 2));
  const scale = Math.min(1, maxDim / Math.max(outW, outH));
  return {
    width: Math.max(64, Math.round(outW * scale)),
    height: Math.max(64, Math.round(outH * scale))
  };
}

/**
 * Warp 4-corner selection to a crisp perspective-corrected PNG preserving Alpha Transparency.
 * Use maxDim = 650 for instant 60fps interactive preview, or maxDim = 2200 for final 300-DPI export.
 */
export async function warpAndFilterDocument(
  dataUrl,
  corners = DEFAULT_CORNERS,
  {
    filter = 'original',
    brightness = 0,
    contrast = 0,
    maxDim = 2000,
    targetWidth = null,
    targetHeight = null
  } = {}
) {
  const img = await loadImageElement(dataUrl);
  const dims = (targetWidth && targetHeight)
    ? { width: targetWidth, height: targetHeight }
    : estimateQuadAspectDimensions(img.width, img.height, corners, maxDim);

  const outWidth = dims.width;
  const outHeight = dims.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = img.width;
  srcCanvas.height = img.height;
  const srcCtx = srcCanvas.getContext('2d');
  srcCtx.clearRect(0, 0, img.width, img.height);
  srcCtx.drawImage(img, 0, 0);
  const srcData = srcCtx.getImageData(0, 0, img.width, img.height).data;
  const sw = img.width;
  const sh = img.height;

  const srcPts = corners.map(pt => ({
    x: pt.x * (sw - 1),
    y: pt.y * (sh - 1)
  }));

  const dstPts = [
    { x: 0, y: 0 },
    { x: outWidth - 1, y: 0 },
    { x: outWidth - 1, y: outHeight - 1 },
    { x: 0, y: outHeight - 1 }
  ];

  const H = computeHomography(dstPts, srcPts);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outWidth;
  outCanvas.height = outHeight;
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(outWidth, outHeight);
  const outData = outImg.data;

  for (let v = 0; v < outHeight; v++) {
    for (let u = 0; u < outWidth; u++) {
      const denom = H[6] * u + H[7] * v + H[8];
      const sx = (H[0] * u + H[1] * v + H[2]) / denom;
      const sy = (H[3] * u + H[4] * v + H[5]) / denom;

      const dstIdx = (v * outWidth + u) * 4;
      if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
        // Keep outside-boundary pixels transparent
        outData[dstIdx] = 0;
        outData[dstIdx + 1] = 0;
        outData[dstIdx + 2] = 0;
        outData[dstIdx + 3] = 0;
        continue;
      }

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dx = sx - x0;
      const dy = sy - y0;
      const invDx = 1 - dx;
      const invDy = 1 - dy;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;

      const w00 = invDx * invDy;
      const w10 = dx * invDy;
      const w01 = invDx * dy;
      const w11 = dx * dy;

      outData[dstIdx] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      outData[dstIdx + 1] = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      outData[dstIdx + 2] = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
      outData[dstIdx + 3] = srcData[i00 + 3] * w00 + srcData[i10 + 3] * w10 + srcData[i01 + 3] * w01 + srcData[i11 + 3] * w11;
    }
  }

  applyDocumentFilter(outImg, filter, brightness, contrast);
  outCtx.putImageData(outImg, 0, 0);
  return {
    dataUrl: outCanvas.toDataURL('image/png'),
    width: outWidth,
    height: outHeight
  };
}

/**
 * Compute real-world paper pixel size for a target DPI
 */
export function getPaperPixelSize(paperSize = 'A4', orientation = 'portrait', dpi = 300) {
  const basePaper = PAPER_MM[paperSize] || PAPER_MM.A4;
  const mmW = orientation === 'landscape' ? basePaper.height : basePaper.width;
  const mmH = orientation === 'landscape' ? basePaper.width : basePaper.height;
  const effectiveDpi = paperSize === 'A3' && dpi === 300 ? 220 : dpi;
  const pxPerMm = effectiveDpi / 25.4;
  return {
    mmW,
    mmH,
    pxPerMm,
    width: Math.round(mmW * pxPerMm),
    height: Math.round(mmH * pxPerMm)
  };
}

/**
 * Compose multiple freely-placed items onto a printable sheet (A4 / A3 / Legal)
 * while maintaining alpha transparency between layers!
 * Each item: { id, croppedUrl, x, y, w, h, rotation, label } (x,y,w,h are 0..1 fractions of sheet)
 */
export async function composeFreeLayoutSheet({
  items = [],
  paperSize = 'A4',
  orientation = 'portrait',
  colorMode = 'color',
  showCutGuides = false,
  dpi = 300
}) {
  const { width, height, pxPerMm } = getPaperPixelSize(paperSize, orientation, dpi);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Clean paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const item of items) {
    const srcUrl = item.croppedUrl || item.url;
    if (!srcUrl) continue;
    const img = await loadImageElement(srcUrl);

    const drawX = Math.round(item.x * canvas.width);
    const drawY = Math.round(item.y * canvas.height);
    const drawW = Math.max(16, Math.round(item.w * canvas.width));
    const drawH = Math.max(16, Math.round(item.h * canvas.height));

    ctx.save();
    if (colorMode === 'bw') {
      ctx.filter = 'grayscale(100%) contrast(112%)';
    }
    const rot = ((item.rotation || 0) * Math.PI) / 180;
    if (rot !== 0) {
      ctx.translate(drawX + drawW / 2, drawY + drawH / 2);
      ctx.rotate(rot);
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    }
    ctx.restore();

    if (showCutGuides) {
      ctx.save();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = Math.max(1.5, pxPerMm * 0.2);
      const tick = Math.round(2.5 * pxPerMm);
      [
        [drawX - 4, drawY, -1, 0], [drawX, drawY - 4, 0, -1],
        [drawX + drawW + 4, drawY, 1, 0], [drawX + drawW, drawY - 4, 0, -1],
        [drawX - 4, drawY + drawH, -1, 0], [drawX, drawY + drawH + 4, 0, 1],
        [drawX + drawW + 4, drawY + drawH, 1, 0], [drawX + drawW, drawY + drawH + 4, 0, 1]
      ].forEach(([cx, cy, dx, dy]) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + dx * tick, cy + dy * tick);
        ctx.stroke();
      });
      ctx.restore();
    }
  }

  const printDataUrl = canvas.toDataURL('image/png');

  // Compact fast preview
  const prevCanvas = document.createElement('canvas');
  prevCanvas.width = orientation === 'landscape' ? 1123 : 794;
  prevCanvas.height = orientation === 'landscape' ? 794 : 1123;
  const prevCtx = prevCanvas.getContext('2d');
  prevCtx.fillStyle = '#FFFFFF';
  prevCtx.fillRect(0, 0, prevCanvas.width, prevCanvas.height);
  prevCtx.drawImage(canvas, 0, 0, prevCanvas.width, prevCanvas.height);
  const previewDataUrl = prevCanvas.toDataURL('image/jpeg', 0.9);

  return { printDataUrl, previewDataUrl };
}

function uint8ArrayToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Render 1 or more pages (e.g. Page 1 = Front Side, Page 2 = Back Side) into
 * crisp 300-DPI sheet images AND compile multi-page print-ready PDF when >1 page.
 */
export async function composeMultiPageSheets({
  items = [],
  paperSize = 'A4',
  orientation = 'portrait',
  colorMode = 'color',
  showCutGuides = false,
  dpi = 300
}) {
  const pageNumbers = Array.from(
    new Set(items.map(it => Number(it.pageIndex) || 1))
  ).sort((a, b) => a - b);

  if (pageNumbers.length === 0) {
    pageNumbers.push(1);
  }

  const pageSheets = [];
  for (const pNum of pageNumbers) {
    const pageItems = items.filter(it => (Number(it.pageIndex) || 1) === pNum);
    const rendered = await composeFreeLayoutSheet({
      items: pageItems,
      paperSize,
      orientation,
      colorMode,
      showCutGuides,
      dpi
    });
    pageSheets.push({
      pageNumber: pNum,
      printDataUrl: rendered.printDataUrl,
      previewDataUrl: rendered.previewDataUrl
    });
  }

  if (pageSheets.length === 1) {
    return {
      pageCount: 1,
      printDataUrl: pageSheets[0].printDataUrl,
      previewDataUrl: pageSheets[0].previewDataUrl,
      pagePreviews: [pageSheets[0].previewDataUrl],
      pageUrls: [pageSheets[0].printDataUrl],
      isMultiPagePdf: false
    };
  }

  // Compile 2+ pages into a true multi-page PDF at exact mm -> pt paper dimensions
  const basePaper = PAPER_MM[paperSize] || PAPER_MM.A4;
  const mmW = orientation === 'landscape' ? basePaper.height : basePaper.width;
  const mmH = orientation === 'landscape' ? basePaper.width : basePaper.height;
  const ptW = (mmW * 72) / 25.4;
  const ptH = (mmH * 72) / 25.4;

  const { PDFDocument } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  for (const sheet of pageSheets) {
    const base64 = sheet.printDataUrl.split(',')[1];
    const pngBytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const embedded = await pdfDoc.embedPng(pngBytes);
    const page = pdfDoc.addPage([ptW, ptH]);
    page.drawImage(embedded, { x: 0, y: 0, width: ptW, height: ptH });
  }

  const pdfBytes = await pdfDoc.save();
  const pdfDataUrl = `data:application/pdf;base64,${uint8ArrayToBase64(pdfBytes)}`;

  return {
    pageCount: pageSheets.length,
    printDataUrl: pdfDataUrl,
    previewDataUrl: pageSheets[0].previewDataUrl,
    pagePreviews: pageSheets.map(s => s.previewDataUrl),
    pageUrls: pageSheets.map(s => s.printDataUrl),
    isMultiPagePdf: true
  };
}

export async function warpAndFilterIdCard(
  dataUrl,
  corners = DEFAULT_CORNERS,
  filter = 'original',
  outWidth = ID_CARD_300DPI.width,
  outHeight = ID_CARD_300DPI.height
) {
  const res = await warpAndFilterDocument(dataUrl, corners, {
    filter,
    targetWidth: outWidth,
    targetHeight: outHeight
  });
  return res.dataUrl;
}
