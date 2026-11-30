import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { processDokuWebhook } from "@/modules/payment/public";

async function handleWebhook(req: NextRequest) {
  try {
    const bodyText = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
    const headers: Record<string, string> = {};
    req.headers.forEach((v, k) => {
      headers[k] = v;
    });
    const queryParams: Record<string, string> = {};
    req.nextUrl.searchParams.forEach((v, k) => {
      queryParams[k] = v;
    });

    const res = await processDokuWebhook(
      headers,
      bodyText,
      queryParams,
      req.nextUrl.pathname
    );
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}

export const GET = handleWebhook;
export const POST = handleWebhook;
export const PUT = handleWebhook;
