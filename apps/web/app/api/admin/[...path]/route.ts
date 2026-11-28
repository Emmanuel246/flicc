/**
 * Server-side demo proxy (A7, Part D "Requirements").
 *
 * Holds DEMO_ADMIN_TOKEN (server-only env var, never NEXT_PUBLIC) and forwards
 * a fixed allow-list of admin/demo calls to the API. The body is validated
 * against the shared schema here as well as in the API.
 */
import { NextResponse, type NextRequest } from "next/server";
import { FaucetRequestSchema, SimAttackRequestSchema } from "@/lib/shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROUTES: Record<string, { parse: (body: unknown) => unknown }> = {
  "sim/attack": SimAttackRequestSchema,
  "demo/reset": { parse: () => ({}) },
  faucet: FaucetRequestSchema,
};

function apiBase(): string {
  return (process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
}

function fail(status: number, code: string, message: string, details?: unknown) {
  return NextResponse.json({ error: { code, message, details } }, { status });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const key = path.join("/");
  const route = ROUTES[key];
  if (!route) return fail(404, "NOT_FOUND", `No proxy route for ${key}`);

  const token = process.env.DEMO_ADMIN_TOKEN;
  if (!token) {
    return fail(503, "PROXY_NOT_CONFIGURED", "DEMO_ADMIN_TOKEN is not set on the web server.");
  }

  let body: unknown = {};
  try {
    const text = await req.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return fail(400, "VALIDATION_ERROR", "Body must be JSON.");
  }

  let validated: unknown;
  try {
    validated = route.parse(body);
  } catch (err) {
    const issues = (err as { issues?: unknown }).issues;
    return fail(400, "VALIDATION_ERROR", "Request body failed validation.", issues);
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${apiBase()}/${key}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-demo-admin": token },
      body: JSON.stringify(validated),
      cache: "no-store",
    });
  } catch {
    return fail(502, "UPSTREAM_UNREACHABLE", "The web server could not reach the Flicc API.");
  }

  const text = await upstream.text();
  return new NextResponse(text || "{}", {
    status: upstream.status,
    headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" },
  });
}
