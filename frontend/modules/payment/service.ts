import { HttpError } from "@/shared/http/response";
import { getOperatorConfigFromDb } from "@/modules/session/public";
import {
  checkDokuOrderStatus,
  createDokuQrisInvoice,
  parseDokuNotification,
  verifyDokuWebhookSignature,
} from "./doku";
import {
  findTransactionByIdOrInvoice,
  PaymentTransactionRow,
  savePaymentTransaction,
  updatePaymentTransactionStatus,
} from "./repository";

export async function createQrisTransaction(
  amount = 35000,
  packageName = "Sweet Studio Photo Session"
): Promise<PaymentTransactionRow> {
  const created = await createDokuQrisInvoice(amount, packageName);
  const nowIso = new Date().toISOString();
  return savePaymentTransaction({
    transaction_id: created.transaction_id,
    invoice_number: created.invoice_number,
    amount: created.amount,
    package_name: created.package_name,
    qr_string: created.qr_string,
    nmid: created.nmid,
    checkout_url: created.checkout_url,
    doku_token_id: created.doku_token_id,
    provider: created.provider,
    status: "PENDING",
    created_at: nowIso,
    paid_at: null,
  });
}

export async function getQrisTransactionStatus(
  transactionId: string
): Promise<PaymentTransactionRow> {
  const tx = await findTransactionByIdOrInvoice(transactionId);
  if (!tx) {
    throw new HttpError(404, `Transaksi QRIS '${transactionId}' tidak ditemukan.`);
  }

  if (tx.status === "PENDING" && tx.provider === "DOKU" && tx.invoice_number) {
    const liveStatus = await checkDokuOrderStatus(tx.invoice_number);
    if (liveStatus !== "PENDING") {
      const updated = await updatePaymentTransactionStatus(
        tx.transaction_id,
        liveStatus
      );
      if (updated) return updated;
    }
  }

  return tx;
}

export async function confirmQrisTransaction(
  transactionId: string
): Promise<PaymentTransactionRow> {
  const tx = await findTransactionByIdOrInvoice(transactionId);
  if (!tx) {
    throw new HttpError(404, `Transaksi QRIS '${transactionId}' tidak ditemukan.`);
  }
  const updated = await updatePaymentTransactionStatus(tx.transaction_id, "PAID");
  return updated || { ...tx, status: "PAID", paid_at: new Date().toISOString() };
}

export async function verifyVoucher(
  code: string,
  validCodesOverride?: string[]
): Promise<{ valid: boolean; code: string; message: string }> {
  const normalized = (code || "").trim().toUpperCase();
  if (!normalized) {
    return { valid: false, code: "", message: "Kode voucher tidak boleh kosong." };
  }

  let validList = validCodesOverride;
  if (!validList || validList.length === 0) {
    try {
      const cfg = await getOperatorConfigFromDb();
      validList = cfg.voucherCodes;
    } catch {
      // fallback below
    }
  }
  const allowed = (
    validList && validList.length > 0
      ? validList
      : ["SWEET2026", "VIPFREE", "BESTIE"]
  ).map((c) => c.trim().toUpperCase());

  if (allowed.includes(normalized)) {
    return {
      valid: true,
      code: normalized,
      message: `Voucher '${normalized}' valid! Sesi photobooth siap dimulai.`,
    };
  }
  return {
    valid: false,
    code: normalized,
    message: `Kode voucher '${normalized}' tidak terdaftar atau sudah kedaluwarsa.`,
  };
}

export async function processDokuWebhook(
  headers: Record<string, string>,
  bodyText: string,
  queryParams: Record<string, string>,
  targetPath: string
): Promise<{ status: string; responseCode: string; responseMessage: string }> {
  const sigCheck = verifyDokuWebhookSignature(headers, bodyText, targetPath);
  const parsed = parseDokuNotification(bodyText, queryParams);

  if (parsed.status === "TEST_PING") {
    return {
      status: "OK",
      responseCode: "2005200",
      responseMessage: "Successful",
    };
  }

  if (!sigCheck.valid) {
    throw new HttpError(401, `DOKU webhook signature tidak valid: ${sigCheck.reason}`);
  }

  if (parsed.invoice_number) {
    const tx = await findTransactionByIdOrInvoice(parsed.invoice_number);
    if (tx && (parsed.status === "PAID" || parsed.status === "FAILED")) {
      await updatePaymentTransactionStatus(
        tx.transaction_id,
        parsed.status,
        parsed.raw_data
      );
    }
  }

  return {
    status: "OK",
    responseCode: "2005200",
    responseMessage: "Successful",
  };
}
