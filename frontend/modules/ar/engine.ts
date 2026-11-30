"use client";

/**
 * Client-side Canvas AR Overlay Engine.
 * Renders cute vector face accessories / decorative presets directly on HTML5 Canvas
 * so Vercel Serverless never hits bundle size or timeout limits.
 */
export function drawArPresetOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  presetId?: string | null
): void {
  if (!presetId || presetId === "none") return;

  ctx.save();
  const cx = x + w * 0.5;
  const topY = y + h * 0.14;
  const eyeY = y + h * 0.4;
  const cheekY = y + h * 0.52;
  const scale = Math.min(w, h);

  if (presetId === "pink_bunny_sweet") {
    // Bunny ears at top center
    const drawEar = (offsetX: number, tilt: number) => {
      ctx.save();
      ctx.translate(cx + offsetX, topY);
      ctx.rotate(tilt);
      ctx.fillStyle = "#FFF5F7";
      ctx.strokeStyle = "#F48FB1";
      ctx.lineWidth = Math.max(2, scale * 0.008);
      ctx.beginPath();
      ctx.ellipse(0, 0, scale * 0.055, scale * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#F8BBD0";
      ctx.beginPath();
      ctx.ellipse(0, scale * 0.01, scale * 0.028, scale * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawEar(-scale * 0.085, -0.18);
    drawEar(scale * 0.085, 0.18);
  } else if (presetId === "cute_glasses_blush") {
    // Soft rosy blush + pastel round glasses
    ctx.fillStyle = "rgba(255, 143, 177, 0.28)";
    ctx.beginPath();
    ctx.ellipse(cx - scale * 0.14, cheekY, scale * 0.055, scale * 0.032, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + scale * 0.14, cheekY, scale * 0.055, scale * 0.032, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#EC407A";
    ctx.lineWidth = Math.max(2.5, scale * 0.01);
    ctx.beginPath();
    ctx.arc(cx - scale * 0.095, eyeY, scale * 0.068, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + scale * 0.095, eyeY, scale * 0.068, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - scale * 0.027, eyeY);
    ctx.lineTo(cx + scale * 0.027, eyeY);
    ctx.stroke();
  } else if (presetId === "kitty_whiskers") {
    // Kitty ears + whiskers
    const drawCatEar = (dir: -1 | 1) => {
      ctx.fillStyle = "#FFE4EC";
      ctx.strokeStyle = "#F06292";
      ctx.lineWidth = Math.max(2, scale * 0.008);
      ctx.beginPath();
      ctx.moveTo(cx + dir * scale * 0.05, topY + scale * 0.06);
      ctx.lineTo(cx + dir * scale * 0.14, topY - scale * 0.07);
      ctx.lineTo(cx + dir * scale * 0.18, topY + scale * 0.07);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    drawCatEar(-1);
    drawCatEar(1);

    ctx.strokeStyle = "#5D4037";
    ctx.lineWidth = Math.max(2, scale * 0.006);
    for (const dir of [-1, 1] as const) {
      for (const dy of [-0.022, 0, 0.022]) {
        ctx.beginPath();
        ctx.moveTo(cx + dir * scale * 0.1, cheekY + dy * scale);
        ctx.lineTo(cx + dir * scale * 0.22, cheekY + dy * scale * 1.4);
        ctx.stroke();
      }
    }
  } else if (presetId === "royal_princess") {
    // Golden crown
    const cw = scale * 0.22;
    const ch = scale * 0.11;
    ctx.fillStyle = "#FFD54F";
    ctx.strokeStyle = "#F57F17";
    ctx.lineWidth = Math.max(2, scale * 0.007);
    ctx.beginPath();
    ctx.moveTo(cx - cw / 2, topY + ch / 2);
    ctx.lineTo(cx - cw / 2, topY - ch * 0.2);
    ctx.lineTo(cx - cw * 0.2, topY + ch * 0.1);
    ctx.lineTo(cx, topY - ch * 0.5);
    ctx.lineTo(cx + cw * 0.2, topY + ch * 0.1);
    ctx.lineTo(cx + cw / 2, topY - ch * 0.2);
    ctx.lineTo(cx + cw / 2, topY + ch / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (presetId === "sakura_fairy") {
    // Floating sakura petals around edges
    const petals = [
      [0.12, 0.15],
      [0.86, 0.18],
      [0.15, 0.82],
      [0.84, 0.78],
      [0.5, 0.1],
    ];
    ctx.fillStyle = "rgba(255, 183, 197, 0.85)";
    for (const [px, py] of petals) {
      ctx.save();
      ctx.translate(x + w * px, y + h * py);
      ctx.rotate(px * 4);
      ctx.beginPath();
      ctx.ellipse(0, 0, scale * 0.032, scale * 0.018, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}
