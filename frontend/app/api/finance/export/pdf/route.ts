import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import {
  calculateSettlement,
  generateSettlementPdfBuffer,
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
    const pdfBytes = await generateSettlementPdfBuffer(report);
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Laporan_Keuangan_Photobooth_${new Date().toISOString().slice(0, 10)}.pdf"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
