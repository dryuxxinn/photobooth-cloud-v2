import { NextRequest } from "next/server";
import { jsonOk } from "@/shared/http/response";
import { AR_STICKER_ASSETS_CATALOG } from "@/modules/ar/public";

export async function GET(req: NextRequest) {
  const category = req.nextUrl.searchParams.get("category");
  const filtered = category
    ? AR_STICKER_ASSETS_CATALOG.filter((a) => a.category === category)
    : AR_STICKER_ASSETS_CATALOG;
  return jsonOk(filtered);
}
