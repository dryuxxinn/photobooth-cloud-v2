import { getSupabaseServerClient } from "@/shared/supabase/server";

export interface PaymentTransactionRow {
  transaction_id: string;
  invoice_number: string;
  amount: number;
  package_name: string;
  qr_string: string;
  nmid: string | null;
  checkout_url: string | null;
  doku_token_id: string | null;
  provider: string;
  status: "PENDING" | "PAID" | "FAILED";
  raw_webhook?: Record<string, unknown> | null;
  created_at: string;
  paid_at: string | null;
}

export async function savePaymentTransaction(
  tx: PaymentTransactionRow
): Promise<PaymentTransactionRow> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("payment_transactions")
    .upsert(tx, { onConflict: "transaction_id" })
    .select("*")
    .single();
  if (error) {
    throw new Error(`Gagal menyimpan transaksi pembayaran: ${error.message}`);
  }
  return data as PaymentTransactionRow;
}

export async function findTransactionByIdOrInvoice(
  idOrInvoice: string
): Promise<PaymentTransactionRow | null> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("payment_transactions")
    .select("*")
    .or(
      `transaction_id.eq.${idOrInvoice},invoice_number.eq.${idOrInvoice}`
    )
    .maybeSingle();
  return (data as PaymentTransactionRow) || null;
}

export async function updatePaymentTransactionStatus(
  transactionId: string,
  status: "PENDING" | "PAID" | "FAILED",
  rawWebhook?: Record<string, unknown>
): Promise<PaymentTransactionRow | null> {
  const supabase = getSupabaseServerClient();
  const patch: Record<string, unknown> = { status };
  if (status === "PAID") {
    patch.paid_at = new Date().toISOString();
  }
  if (rawWebhook) {
    patch.raw_webhook = rawWebhook;
  }

  const { data, error } = await supabase
    .from("payment_transactions")
    .update(patch)
    .eq("transaction_id", transactionId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memperbarui status pembayaran: ${error.message}`);
  }
  return (data as PaymentTransactionRow) || null;
}
