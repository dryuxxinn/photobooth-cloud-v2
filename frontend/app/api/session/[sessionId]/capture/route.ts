import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { captureSessionPhoto } from "@/modules/session/public";

export async function POST(
  req: NextRequest,
  context: { params: { sessionId: string } }
) {
  try {
    const body = await req.json().catch(() => ({}));
    const photo = await captureSessionPhoto(
      context.params.sessionId,
      body.image_data || null
    );
    return jsonOk(photo, 201);
  } catch (err) {
    return jsonError(err);
  }
}
