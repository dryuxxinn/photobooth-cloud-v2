"use client";

import { CameraStatus, PrinterStatus } from "@/types/photobooth";

const AGENT_STORAGE_KEY = "dryu_hardware_agent_url";

export function getHardwareAgentUrl(): string {
  if (typeof window !== "undefined") {
    const saved = window.localStorage.getItem(AGENT_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim().replace(/\/$/, "");
  }
  return (
    process.env.NEXT_PUBLIC_HARDWARE_AGENT_URL || "http://localhost:8001"
  ).replace(/\/$/, "");
}

export function setHardwareAgentUrl(url: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AGENT_STORAGE_KEY, url.trim().replace(/\/$/, ""));
}

async function agentFetch<T>(
  path: string,
  options?: RequestInit,
  timeoutMs = 2500
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getHardwareAgentUrl()}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(options?.headers || {}),
      },
    });
    if (!res.ok) {
      let msg = `Hardware Agent HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body.detail) msg = body.detail;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function isLocalHardwareAgentOnline(): Promise<boolean> {
  try {
    await agentFetch<{ status: string }>("/health", undefined, 1200);
    return true;
  } catch {
    return false;
  }
}

export async function getAgentCameraStatus(): Promise<CameraStatus | null> {
  try {
    return await agentFetch<CameraStatus>("/camera/status", undefined, 1800);
  } catch {
    return null;
  }
}

export async function configureAgentCamera(payload: {
  driver: "simulation" | "gphoto" | "wifi";
  model?: string;
  wifi_ip?: string;
  wifi_port?: number;
  wifi_protocol?: "sony_http" | "ptpip";
}): Promise<CameraStatus> {
  return agentFetch<CameraStatus>(
    "/camera/config",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    5000
  );
}

/**
 * Triggers physical DSLR/Wi-Fi shutter via Local Hardware Agent and returns JPEG Data URL.
 */
export async function captureFromHardwareAgent(): Promise<string> {
  const res = await agentFetch<{
    success: boolean;
    image_data: string;
    filename: string;
  }>("/camera/capture-data", { method: "POST" }, 12000);
  if (!res.success || !res.image_data) {
    throw new Error("Hardware Agent gagal menangkap foto dari kamera.");
  }
  return res.image_data;
}

export async function getAgentPrinterStatus(): Promise<PrinterStatus | null> {
  try {
    return await agentFetch<PrinterStatus>("/printer/status", undefined, 1800);
  } catch {
    return null;
  }
}

export async function printViaHardwareAgent(
  imageUrl: string,
  copies = 1
): Promise<{ success: boolean; message: string }> {
  return agentFetch<{ success: boolean; message: string }>(
    "/printer/print-url",
    {
      method: "POST",
      body: JSON.stringify({ image_url: imageUrl, copies }),
    },
    10000
  );
}
