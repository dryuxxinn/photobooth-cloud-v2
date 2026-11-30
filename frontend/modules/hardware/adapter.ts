"use client";

import { CameraStatus, PrinterStatus } from "@/types/photobooth";
import { printImageDirect } from "@/lib/webPrint";
import {
  captureFromHardwareAgent,
  configureAgentCamera,
  getAgentCameraStatus,
  getAgentPrinterStatus,
  isLocalHardwareAgentOnline,
  printViaHardwareAgent,
} from "./localAgentClient";

/**
 * Unified Hardware Adapter (Hybrid-Ready):
 * - Automatically detects optional Local Hardware Agent (localhost:8001) for field DSLR USB / Sony Wi-Fi / CUPS
 * - Seamlessly falls back to 100% Browser Serverless mode (Webcam / HDMI Capture Card + Direct Silent Web Print)
 */

export async function getUnifiedCameraStatus(): Promise<CameraStatus> {
  const agentCam = await getAgentCameraStatus();
  if (agentCam) {
    return agentCam;
  }
  return {
    connected: true,
    model: "Browser Webcam / HDMI Capture Card",
    driver: "browser_webcam",
    battery_level: 100,
    message:
      "Mode Serverless Aktif (Webcam / Capture Card Browser). Jalankan Local Hardware Agent di port 8001 jika butuh DSLR USB/Wi-Fi.",
    hardware_reachable: false,
  };
}

export async function getUnifiedPrinterStatus(): Promise<PrinterStatus> {
  const agentPrinter = await getAgentPrinterStatus();
  if (agentPrinter) {
    return agentPrinter;
  }
  return {
    ready: true,
    printer_name: "Direct Silent Web Print (Browser)",
    driver: "web_print",
    paper_remaining: 100,
    message:
      "Mode Serverless Aktif (Direct Silent Web Print). Jalankan Local Hardware Agent di port 8001 untuk CUPS Spooler.",
  };
}

export async function captureAdaptivePhoto(
  preferredSource: "webcam" | "server",
  captureWebcamFn: () => string | null
): Promise<string> {
  if (preferredSource === "server") {
    const online = await isLocalHardwareAgentOnline();
    if (online) {
      return captureFromHardwareAgent();
    }
  }

  const webcamFrame = captureWebcamFn();
  if (webcamFrame) {
    return webcamFrame;
  }

  // Fallback to local agent if webcam not active
  const online = await isLocalHardwareAgentOnline();
  if (online) {
    return captureFromHardwareAgent();
  }

  throw new Error(
    "Kamera belum siap. Pastikan izin Webcam/Capture Card aktif atau jalankan Local Hardware Agent."
  );
}

export async function printAdaptiveImage(
  imageUrl: string,
  copies = 1,
  title = "Sweet Studio Photobooth"
): Promise<{ driver: string; success: boolean }> {
  const online = await isLocalHardwareAgentOnline();
  if (online) {
    try {
      const res = await printViaHardwareAgent(imageUrl, copies);
      if (res.success) {
        return { driver: "local_agent_cups", success: true };
      }
    } catch {
      // fall back to direct web print
    }
  }

  await printImageDirect(imageUrl, { copies, title });
  return { driver: "web_print", success: true };
}

export { configureAgentCamera, isLocalHardwareAgentOnline };
