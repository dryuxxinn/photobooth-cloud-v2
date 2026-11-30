import crypto from "crypto";
import { getSupabaseServerClient } from "@/shared/supabase/server";
import { SettlementRule } from "@/types/photobooth";

export async function listSettlementRulesFromDb(
  onlyActive = false
): Promise<SettlementRule[]> {
  const supabase = getSupabaseServerClient();
  let query = supabase
    .from("settlement_rules")
    .select("*")
    .order("created_at", { ascending: true });

  if (onlyActive) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Gagal memuat aturan settlement: ${error.message}`);
  }

  return (data || []).map((r: any) => ({
    id: r.id,
    name: r.name,
    basis: String(r.basis || "PER_PHOTO").toLowerCase(),
    rule_type:
      String(r.deduction_type || "FIXED").toUpperCase() === "PERCENT"
        ? "percentage"
        : "fixed",
    value: Number(r.value || 0),
    min_gross_threshold: Number(r.min_threshold || 0),
    description: r.description || "",
    is_active: Boolean(r.is_active),
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));
}

export async function upsertSettlementRuleInDb(
  rule: Partial<SettlementRule> & { deduction_type?: string; min_threshold?: number }
): Promise<SettlementRule> {
  const nowIso = new Date().toISOString();
  const id = rule.id || `rule_${crypto.randomBytes(4).toString("hex")}`;
  const rawType = String(
    rule.deduction_type || rule.rule_type || "FIXED"
  ).toUpperCase();
  const deductionType =
    rawType === "PERCENTAGE" || rawType === "PERCENT" || rawType === "%"
      ? "PERCENT"
      : "FIXED";

  const payload = {
    id,
    name: rule.name || "Aturan Potongan",
    basis: String(rule.basis || "PER_PHOTO").toUpperCase(),
    deduction_type: deductionType,
    value: Number(rule.value ?? 0),
    min_threshold: Number(
      rule.min_threshold ?? rule.min_gross_threshold ?? 0
    ),
    description: rule.description || "",
    is_active: rule.is_active !== false,
    updated_at: nowIso,
  };

  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("settlement_rules")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    throw new Error(`Gagal menyimpan aturan settlement: ${error.message}`);
  }

  return {
    id: data.id,
    name: data.name,
    basis: String(data.basis).toLowerCase(),
    rule_type: data.deduction_type === "PERCENT" ? "percentage" : "fixed",
    value: Number(data.value || 0),
    min_gross_threshold: Number(data.min_threshold || 0),
    description: data.description || "",
    is_active: Boolean(data.is_active),
    created_at: data.created_at,
    updated_at: data.updated_at,
  };
}

export async function deleteSettlementRuleFromDb(
  ruleId: string
): Promise<boolean> {
  const supabase = getSupabaseServerClient();
  const { error, count } = await supabase
    .from("settlement_rules")
    .delete({ count: "exact" })
    .eq("id", ruleId);
  if (error) {
    throw new Error(`Gagal menghapus aturan settlement: ${error.message}`);
  }
  return (count || 0) > 0;
}
