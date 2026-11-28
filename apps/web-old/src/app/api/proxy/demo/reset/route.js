import { NextResponse } from "next/server";

const API_BASE = process.env.API_URL || "http://localhost:4000/api";
const ADMIN_TOKEN = process.env.DEMO_ADMIN_TOKEN || "demo_admin_secret_token_12345";

export async function POST() {
  try {
    const res = await fetch(`${API_BASE}/demo/reset`, {
      method: "POST",
      headers: {
        "x-demo-admin": ADMIN_TOKEN
      }
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json({ error: { message: err.message } }, { status: 500 });
  }
}
