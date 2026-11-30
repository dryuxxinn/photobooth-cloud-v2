import { jsonOk } from "@/shared/http/response";

export async function POST() {
  return jsonOk({ success: true, message: "Berhasil keluar dari sistem." });
}
