import { NextResponse } from "next/server";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function jsonError(err: unknown, fallbackStatus = 500) {
  if (err instanceof HttpError) {
    return NextResponse.json({ detail: err.message }, { status: err.status });
  }
  const message =
    err instanceof Error ? err.message : "Terjadi kesalahan internal server.";
  return NextResponse.json({ detail: message }, { status: fallbackStatus });
}
