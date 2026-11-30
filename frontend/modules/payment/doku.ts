import crypto from "crypto";
import { env } from "@/shared/config/env";

export interface DokuQrisCreateResult {
  transaction_id: string;
  invoice_number: string;
  amount: number;
  package_name: string;
  qr_string: string;
  nmid: string | null;
  checkout_url: string | null;
  doku_token_id: string | null;
  provider: string;
}

export interface ParsedDokuNotification {
  invoice_number: string | null;
  transaction_id: string | null;
  status: "PAID" | "FAILED" | "PENDING" | "TEST_PING";
  amount: number | null;
  raw_data: Record<string, unknown>;
}

function getBaseUrl(): string {
  return env.dokuIsProduction
    ? "https://api.doku.com"
    : "https://api-sandbox.doku.com";
}

function getCheckoutBaseUrl(): string {
  return env.dokuIsProduction
    ? "https://checkout.doku.com"
    : "https://checkout-sandbox.doku.com";
}

export function isDokuConfigured(): boolean {
  return Boolean(env.dokuClientId && env.dokuSecretKey);
}

function generateDigest(bodyText: string): string {
  return crypto.createHash("sha256").update(bodyText, "utf8").digest("base64");
}

function generateSignature(
  requestId: string,
  timestamp: string,
  targetPath: string,
  digest?: string
): string {
  let component =
    `Client-Id:${env.dokuClientId}\n` +
    `Request-Id:${requestId}\n` +
    `Request-Timestamp:${timestamp}\n` +
    `Request-Target:${targetPath}`;

  if (digest !== undefined) {
    component += `\nDigest:${digest}`;
  }

  const mac = crypto
    .createHmac("sha256", env.dokuSecretKey)
    .update(component, "utf8")
    .digest("base64");
  return `HMACSHA256=${mac}`;
}

export function verifyDokuWebhookSignature(
  headers: Record<string, string>,
  bodyText: string,
  targetPath = "/api/payment/doku/notify"
): { valid: boolean; reason: string } {
  if (!isDokuConfigured()) {
    return { valid: false, reason: "DOKU credentials not configured on server." };
  }

  const norm: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    norm[k.toLowerCase()] = v;
  }

  const signature = norm["signature"];
  if (!signature) {
    return {
      valid: true,
      reason: "No Jokul Signature header present (Dashboard ping / QRIS V2 / SNAP mode).",
    };
  }

  const requestId = norm["request-id"] || "";
  const timestamp = norm["request-timestamp"] || "";
  const digest = generateDigest(bodyText);

  const candidates = Array.from(
    new Set([
      targetPath,
      targetPath.replace(/\/$/, ""),
      "/api/payment/doku/notify",
      "/payment/doku/notify",
      "/session/payment/doku/notify",
      "/api/v1/payment/doku/notify",
    ])
  );

  for (const candidate of candidates) {
    const expected = generateSignature(requestId, timestamp, candidate, digest);
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (
      sigBuf.length === expBuf.length &&
      crypto.timingSafeEqual(sigBuf, expBuf)
    ) {
      return { valid: true, reason: `Valid signature (matched ${candidate})` };
    }
  }

  return { valid: false, reason: "Signature mismatch" };
}

export function parseDokuNotification(
  bodyText: string,
  queryParams: Record<string, string>
): ParsedDokuNotification {
  const rawData: Record<string, unknown> = { ...queryParams };
  const trimmed = (bodyText || "").trim();

  if (trimmed) {
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          Object.assign(rawData, parsed);
        }
      } catch {
        // ignore parse error
      }
    } else if (trimmed.includes("=")) {
      const sp = new URLSearchParams(trimmed);
      sp.forEach((value, key) => {
        rawData[key] = value;
      });
    }
  }

  if (Object.keys(rawData).length === 0) {
    return {
      invoice_number: null,
      transaction_id: null,
      status: "TEST_PING",
      amount: null,
      raw_data: {},
    };
  }

  const orderObj =
    rawData.order && typeof rawData.order === "object"
      ? (rawData.order as Record<string, unknown>)
      : {};
  const trxObj =
    rawData.transaction && typeof rawData.transaction === "object"
      ? (rawData.transaction as Record<string, unknown>)
      : {};
  const addInfo =
    rawData.additionalInfo && typeof rawData.additionalInfo === "object"
      ? (rawData.additionalInfo as Record<string, unknown>)
      : {};

  const invoiceNumber =
    (orderObj.invoice_number as string) ||
    (trxObj.invoice_number as string) ||
    (rawData.invoice_number as string) ||
    (rawData.INVOICE as string) ||
    (rawData.TRANSACTIONID as string) ||
    (rawData.originalPartnerReferenceNo as string) ||
    (rawData.partnerReferenceNo as string) ||
    (addInfo.invoice_number as string) ||
    (rawData.transactionId as string) ||
    (rawData.REFERENCEID as string) ||
    null;

  const dokuTrxId =
    (rawData.transactionId as string) ||
    (rawData.TRANSACTIONID as string) ||
    (rawData.originalReferenceNo as string) ||
    (trxObj.id as string) ||
    invoiceNumber ||
    "DK0000001";

  const jokulStatus = String(trxObj.status || rawData.status || "").toUpperCase();
  const qrisV2Status = String(rawData.TXNSTATUS || "").toUpperCase();
  const activityCode = String(rawData.activityCode || "");
  const messageStr = String(rawData.message || "").toUpperCase();
  const snapStatus = String(rawData.latestTransactionStatus || "");
  const snapDesc = String(rawData.transactionStatusDesc || "").toUpperCase();

  let status: ParsedDokuNotification["status"] = "PENDING";
  if (
    ["SUCCESS", "PAID", "SETTLED"].includes(jokulStatus) ||
    ["S", "SUCCESS", "PAID"].includes(qrisV2Status) ||
    activityCode === "200" ||
    messageStr.includes("SUCCESS") ||
    snapStatus === "00" ||
    snapDesc === "SUCCESS"
  ) {
    status = "PAID";
  } else if (
    ["FAILED", "EXPIRED", "CANCELLED", "VOID"].includes(jokulStatus) ||
    ["F", "FAILED", "EXPIRED"].includes(qrisV2Status) ||
    messageStr.includes("FAILED") ||
    ["05", "06"].includes(snapStatus)
  ) {
    status = "FAILED";
  } else if (!invoiceNumber) {
    status = "TEST_PING";
  }

  const rawAmount = orderObj.amount ?? rawData.amount ?? rawData.AMOUNT ?? null;
  const amount =
    rawAmount !== null && !Number.isNaN(Number(rawAmount))
      ? Number(rawAmount)
      : null;

  return {
    invoice_number: invoiceNumber,
    transaction_id: dokuTrxId,
    status,
    amount,
    raw_data: rawData,
  };
}

