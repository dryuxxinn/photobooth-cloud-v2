"use client";

import {
  DEFAULT_FRAME_THEMES,
  getFilterCss,
} from "@/lib/defaults";
import { FULL_TEMPLATE_CATALOG } from "@/modules/templates/catalog";
import { drawArPresetOnCanvas } from "@/modules/ar/engine";
import {
  drawDashedCuttingGuide,
  drawImageCover,
  imposeDoubleStrip4R,
  MEDIA_4R_HEIGHT,
  MEDIA_4R_WIDTH,
} from "./imposition";

export interface ComposeStripOptions {
  photoUrls: string[];
  templateId: string;
  frameColor?: string;
  filterName?: string;
  stickerId?: string;
  arPresetId?: string | null;
  customText?: string;
  customOverlayUrl?: string | null;
  brandTitle?: string;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = url;
  });
}

function getFramePalette(frameColor = "pink"): {
  bg: string;
  text: string;
  accent: string;
} {
  const found = DEFAULT_FRAME_THEMES.find((f) => f.id === frameColor);
  const bg = found?.hex || "#F6C9D2";
  const isDark = frameColor === "black" || frameColor === "burgundy";
  return {
    bg,
    text: isDark ? "#FFF5F7" : "#4A2C35",
    accent: isDark ? "#F8BBD0" : "#D86C88",
  };
}

