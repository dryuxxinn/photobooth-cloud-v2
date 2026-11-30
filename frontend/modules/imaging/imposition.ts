"use client";

/**
 * Client-side Print Imposition Engine (4R = 1200 x 1800 px @ 300 DPI)
 * Supports Layouts A (Double Strip), B (Quad Mini), C (Single Full), D (Custom Mixed)
 * with optional dashed physical cutting guides.
 */

export const MEDIA_4R_WIDTH = 1200;
export const MEDIA_4R_HEIGHT = 1800;

export function drawDashedCuttingGuide(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color = "#C3C3C3"
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 12]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

export function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  radius = 0
): void {
  const sw = "naturalWidth" in img ? img.naturalWidth : img.width;
  const sh = "naturalHeight" in img ? img.naturalHeight : img.height;
  if (!sw || !sh) return;

  const srcRatio = sw / sh;
  const dstRatio = dw / dh;

  let sx = 0;
  let sy = 0;
  let cropW = sw;
  let cropH = sh;

  if (srcRatio > dstRatio) {
    cropW = sh * dstRatio;
    sx = (sw - cropW) / 2;
  } else {
    cropH = sw / dstRatio;
    sy = (sh - cropH) / 2;
  }

  ctx.save();
  if (radius > 0) {
    ctx.beginPath();
    ctx.roundRect(dx, dy, dw, dh, radius);
    ctx.clip();
  }
  ctx.drawImage(img, sx, sy, cropW, cropH, dx, dy, dw, dh);
  ctx.restore();
}

/**
 * Duplicates a 600x1800 photo strip side-by-side onto a 4R (1200x1800) print sheet (Layout A).
 */
export function imposeDoubleStrip4R(
  singleStripCanvas: HTMLCanvasElement,
  showGuides = true
): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = MEDIA_4R_WIDTH;
  out.height = MEDIA_4R_HEIGHT;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, out.width, out.height);

  ctx.drawImage(singleStripCanvas, 0, 0, 600, 1800);
  ctx.drawImage(singleStripCanvas, 600, 0, 600, 1800);

  if (showGuides) {
    drawDashedCuttingGuide(ctx, 600, 0, 600, 1800);
  }
  return out;
}
