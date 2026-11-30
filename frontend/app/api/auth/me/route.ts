import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireUser } from "@/modules/auth/public";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    return jsonOk({ success: true, user });
  } catch (err) {
    return jsonError(err);
  }
}
