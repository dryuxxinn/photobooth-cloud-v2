import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import {
  calculateSettlement,
  generateSettlementExcelBuffer,
} from "@/modules/finance/public";

export async function POST(req: NextRequest) {
  try {
    await requireAdmin(req);
    const body = await req.json().catch(() => ({}));
    const report = await calculateSettlement({
      start_date: body.start_date,
      end_date: body.end_date,
      custom_rules: body.custom_rules,
    });
    const buffer = await generateSettlementExcelBuffer(report);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Laporan_Keuangan_Photobooth_${new Date().toISOString().slice(0, 10)}.xlsx"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
