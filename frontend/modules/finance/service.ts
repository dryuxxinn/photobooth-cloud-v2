import {
  getOperatorConfigFromDb,
  listRecentSessions,
} from "@/modules/session/public";
import {
  deleteSettlementRuleFromDb,
  listSettlementRulesFromDb,
  upsertSettlementRuleInDb,
} from "./repository";
import {
  SettlementCalculationResult,
  SettlementRule,
} from "@/types/photobooth";

export function formatIdr(num: number): string {
  const rounded = Math.round(num);
  return `Rp ${rounded.toLocaleString("id-ID")}`;
}

export async function calculateSettlement(params: {
  start_date?: string;
  end_date?: string;
  custom_rules?: SettlementRule[];
}): Promise<SettlementCalculationResult> {
  const [allSessions, opConfig, dbRules] = await Promise.all([
    listRecentSessions(500),
    getOperatorConfigFromDb().catch(() => ({ sessionPriceIdr: 35000 })),
    params.custom_rules
      ? Promise.resolve(params.custom_rules)
      : listSettlementRulesFromDb(true),
  ]);

  const sessionPrice = Number(opConfig.sessionPriceIdr || 35000);

  const filteredSessions = allSessions
    .filter((s) => {
      const day = (s.started_at || "").slice(0, 10);
      if (params.start_date && day && day < params.start_date) return false;
      if (params.end_date && day && day > params.end_date) return false;
      return true;
    })
    .sort((a, b) => (a.started_at || "").localeCompare(b.started_at || ""));

  const completedSessions = filteredSessions.filter(
    (s) => s.status === "COMPLETED"
  );

  let grossRevenue = 0;
  for (const s of completedSessions) {
    const paid = Number(s.payment_amount || 0);
    if (paid > 0) {
      grossRevenue += paid;
    } else if (s.payment_method === "VOUCHER") {
      grossRevenue += 0;
    } else {
      grossRevenue += sessionPrice;
    }
  }

  const totalPrints = completedSessions.length;

  const activeRules: SettlementRule[] =
    dbRules.length > 0
      ? dbRules.filter((r) => r.is_active !== false)
      : [
          {
            id: "rule_paper",
            name: "Biaya Kertas & Tinta (HPP)",
            basis: "per_photo",
            rule_type: "fixed",
            value: 4500,
            min_gross_threshold: 0,
            is_active: true,
          },
          {
            id: "rule_qris_mdr",
            name: "Biaya Transaksi QRIS (MDR Gateway)",
            basis: "per_photo",
            rule_type: "percentage",
            value: 0.7,
            min_gross_threshold: 0,
            is_active: true,
          },
          {
            id: "rule_revenue_share",
            name: "Bagi Hasil Lokasi / Venue Share",
            basis: "per_settlement",
            rule_type: "percentage",
            value: 20,
            min_gross_threshold: 0,
            is_active: true,
          },
        ];

  let totalDeductions = 0;
  const appliedDeductions = activeRules.map((rule) => {
    const basisUpper = String(rule.basis || "PER_PHOTO").toUpperCase();
    const isPercent =
      String(rule.rule_type || "fixed").toLowerCase() === "percentage" ||
      String(rule.rule_type || "").toUpperCase() === "PERCENT";
    const val = Number(rule.value || 0);
    const threshold = Number(rule.min_gross_threshold || 0);

    let calc = 0;
    if (basisUpper === "PER_PHOTO") {
      calc = isPercent ? (val / 100) * grossRevenue : val * totalPrints;
    } else if (basisUpper === "PER_SETTLEMENT") {
      if (grossRevenue >= threshold) {
        calc = isPercent ? (val / 100) * grossRevenue : val;
      }
    }

    const rounded = Math.round(calc);
    totalDeductions += rounded;

    return {
      name: rule.name,
      basis: rule.basis,
      rule_type: isPercent ? "percentage" : "fixed",
      value: val,
      min_gross_threshold: threshold,
      calculated_amount: rounded,
    };
  });

  const netProfit = Math.max(0, grossRevenue - totalDeductions);
  const netMarginPercent =
    grossRevenue > 0 ? Number(((netProfit / grossRevenue) * 100).toFixed(2)) : 0;

  const sessionsDetail = filteredSessions.map((s) => {
    const isDone = s.status === "COMPLETED";
    const paid = Number(s.payment_amount || 0);
    let nominal = 0;
    if (paid > 0) nominal = paid;
    else if (s.payment_method === "VOUCHER") nominal = 0;
    else nominal = isDone ? sessionPrice : 0;

    return {
      session_id: s.session_id,
      customer_name: s.customer_name || undefined,
      template_id: s.template_id || undefined,
      status: s.status,
      photos_taken: s.photos_taken,
      started_at: s.started_at,
      completed_at: s.completed_at || undefined,
      nominal_idr: nominal,
    };
  });

  return {
    period: {
      start_date: params.start_date,
      end_date: params.end_date,
    },
    summary: {
      gross_revenue: grossRevenue,
      total_deductions: totalDeductions,
      net_profit: netProfit,
      net_margin_percent: netMarginPercent,
      completed_sessions: completedSessions.length,
      total_photos_printed: totalPrints,
      currency: "IDR",
    },
    applied_deductions: appliedDeductions,
    sessions_detail: sessionsDetail,
  };
}

export {
  listSettlementRulesFromDb,
  upsertSettlementRuleInDb,
  deleteSettlementRuleFromDb,
};
