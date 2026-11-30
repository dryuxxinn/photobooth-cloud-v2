import {
  ARPresetOption,
  ARRenderResponse,
  ARStickerAsset,
  BoothOperatorConfig,
  CameraStatus,
  CustomFilterPreset,
  FrameThemeOption,
  HealthStatus,
  ImpositionLayoutOption,
  PhotoItem,
  PrinterStatus,
  PrintJobRecord,
  SessionDetail,
  SessionState,
  SettlementCalculationResult,
  SettlementRule,
  StickerOption,
  TemplateOption,
} from "@/types/photobooth";
import {
  configureAgentCamera,
  getUnifiedCameraStatus,
  getUnifiedPrinterStatus,
} from "@/modules/hardware/public";

/**
 * Runtime mode detection:
 * - Default ("serverless"): calls same-origin Next.js Modular Monolith API routes (/api/*) backed by Supabase.
 * - Legacy ("legacy"): calls external FastAPI backend if NEXT_PUBLIC_RUNTIME_MODE=legacy.
 */
export function isServerlessMode(): boolean {
  return (process.env.NEXT_PUBLIC_RUNTIME_MODE || "serverless") !== "legacy";
}

export function getApiBaseUrl(): string {
  if (isServerlessMode()) {
    return "/api";
  }
  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  if (envUrl && !envUrl.includes("localhost")) {
    return envUrl.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    const host = window.location.hostname || "localhost";
    if (host.startsWith("booth.")) {
      return `${window.location.protocol}//api-${host}`;
    }
    if (window.location.protocol === "https:") {
      return window.location.origin;
    }
    return `http://${host}:8000`;
  }
  return envUrl || "http://localhost:8000";
}

export function getWsUrl(): string {
  const base = getApiBaseUrl();
  if (typeof window !== "undefined") {
    const host = window.location.hostname || "localhost";
    if (host.startsWith("booth.")) {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      return `${proto}//api-${host}/ws/session`;
    }
    if (!base || base === window.location.origin || base === "/api") {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      return `${proto}//${window.location.host}/ws/session`;
    }
  }
  return base.replace(/^http/, "ws") + "/ws/session";
}

