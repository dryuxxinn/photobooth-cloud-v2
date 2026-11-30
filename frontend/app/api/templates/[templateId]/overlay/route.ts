import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import {
  deleteTemplateOverlay,
  uploadTemplateOverlay,
} from "@/modules/templates/public";

export async function POST(
  req: NextRequest,
  context: { params: { templateId: string } }
) {
  try {
    const body = await req.json();
    const res = await uploadTemplateOverlay(
      context.params.templateId,
      String(body.image_data || "")
    );
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: { templateId: string } }
) {
  try {
    const res = await deleteTemplateOverlay(context.params.templateId);
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}
