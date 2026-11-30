import {
  ImpositionLayoutOption,
  TemplateOption,
} from "@/types/photobooth";
import {
  DEFAULT_FRAME_THEMES,
  DEFAULT_STICKER_OPTIONS,
  DEFAULT_TEMPLATES,
} from "@/lib/defaults";

export const FULL_TEMPLATE_CATALOG: TemplateOption[] = [
  ...DEFAULT_TEMPLATES,
  {
    id: "quad_mini_4",
    name: "Quad Mini Print 2×2 (4 Pose)",
    photos_required: 4,
    layout: "quad_mini",
    category: "mini",
    aspect_label: "4× Mini 2x3 • 4R",
    prints_doubled: false,
    default_frame: "cream",
    description:
      "4 foto mini 2×3 inch dalam 1 lembar 4R (Layout B) dengan panduan potong silang.",
  },
  {
    id: "mixed_hero_3",
    name: "Custom Mixed Hero + 2 Mini (3 Pose)",
    photos_required: 3,
    layout: "custom_mixed",
    category: "mixed",
    aspect_label: "1 Hero + 2 Mini • 4R",
    prints_doubled: false,
    default_frame: "pink",
    description:
      "1 foto Square Hero besar (4×4 inch) + 2 foto mini (2×2 inch) pada 1 lembar 4R (Layout D).",
  },
];

export const IMPOSITION_LAYOUTS: ImpositionLayoutOption[] = [
  {
    id: "layout_a",
    code: "A",
    name: "Layout A - Double Strip",
    description: "2 buah Photo Strip (2 x 6 inch) berdampingan pada 1 media 4R.",
    media_inches: "4 x 6 inch",
    media_size_px: [1200, 1800],
    product_count: 2,
    product_size_inches: "2 x 6 inch",
    product_size_px: [600, 1800],
    cutting_mechanism: "Potong vertikal di bagian tengah (X = 600 px).",
  },
  {
    id: "layout_b",
    code: "B",
    name: "Layout B - Quad Mini Print",
    description: "4 buah Mini Photo (2 x 3 inch) dalam grid 2x2 pada 1 media 4R.",
    media_inches: "4 x 6 inch",
    media_size_px: [1200, 1800],
    product_count: 4,
    product_size_inches: "2 x 3 inch",
    product_size_px: [600, 900],
    cutting_mechanism:
      "Potong silang (1 potong vertikal tengah + 1 potong horizontal tengah).",
  },
  {
    id: "layout_c",
    code: "C",
    name: "Layout C - Single Full Print",
    description:
      "1 buah Photo Collage / Postcard utuh (4 x 6 inch) tanpa pemotongan.",
    media_inches: "4 x 6 inch",
    media_size_px: [1200, 1800],
    product_count: 1,
    product_size_inches: "4 x 6 inch",
    product_size_px: [1200, 1800],
    cutting_mechanism: "Nol pemotongan (langsung jadi 1 lembar 4R).",
  },
  {
    id: "layout_d",
    code: "D",
    name: "Layout D - Custom Mixed Layout",
    description: "1 Foto Square Hero (4 x 4 inch) + 2 Mini Photo (2 x 2 inch).",
    media_inches: "4 x 6 inch",
    media_size_px: [1200, 1800],
    product_count: 3,
    product_size_inches: "1x (4 x 4 inch) + 2x (2 x 2 inch)",
    product_size_px: "1x (1200 x 1200 px) + 2x (600 x 600 px)",
    cutting_mechanism:
      "Potong horizontal pada Y = 1200 px, dan potong vertikal bawah pada X = 600 px.",
  },
];

export { DEFAULT_FRAME_THEMES, DEFAULT_STICKER_OPTIONS };