export async function createDokuQrisInvoice(
  amount: number,
  packageName = "Sweet Studio Photo Session"
): Promise<DokuQrisCreateResult> {
  const txId = `QRIS_${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const invoiceNumber = `INV-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

  if (!isDokuConfigured()) {
    // Graceful local/staging fallback QR payload when DOKU keys are not yet populated
    const fallbackQr = `00020101021226660014ID.CO.QRIS.WWW0215ID10200300400500303UMI52045812530336054${String(amount).length.toString().padStart(2, "0")}${amount}5802ID59${String(env.dokuMerchantName.length).padStart(2, "0")}${env.dokuMerchantName}6007JAKARTA62180114${invoiceNumber.slice(-14)}6304ABCD`;
    return {
      transaction_id: txId,
      invoice_number: invoiceNumber,
      amount,
      package_name: packageName,
      qr_string: fallbackQr,
      nmid: "ID1020030040050",
      checkout_url: null,
      doku_token_id: null,
      provider: "DOKU_DEMO",
    };
  }

  const targetPath = "/checkout/v1/payment";
  const requestId = crypto.randomUUID();
  const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const bodyObj = {
    order: {
      amount,
      invoice_number: invoiceNumber,
      currency: "IDR",
      line_items: [
        {
          name: packageName,
          price: amount,
          quantity: 1,
        },
      ],
    },
    payment: {
      payment_due_date: env.dokuQrisExpiryMinutes || 5,
      payment_method_types: ["QRIS"],
    },
    customer: {
      name: "Photobooth Guest",
      email: "guest@sweetstudio.local",
    },
  };
  const bodyText = JSON.stringify(bodyObj);
  const digest = generateDigest(bodyText);
  const signature = generateSignature(requestId, timestamp, targetPath, digest);

  const res = await fetch(`${getBaseUrl()}${targetPath}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Client-Id": env.dokuClientId,
      "Request-Id": requestId,
      "Request-Timestamp": timestamp,
      Signature: signature,
    },
    body: bodyText,
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`DOKU Checkout API error (${res.status}): ${errBody}`);
  }

  const data = (await res.json()) as Record<string, any>;
  const checkoutUrl: string | null = data?.response?.payment?.url || null;
  const tokenId: string | null = data?.response?.payment?.token_id || null;

  let qrString = checkoutUrl || "";
  let nmid: string | null = null;

  // Attempt direct EMVCo QRIS extraction using token_id
  if (tokenId) {
    try {
      const qrRes = await fetch(
        `${getCheckoutBaseUrl()}/checkout/v1/payment/${tokenId}/generate-qris`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );
      if (qrRes.ok) {
        const qrJson = (await qrRes.json()) as Record<string, any>;
        if (qrJson?.qr_content || qrJson?.qr_string) {
          qrString = qrJson.qr_content || qrJson.qr_string;
        }
        if (qrJson?.nmid) {
          nmid = String(qrJson.nmid);
        }
      }
    } catch {
      // fallback to checkoutUrl if direct QRIS extraction unavailable
    }
  }

  return {
    transaction_id: txId,
    invoice_number: invoiceNumber,
    amount,
    package_name: packageName,
    qr_string: qrString,
    nmid,
    checkout_url: checkoutUrl,
    doku_token_id: tokenId,
    provider: "DOKU",
  };
}

export async function checkDokuOrderStatus(
  invoiceNumber: string
): Promise<"PENDING" | "PAID" | "FAILED"> {
  if (!isDokuConfigured() || !invoiceNumber) return "PENDING";
  const targetPath = `/orders/v1/status/${invoiceNumber}`;
  const requestId = crypto.randomUUID();
  const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const signature = generateSignature(requestId, timestamp, targetPath);

  try {
    const res = await fetch(`${getBaseUrl()}${targetPath}`, {
      method: "GET",
      headers: {
        "Client-Id": env.dokuClientId,
        "Request-Id": requestId,
        "Request-Timestamp": timestamp,
        Signature: signature,
      },
    });
    if (!res.ok) return "PENDING";
    const data = (await res.json()) as Record<string, any>;
    const status = String(data?.transaction?.status || "").toUpperCase();
    if (["SUCCESS", "PAID", "SETTLED"].includes(status)) return "PAID";
    if (["FAILED", "EXPIRED", "CANCELLED"].includes(status)) return "FAILED";
    return "PENDING";
  } catch {
    return "PENDING";
  }
}