export function resolveStorageUrl(
  relativePath?: string | null,
  cacheBust?: string | number
): string {
  if (!relativePath) return "";
  const suffix = cacheBust ? `${relativePath.includes("?") ? "&" : "?"}v=${encodeURIComponent(String(cacheBust))}` : "";
  if (
    relativePath.startsWith("http://") ||
    relativePath.startsWith("https://") ||
    relativePath.startsWith("data:") ||
    relativePath.startsWith("blob:")
  ) {
    return `${relativePath}${suffix}`;
  }
  const clean = relativePath.startsWith("/") ? relativePath : `/${relativePath}`;
  if (isServerlessMode()) {
    return `${clean}${suffix}`;
  }
  return `${getApiBaseUrl()}${clean}${suffix}`;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token =
    typeof window !== "undefined"
      ? window.localStorage.getItem("dryu_auth_token")
      : null;

  const authHeaders: Record<string, string> = {};
  if (token) {
    authHeaders["Authorization"] = `Bearer ${token}`;
    authHeaders["X-Auth-Token"] = token;
  }

  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...authHeaders,
      ...(options?.headers || {}),
    },
  });
  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data.detail) errMsg = data.detail;
    } catch {
      // ignore JSON parse error
    }
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export const photoboothApi = {
  getHealth: () => request<HealthStatus>("/health"),

  getCameraStatus: (): Promise<CameraStatus> => {
    if (isServerlessMode() && typeof window !== "undefined") {
      return getUnifiedCameraStatus();
    }
    return request<CameraStatus>("/camera/status");
  },

  getPrinterStatus: (): Promise<PrinterStatus> => {
    if (isServerlessMode() && typeof window !== "undefined") {
      return getUnifiedPrinterStatus();
    }
    return request<PrinterStatus>("/printer/status");
  },

  getOperatorConfig: () => request<Partial<BoothOperatorConfig>>("/session/config"),
  saveOperatorConfig: (config: Partial<BoothOperatorConfig>) =>
    request<Partial<BoothOperatorConfig>>("/session/config", {
      method: "POST",
      body: JSON.stringify(config),
    }),

  getTemplatesData: () =>
    request<{
      templates: TemplateOption[];
      frame_themes?: FrameThemeOption[];
      sticker_options?: StickerOption[];
      ar_presets?: ARPresetOption[];
    }>("/templates"),

  getCurrentSession: () =>
    request<{
      active: boolean;
      state: SessionState;
      session: SessionDetail | null;
    }>("/session/current"),

  getSessionById: (sessionId: string) =>
    request<SessionDetail>(`/session/${encodeURIComponent(sessionId)}`),

  getSessionHistory: (limit: number = 25) =>
    request<{ sessions: SessionDetail[] }>(`/session/history?limit=${limit}`),

  getPrintJobs: () => request<{ jobs: PrintJobRecord[] }>("/printer/jobs"),

  getImpositionLayouts: () =>
    request<{
      layouts: ImpositionLayoutOption[];
      default_media: {
        name: string;
        inches: string;
        resolution_300dpi: [number, number];
      };
    }>("/imposition/layouts"),

  getArPresets: () => request<ARPresetOption[]>("/ar/presets"),

  getArAssets: (category?: string) =>
    request<ARStickerAsset[]>(
      category ? `/ar/assets?category=${encodeURIComponent(category)}` : "/ar/assets"
    ),

  previewAr: async (payload: {
    photo_id?: string;
    session_id?: string;
    image_path?: string;
    image_data?: string;
    preset_id?: string;
    filter_name?: string;
    seed?: number;
    inherit_color_grading?: boolean;
  }): Promise<ARRenderResponse> => {
    if (isServerlessMode()) {
      return {
        success: true,
        rendered_image_url: payload.image_data || "",
        faces_detected: 1,
        effects_applied: payload.preset_id && payload.preset_id !== "none" ? 1 : 0,
        message: "AR preview dirender langsung pada Canvas browser.",
      };
    }
    return request<ARRenderResponse>("/ar/preview", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  renderAr: async (payload: {
    photo_id?: string;
    session_id?: string;
    image_path?: string;
    image_data?: string;
    preset_id?: string;
    filter_name?: string;
    seed?: number;
    inherit_color_grading?: boolean;
  }): Promise<ARRenderResponse> => {
    if (isServerlessMode()) {
      return {
        success: true,
        rendered_image_url: payload.image_data || "",
        faces_detected: 1,
        effects_applied: payload.preset_id && payload.preset_id !== "none" ? 1 : 0,
        message: "AR render dijalankan pada Canvas browser.",
      };
    }
    return request<ARRenderResponse>("/ar/render", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  startSession: (payload: {
    customer_name?: string;
    photos_required: number;
    template_id: string;
    frame_color?: string;
    filter_name?: string;
    ar_preset_id?: string;
    payment_amount?: number;
    payment_method?: string;
    payment_status?: string;
    payment_ref?: string | null;
    force?: boolean;
  }) =>
    request<SessionDetail>("/session/start", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  capturePhoto: (sessionId: string, imageData?: string | null) =>
    request<PhotoItem>(`/session/${sessionId}/capture`, {
      method: "POST",
      body: imageData ? JSON.stringify({ image_data: imageData }) : undefined,
    }),

  retakeLastPhoto: (sessionId: string) =>
    request<SessionDetail>(`/session/${sessionId}/retake`, {
      method: "POST",
    }),

  processSession: (payload: {
    session_id: string;
    filter_name?: string;
    template_id?: string;
    frame_color?: string;
    sticker_id?: string;
    ar_preset_id?: string;
    custom_text?: string;
    selected_photo_ids?: string[];
    processed_image_data?: string | null;
    gif_data?: string | null;
  }) =>
    request<SessionDetail>("/image/process", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  uploadTemplateOverlay: (templateId: string, imageData: string) =>
    request<{
      success: boolean;
      template_id: string;
      overlay_url: string;
      message: string;
    }>(`/templates/${encodeURIComponent(templateId)}/overlay`, {
      method: "POST",
      body: JSON.stringify({ image_data: imageData }),
    }),

  deleteTemplateOverlay: (templateId: string) =>
    request<{
      success: boolean;
      template_id: string;
      removed: boolean;
      message: string;
    }>(`/templates/${encodeURIComponent(templateId)}/overlay`, {
      method: "DELETE",
    }),

  createQrisPayment: (amount: number = 35000, packageName?: string) =>
    request<{
      transaction_id: string;
      invoice_number?: string;
      amount: number;
      package_name: string;
      qr_string: string;
      nmid?: string | null;
      checkout_url?: string | null;
      status: "PENDING" | "PAID" | "FAILED";
      created_at: string;
      paid_at?: string | null;
      provider?: string;
    }>(isServerlessMode() ? "/payment/qris" : "/session/payment/qris", {
      method: "POST",
      body: JSON.stringify({ amount, package_name: packageName }),
    }),

  getQrisPaymentStatus: (transactionId: string) =>
    request<{
      transaction_id: string;
      invoice_number?: string;
      amount: number;
      package_name: string;
      qr_string: string;
      nmid?: string | null;
      checkout_url?: string | null;
      status: "PENDING" | "PAID" | "FAILED";
      created_at: string;
      paid_at?: string | null;
      provider?: string;
    }>(
      `${isServerlessMode() ? "/payment/qris" : "/session/payment/qris"}/${encodeURIComponent(transactionId)}`
    ),

  confirmQrisPayment: (transactionId: string) =>
    request<{
      transaction_id: string;
      invoice_number?: string;
      amount: number;
      status: "PENDING" | "PAID" | "FAILED";
      paid_at?: string | null;
    }>(
      `${isServerlessMode() ? "/payment/qris" : "/session/payment/qris"}/${encodeURIComponent(transactionId)}/confirm`,
      { method: "POST" }
    ),

  verifyVoucherCode: (code: string, validCodes?: string[]) =>
    request<{ valid: boolean; code: string; message: string }>(
      isServerlessMode() ? "/payment/voucher" : "/session/payment/voucher",
      {
        method: "POST",
        body: JSON.stringify({ code, valid_codes: validCodes }),
      }
    ),

  syncCloudShareLink: (sessionId: string, publicBaseUrl?: string) =>
    request<{
      success: boolean;
      session_id: string;
      cloud_share_url: string;
    }>(`/session/${encodeURIComponent(sessionId)}/cloud-sync`, {
      method: "POST",
      body: JSON.stringify({ public_base_url: publicBaseUrl }),
    }),

  printSession: (sessionId: string, copies: number = 1) =>
    request<{
      success: boolean;
      message: string;
      print_job?: PrintJobRecord;
      session: SessionDetail;
    }>("/print", {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId, copies }),
    }),

  reprintSession: (sessionId: string, copies: number = 1) =>
    request<{
      success: boolean;
      message: string;
      job_id: string;
      session_id: string;
    }>(`/session/${encodeURIComponent(sessionId)}/reprint`, {
      method: "POST",
      body: JSON.stringify({ copies }),
    }),

  completeSession: (sessionId: string) =>
    request<{ message: string; session: SessionDetail }>(
      `/session/${sessionId}/complete`,
      { method: "POST" }
    ),

  abortSession: (sessionId: string) =>
    request<{ message: string }>(`/session/${sessionId}/abort`, {
      method: "POST",
    }),

  resetSystem: () =>
    request<{ message: string }>("/session/reset", {
      method: "POST",
    }),

  resetSession: () =>
    request<{ message: string }>("/session/reset", {
      method: "POST",
    }),

  captureStandaloneTest: () =>
    request<{
      success: boolean;
      filename: string;
      file_path: string;
      timestamp: string;
    }>("/camera/capture", { method: "POST" }),

  configureCamera: (payload: {
    driver: "simulation" | "gphoto" | "wifi";
    model?: string;
    wifi_ip?: string;
    wifi_port?: number;
    wifi_protocol?: "sony_http" | "ptpip";
  }) => {
    if (isServerlessMode() && typeof window !== "undefined") {
      return configureAgentCamera(payload);
    }
    return request<CameraStatus>("/camera/config", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  login: (username: string, password: string) =>
    request<{
      success: boolean;
      token: string;
      user: {
        username: string;
        role: "admin" | "user";
        display_name: string;
      };
    }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  getAuthMe: () =>
    request<{
      success: boolean;
      user: {
        username: string;
        role: "admin" | "user";
        display_name: string;
      };
    }>("/auth/me"),

  logout: () =>
    request<{ success: boolean; message: string }>("/auth/logout", {
      method: "POST",
    }),

  // Filter Presets Studio
  getCustomFilters: () =>
    request<{ success: boolean; presets: CustomFilterPreset[] }>(
      "/filters/presets"
    ),

  saveCustomFilter: (preset: Partial<CustomFilterPreset>) =>
    request<{ success: boolean; preset: CustomFilterPreset; message: string }>(
      "/filters/presets",
      {
        method: "POST",
        body: JSON.stringify(preset),
      }
    ),

  deleteCustomFilter: (presetId: string) =>
    request<{ success: boolean; message: string }>(
      `/filters/presets/${encodeURIComponent(presetId)}`,
      { method: "DELETE" }
    ),

  previewFilter: async (payload: {
    filter_name?: string;
    brightness?: number;
    contrast?: number;
    saturation?: number;
    temperature?: number;
    tint?: number;
    smoothness?: number;
    custom_params?: Record<string, number>;
    sample_image_base64?: string;
    image_data?: string;
  }) => {
    if (isServerlessMode()) {
      return {
        success: true,
        preview_data_url:
          payload.image_data || payload.sample_image_base64 || "",
      };
    }
    return request<{ success: boolean; preview_data_url: string }>(
      "/filters/preview",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  // Finance Settlement & Reports
  getSettlementRules: () =>
    request<{ success: boolean; rules: SettlementRule[] }>("/finance/rules"),

  saveSettlementRule: (rule: Partial<SettlementRule>) =>
    request<{ success: boolean; rule: SettlementRule; message: string }>(
      "/finance/rules",
      {
        method: "POST",
        body: JSON.stringify(rule),
      }
    ),

  deleteSettlementRule: (ruleId: string) =>
    request<{ success: boolean; message: string }>(
      `/finance/rules/${encodeURIComponent(ruleId)}`,
      { method: "DELETE" }
    ),

  calculateSettlement: (payload: {
    start_date?: string;
    end_date?: string;
    target_margin_percent?: number;
  }) =>
    request<{ success: boolean; data: SettlementCalculationResult }>(
      "/finance/settlement-calculate",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  downloadSettlementExcel: async (payload: {
    start_date?: string;
    end_date?: string;
    target_margin_percent?: number;
  }) => {
    const token =
      typeof window !== "undefined"
        ? window.localStorage.getItem("dryu_auth_token")
        : null;
    const authHeaders: Record<string, string> = {};
    if (token) {
      authHeaders["Authorization"] = `Bearer ${token}`;
      authHeaders["X-Auth-Token"] = token;
    }
    const res = await fetch(`${getApiBaseUrl()}/finance/export/excel`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let errMsg = `Gagal mengunduh Excel (${res.status})`;
      try {
        const err = await res.json();
        if (err.detail) errMsg = err.detail;
      } catch {
        // ignore
      }
      throw new Error(errMsg);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan_Keuangan_Photobooth_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  downloadSettlementPdf: async (payload: {
    start_date?: string;
    end_date?: string;
    target_margin_percent?: number;
  }) => {
    const token =
      typeof window !== "undefined"
        ? window.localStorage.getItem("dryu_auth_token")
        : null;
    const authHeaders: Record<string, string> = {};
    if (token) {
      authHeaders["Authorization"] = `Bearer ${token}`;
      authHeaders["X-Auth-Token"] = token;
    }
    const res = await fetch(`${getApiBaseUrl()}/finance/export/pdf`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let errMsg = `Gagal mengunduh PDF (${res.status})`;
      try {
        const err = await res.json();
        if (err.detail) errMsg = err.detail;
      } catch {
        // ignore
      }
      throw new Error(errMsg);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan_Keuangan_Photobooth_${new Date().toISOString().slice(0, 10)}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },
};
