import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import {
  listCustomFiltersFromDb,
  saveCustomFilterToDb,
} from "@/modules/imaging/public";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const presets = await listCustomFiltersFromDb();
    return jsonOk({ success: true, presets });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin(req);
    const body = await req.json();
    const preset = await saveCustomFilterToDb(body);
    return jsonOk({
      success: true,
      preset,
      message: `Preset filter '${preset.name}' berhasil disimpan.`,
    });
  } catch (err) {
    return jsonError(err);
  }
}
