export type SessionState =
  | "IDLE"
  | "STARTED"
  | "CAPTURING"
  | "PROCESSING"
  | "PREVIEW"
  | "PRINTING"
  | "COMPLETED"
  | "ERROR"
  | "ABORTED";

export type KioskSubStep =
  | "WELCOME"
  | "PREPARATION"
  | "CAPTURING"
  | "PHOTO_SELECTION"
  | "TEMPLATE_SELECTION"
  | "PREVIEW"
  | "PRINTING"
  | "COMPLETION";

export interface PhotoItem {
  id: string;
  photo_id?: string | null;
  filename: string;
  original_path: string;
  thumbnail_path?: string | null;
  original_url?: string | null;
  thumbnail_url?: string | null;
  preview_url?: string | null;
  storage_provider?: "google_drive" | "supabase" | string;
  storage_file_id?: string | null;
  storage_folder_id?: string | null;
  photo_type?: "original" | "final" | "thumbnail" | "gif" | string;
  upload_status?: "pending" | "uploading" | "completed" | "failed" | string;
  file_size?: number | null;
  created_at: string;
  index: number;
}

export interface SessionDetail {
  session_id: string;
  status: SessionState;
  customer_name?: string | null;
  photos_required: number;
  photos_taken: number;
  photos: PhotoItem[];
  selected_photo_ids?: string[] | null;
  template_id?: string | null;
  filter_name?: string | null;
  frame_color?: string | null;
  sticker_id?: string | null;
  ar_preset_id?: string | null;
  processed_image_path?: string | null;
  processed_image_url?: string | null;
  gif_path?: string | null;
  gif_url?: string | null;
  cloud_share_url?: string | null;
  gallery_access_token?: string | null;
  device_id?: string | null;
  started_at: string;
  completed_at?: string | null;
  error_message?: string | null;
  payment_amount?: number;
  payment_method?: "QRIS" | "VOUCHER" | "FREE" | string;
  payment_status?: "PAID" | "UNPAID" | string;
  payment_ref?: string | null;
}

export interface CameraStatus {
  connected: boolean;
  model: string;
  driver: string;
  battery_level: number;
  message: string;
  wifi_ip?: string | null;
  wifi_port?: number | null;
  wifi_protocol?: string | null;
  hardware_reachable?: boolean | null;
}

export interface PrinterStatus {
  ready: boolean;
  printer_name: string;
  driver: string;
  paper_remaining?: number;
  message: string;
}

export interface HealthStatus {
  status: string;
  version: string;
  camera_driver: string;
  camera_connected: boolean;
  printer_driver: string;
  printer_ready: boolean;
  session_state: SessionState;
  storage_used_percent?: number;
  storage_free_gb?: number;
}

export interface PrintJobRecord {
  id: string;
  session_id: string;
  photo_id?: string | null;
  file_path: string;
  copies: number;
  status: string;
  printer_name?: string | null;
  error_message?: string | null;
  created_at: string;
  completed_at?: string | null;
}

export type TemplateLayoutType =
  | "vertical"
  | "twin_strip"
  | "vertical_4"
  | "twin_strip_4"
  | "ticket"
  | "event_strip"
  | "vertical_2"
  | "landscape_3"
  | "grid"
  | "single"
  | "wide_1"
  | "quad_mini"
  | "custom_mixed";

export interface TemplateOption {
  id: string;
  name: string;
  photos_required: number;
  layout: TemplateLayoutType;
  category?: "strip" | "postcard" | "special" | "single" | "mini" | "mixed";
  aspect_label?: string;
  prints_doubled?: boolean;
  default_frame?: string;
  description: string;
  has_custom_overlay?: boolean;
  custom_overlay_url?: string | null;
}

export interface ImpositionLayoutOption {
  id: string;
  code: string;
  name: string;
  description: string;
  media_inches: string;
  media_size_px: [number, number];
  product_count: number;
  product_size_inches: string;
  product_size_px: [number, number] | string;
  cutting_mechanism: string;
}

export interface StickerOption {
  id: string;
  name: string;
  desc: string;
}

export interface ARPresetOption {
  id: string;
  name: string;
  description: string;
  asset_ids: string[];
}

export interface ARStickerAsset {
  id: string;
  name: string;
  category: string;
  type: "face-anchored" | "canvas-position" | "random-scatter";
  asset: string;
  anchor?: string | null;
  enabled: boolean;
  preview_url?: string | null;
}

export interface ARRenderResponse {
  success: boolean;
  rendered_image_url: string;
  faces_detected: number;
  effects_applied: number;
  message: string;
}

export interface FrameThemeOption {
  id: string;
  name: string;
  hex: string;
}

export interface BoothOperatorConfig {
  defaultTemplateId: string;
  defaultFrameColor: string;
  enablePhotoSelectionStep: boolean;
  enableTemplateSelectionStep: boolean;
  countdownSeconds: number;
  enabledTemplateIds: string[];
  requirePayment?: boolean;
  sessionPriceIdr?: number;
  voucherCodes?: string[];
  enableSoundEffects?: boolean;
  publicShareBaseUrl?: string;
  cameraSourceMode?: "webcam" | "server";
  preferredDeviceId?: string | null;
  isMirrored?: boolean;
  defaultFilter?: string;
  defaultArPreset?: string;
  welcomeScreenMode?: "static" | "live_preview";
  extraPosesBuffer?: number;
}

export interface CustomFilterPreset {
  id: string;
  name: string;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  temperature?: number;
  tint?: number;
  smoothness?: number;
  is_active?: boolean;
  params?: {
    brightness?: number;
    contrast?: number;
    saturation?: number;
    temperature?: number;
    tint?: number;
    smoothness?: number;
  };
  created_at?: string;
  updated_at?: string;
}

export interface SettlementRule {
  id: string;
  name: string;
  basis: "per_photo" | "per_settlement" | string;
  rule_type: "percentage" | "fixed" | string;
  value: number;
  min_gross_threshold: number;
  description?: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SettlementCalculationResult {
  period?: { start_date?: string; end_date?: string };
  summary: {
    gross_revenue: number;
    total_deductions: number;
    net_profit: number;
    net_margin_percent: number;
    completed_sessions: number;
    total_photos_printed: number;
    currency?: string;
  };
  applied_deductions: Array<{
    name: string;
    basis: "per_photo" | "per_settlement" | string;
    rule_type: "percentage" | "fixed" | string;
    value: number;
    min_gross_threshold: number;
    calculated_amount: number;
  }>;
  sessions_detail?: Array<{
    session_id: string;
    customer_name?: string;
    template_id?: string;
    status: string;
    photos_taken: number;
    started_at: string;
    completed_at?: string;
    nominal_idr: number;
  }>;
}
