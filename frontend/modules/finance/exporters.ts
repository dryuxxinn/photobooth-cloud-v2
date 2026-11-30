import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { env } from "@/shared/config/env";
import { SettlementCalculationResult } from "@/types/photobooth";
import { formatIdr } from "./service";

/**
 * Generates an .xlsx financial settlement report using ExcelJS (Vercel Serverless compatible).
 */
export async function generateSettlementExcelBuffer(
  report: SettlementCalculationResult
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = env.brandName;
  wb.created = new Date();

  const summarySheet = wb.addWorksheet("Ringkasan Keuangan");
  summarySheet.columns = [
    { header: "Keterangan", key: "label", width: 38 },
    { header: "Nilai", key: "value", width: 26 },
  ];

  summarySheet.addRow({ label: "Brand / Booth", value: env.brandName });
  summarySheet.addRow({
    label: "Periode",
    value: `${report.period?.start_date || "Semua"} s/d ${report.period?.end_date || "Sekarang"}`,
  });
  summarySheet.addRow({
    label: "Sesi Selesai",
    value: report.summary.completed_sessions,
  });
  summarySheet.addRow({
    label: "Total Cetak",
    value: report.summary.total_photos_printed,
  });
  summarySheet.addRow({
    label: "Omset Kotor (Gross Revenue)",
    value: formatIdr(report.summary.gross_revenue),
  });
  summarySheet.addRow({
    label: "Total Potongan / Biaya",
    value: formatIdr(report.summary.total_deductions),
  });
  summarySheet.addRow({
    label: "Laba Bersih (Net Profit)",
    value: formatIdr(report.summary.net_profit),
  });
  summarySheet.addRow({
    label: "Net Margin (%)",
    value: `${report.summary.net_margin_percent}%`,
  });

  summarySheet.addRow({});
  summarySheet.addRow({ label: "RINCIAN POTONGAN", value: "NOMINAL" });
  for (const d of report.applied_deductions) {
    summarySheet.addRow({
      label: `${d.name} (${d.basis}, ${d.rule_type === "percentage" ? `${d.value}%` : formatIdr(d.value)})`,
      value: formatIdr(d.calculated_amount),
    });
  }

  const detailSheet = wb.addWorksheet("Detail Sesi");
  detailSheet.columns = [
    { header: "Session ID", key: "session_id", width: 20 },
    { header: "Customer", key: "customer_name", width: 22 },
    { header: "Template", key: "template_id", width: 22 },
    { header: "Status", key: "status", width: 14 },
    { header: "Foto", key: "photos_taken", width: 10 },
    { header: "Mulai", key: "started_at", width: 24 },
    { header: "Nominal (IDR)", key: "nominal_idr", width: 18 },
  ];

  for (const s of report.sessions_detail || []) {
    detailSheet.addRow({
      session_id: s.session_id,
      customer_name: s.customer_name || "-",
      template_id: s.template_id || "-",
      status: s.status,
      photos_taken: s.photos_taken,
      started_at: s.started_at,
      nominal_idr: s.nominal_idr,
    });
  }

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Generates a clean A4 PDF settlement report using pdf-lib (Vercel Serverless compatible).
 */
export async function generateSettlementPdfBuffer(
  report: SettlementCalculationResult
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  let page = pdfDoc.addPage([595.28, 841.89]); // A4
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let y = 790;
  const left = 48;

  const drawLine = (text: string, bold = false, size = 11, color = rgb(0.15, 0.15, 0.2)) => {
    if (y < 60) {
      page = pdfDoc.addPage([595.28, 841.89]);
      y = 790;
    }
    page.drawText(text, {
      x: left,
      y,
      size,
      font: bold ? fontBold : fontRegular,
      color,
    });
    y -= size + 7;
  };

  drawLine(`${env.brandName} — Laporan Keuangan & Settlement`, true, 16, rgb(0.65, 0.18, 0.35));
  drawLine(
    `Periode: ${report.period?.start_date || "Semua"} s/d ${report.period?.end_date || "Sekarang"}`,
    false,
    10,
    rgb(0.4, 0.4, 0.45)
  );
  y -= 10;

  drawLine("RINGKASAN", true, 12);
  drawLine(`Total Sesi Selesai : ${report.summary.completed_sessions}`);
  drawLine(`Total Cetak        : ${report.summary.total_photos_printed} lembar`);
  drawLine(`Omset Kotor        : ${formatIdr(report.summary.gross_revenue)}`, true);
  drawLine(`Total Potongan     : ${formatIdr(report.summary.total_deductions)}`);
  drawLine(
    `Laba Bersih        : ${formatIdr(report.summary.net_profit)} (${report.summary.net_margin_percent}%)`,
    true,
    12,
    rgb(0.1, 0.48, 0.28)
  );
  y -= 10;

  drawLine("RINCIAN POTONGAN & BAGI HASIL", true, 12);
  for (const d of report.applied_deductions) {
    drawLine(`- ${d.name}: ${formatIdr(d.calculated_amount)}`, false, 10);
  }
  y -= 10;

  drawLine("DAFTAR SESI TERAKHIR (MAX 40)", true, 12);
  for (const s of (report.sessions_detail || []).slice(0, 40)) {
    drawLine(
      `${s.started_at.slice(0, 16).replace("T", " ")} | ${s.session_id} | ${s.status} | ${formatIdr(s.nominal_idr)}`,
      false,
      9
    );
  }

  return pdfDoc.save();
}