function drawCornerStickers(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  stickerId: string,
  accent: string
) {
  if (!stickerId || stickerId === "none") return;
  ctx.save();
  ctx.fillStyle = accent;
  ctx.font = `bold ${Math.round(w * 0.045)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const glyph =
    stickerId === "hearts_only"
      ? "♥"
      : stickerId === "flowers_only"
      ? "✿"
      : stickerId === "sparkles_only"
      ? "✦"
      : "🎀";

  const pts = [
    [w * 0.07, h * 0.035],
    [w * 0.93, h * 0.035],
    [w * 0.07, h * 0.965],
    [w * 0.93, h * 0.965],
  ];
  for (const [px, py] of pts) {
    ctx.fillText(glyph, px, py);
  }
  ctx.restore();
}

/**
 * Client-side HTML5 Canvas High-Resolution Photobooth Strip & 4R Composer.
 * Produces print-ready 300 DPI JPEG Data URL directly in browser.
 */
export async function composeSessionStripDataUrl(
  opts: ComposeStripOptions
): Promise<string> {
  const tpl =
    FULL_TEMPLATE_CATALOG.find((t) => t.id === opts.templateId) ||
    FULL_TEMPLATE_CATALOG[0];
  const palette = getFramePalette(opts.frameColor || tpl.default_frame || "pink");
  const filterCss = getFilterCss(opts.filterName || "original");
  const brandTitle = opts.brandTitle || "SWEET STUDIO";
  const dateLabel = new Date().toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const loadedImages: HTMLImageElement[] = [];
  for (const url of opts.photoUrls) {
    try {
      loadedImages.push(await loadImage(url));
    } catch {
      // skip unloadable frame
    }
  }
  if (loadedImages.length === 0) {
    throw new Error("Tidak ada foto yang dapat dimuat untuk menyusun frame.");
  }

  const pickPhoto = (idx: number) => loadedImages[idx % loadedImages.length];

  const drawSlot = (
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    x: number,
    y: number,
    w: number,
    h: number,
    radius = 16
  ) => {
    ctx.save();
    ctx.filter = filterCss !== "none" ? filterCss : "none";
    drawImageCover(ctx, img, x, y, w, h, radius);
    ctx.restore();
    drawArPresetOnCanvas(ctx, x, y, w, h, opts.arPresetId);
  };

  let canvas = document.createElement("canvas");
  const layout = tpl.layout;

  if (
    layout === "vertical" ||
    layout === "vertical_4" ||
    layout === "twin_strip" ||
    layout === "twin_strip_4" ||
    layout === "event_strip" ||
    layout === "vertical_2"
  ) {
    // 2x6 Strip (600x1800)
    canvas.width = 600;
    canvas.height = 1800;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, 600, 1800);

    const count =
      layout === "vertical_4" || layout === "twin_strip_4"
        ? 4
        : layout === "vertical_2"
        ? 2
        : 3;

    const padX = 36;
    const padTop = 52;
    const footerH = 210;
    const gap = 24;
    const slotW = 600 - padX * 2;
    const slotH = Math.floor(
      (1800 - padTop - footerH - gap * (count - 1)) / count
    );

    for (let i = 0; i < count; i++) {
      const y = padTop + i * (slotH + gap);
      drawSlot(ctx, pickPhoto(i), padX, y, slotW, slotH, 16);
    }

    // Footer branding
    ctx.fillStyle = palette.text;
    ctx.textAlign = "center";
    ctx.font = "bold 30px sans-serif";
    ctx.fillText(
      (opts.customText || brandTitle).toUpperCase(),
      300,
      1800 - 110
    );
    ctx.font = "600 18px sans-serif";
    ctx.fillStyle = palette.accent;
    ctx.fillText(dateLabel, 300, 1800 - 68);

    drawCornerStickers(ctx, 600, 1800, opts.stickerId || "sweet_bows", palette.accent);

    if (layout === "twin_strip" || layout === "twin_strip_4") {
      canvas = imposeDoubleStrip4R(canvas, true);
    }
  } else if (layout === "quad_mini") {
    // Layout B: 4R (1200x1800) -> 4x Mini 2x3 (600x900)
    canvas.width = MEDIA_4R_WIDTH;
    canvas.height = MEDIA_4R_HEIGHT;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, MEDIA_4R_WIDTH, MEDIA_4R_HEIGHT);

    const cells = [
      [0, 0],
      [600, 0],
      [0, 900],
      [600, 900],
    ];
    cells.forEach(([cx, cy], i) => {
      drawSlot(ctx, pickPhoto(i), cx + 32, cy + 32, 600 - 64, 900 - 140, 16);
      ctx.fillStyle = palette.text;
      ctx.textAlign = "center";
      ctx.font = "bold 22px sans-serif";
      ctx.fillText(opts.customText || brandTitle, cx + 300, cy + 900 - 52);
    });
    drawDashedCuttingGuide(ctx, 600, 0, 600, 1800);
    drawDashedCuttingGuide(ctx, 0, 900, 1200, 900);
  } else if (layout === "custom_mixed") {
    // Layout D: 4R (1200x1800) -> 1 Hero 1200x1200 + 2 Mini 600x600
    canvas.width = MEDIA_4R_WIDTH;
    canvas.height = MEDIA_4R_HEIGHT;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, MEDIA_4R_WIDTH, MEDIA_4R_HEIGHT);

    drawSlot(ctx, pickPhoto(0), 40, 40, 1120, 1060, 20);
    ctx.fillStyle = palette.text;
    ctx.textAlign = "center";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText(opts.customText || brandTitle, 600, 1152);

    drawSlot(ctx, pickPhoto(1), 32, 1232, 536, 536, 16);
    drawSlot(ctx, pickPhoto(2), 632, 1232, 536, 536, 16);

    drawDashedCuttingGuide(ctx, 0, 1200, 1200, 1200);
    drawDashedCuttingGuide(ctx, 600, 1200, 600, 1800);
  } else if (layout === "landscape_3" || layout === "wide_1") {
    // Landscape 6x4 (1800x1200)
    canvas.width = 1800;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, 1800, 1200);

    if (layout === "wide_1") {
      drawSlot(ctx, pickPhoto(0), 60, 60, 1680, 960, 24);
    } else {
      const slotW = 520;
      const gap = 40;
      const startX = (1800 - (slotW * 3 + gap * 2)) / 2;
      for (let i = 0; i < 3; i++) {
        drawSlot(ctx, pickPhoto(i), startX + i * (slotW + gap), 70, slotW, 920, 18);
      }
    }
    ctx.fillStyle = palette.text;
    ctx.textAlign = "center";
    ctx.font = "bold 34px sans-serif";
    ctx.fillText(`${opts.customText || brandTitle}  •  ${dateLabel}`, 900, 1110);
    drawCornerStickers(ctx, 1800, 1200, opts.stickerId || "sweet_bows", palette.accent);
  } else {
    // 4R Portrait (1200x1800): grid, ticket, single polaroid
    canvas.width = MEDIA_4R_WIDTH;
    canvas.height = MEDIA_4R_HEIGHT;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, MEDIA_4R_WIDTH, MEDIA_4R_HEIGHT);

    if (layout === "single") {
      drawSlot(ctx, pickPhoto(0), 70, 90, 1060, 1340, 20);
    } else {
      // 2x2 grid or ticket
      const padX = 56;
      const padTop = layout === "ticket" ? 150 : 70;
      const gap = 32;
      const slotW = (1200 - padX * 2 - gap) / 2;
      const slotH = layout === "ticket" ? 660 : 710;

      if (layout === "ticket") {
        ctx.fillStyle = palette.accent;
        ctx.textAlign = "center";
        ctx.font = "bold 36px sans-serif";
        ctx.fillText("★  ADMIT ONE • MOVIE NIGHT  ★", 600, 96);
      }

      const positions = [
        [padX, padTop],
        [padX + slotW + gap, padTop],
        [padX, padTop + slotH + gap],
        [padX + slotW + gap, padTop + slotH + gap],
      ];
      positions.forEach(([px, py], i) => {
        drawSlot(ctx, pickPhoto(i), px, py, slotW, slotH, 18);
      });
    }

    ctx.fillStyle = palette.text;
    ctx.textAlign = "center";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText((opts.customText || brandTitle).toUpperCase(), 600, 1665);
    ctx.font = "600 22px sans-serif";
    ctx.fillStyle = palette.accent;
    ctx.fillText(dateLabel, 600, 1715);
    drawCornerStickers(
      ctx,
      MEDIA_4R_WIDTH,
      MEDIA_4R_HEIGHT,
      opts.stickerId || "sweet_bows",
      palette.accent
    );
  }

  // Optional custom PNG frame overlay uploaded via Admin
  if (opts.customOverlayUrl) {
    try {
      const overlayImg = await loadImage(opts.customOverlayUrl);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(overlayImg, 0, 0, canvas.width, canvas.height);
    } catch {
      // ignore if overlay fails to load
    }
  }

  return canvas.toDataURL("image/jpeg", 0.92);
}
