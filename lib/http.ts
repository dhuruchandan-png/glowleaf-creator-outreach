import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(public status: number, public body: Record<string, unknown>) {
    super(String(body.error ?? "error"));
  }
}
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "*" };
export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS });
export const text = (body: string, status = 200) => new NextResponse(body, { status, headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" } });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function withErrors<A extends any[]>(fn: (...a: A) => Promise<Response>) {
  return async (...a: A): Promise<Response> => {
    try {
      return await fn(...a);
    } catch (e) {
      if (e instanceof HttpError) return json(e.body, e.status);
      if (e instanceof ZodError) return json({ ok: false, error: "Invalid request", issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
      const ref = Math.random().toString(36).slice(2, 10);
      console.error(`[${ref}] unhandled`, e);
      return json({ ok: false, error: "Something went wrong", ref }, 500);
    }
  };
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
