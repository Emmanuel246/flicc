const API_BASE = process.env.API_URL || "http://localhost:4000/api";
const ADMIN_TOKEN = process.env.DEMO_ADMIN_TOKEN || "demo_admin_secret_token_12345";

async function main() {
  console.log("Seeding demo environment...");
  try {
    const res = await fetch(`${API_BASE}/demo/reset`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-demo-admin": ADMIN_TOKEN
      }
    });
    const data = await res.json();
    console.log("Demo reset output:", data);
  } catch (err) {
    console.error("Failed to seed demo:", err.message);
  }
}

main();
