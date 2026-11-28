const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });
const { z } = require("zod");

const ConfigSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().default("mongodb://localhost:27017/flicc_dev"),
  MONGODB_DB_NAME: z.string().min(1).default("flicc"),
  RPC_URL: z.string().default("https://api.devnet.solana.com"),
  RPC_URL_FALLBACK: z.string().default("https://api.devnet.solana.com"),
  SOLANA_CLUSTER: z.enum(["devnet", "testnet", "mainnet-beta"]).default("devnet"),
  ISSUER_KEYPAIR: z.preprocess(
    (value) => Array.isArray(value) ? JSON.stringify(value) : (typeof value === "string" ? value : ""),
    z.string().default("")
  ),
  PROGRAM_ID: z.string().default("4bzn5Qn7u5MzMxShxWTqRdRxxtR2U2zmFHk34Gk9Fxnh"),
  MINT_ADDRESS: z.string().default("2NwN9GJ3Qsm14D6etJwVk69RunYhGiSMoqZkYpdvfMLN"),
  CHAIN_MODE: z.enum(["mock", "real"]).default("mock"),
  RISK_THRESHOLD_BPS: z.coerce.number().int().min(0).max(10000).default(8000),
  VELOCITY_WINDOW_SECS: z.coerce.number().int().min(1).default(60),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  DEMO_MODE: z.preprocess(
    (val) => (val === undefined ? true : val === "true" || val === true),
    z.boolean().default(true)
  ),
  DEMO_ADMIN_TOKEN: z.string().default("hwpLtMvMI9/7SJ3m/1Fn92JrXXbivnUwxtm3COAuWUhWapnNnxVW0iLUCs7iyqBp"),
  FUNDING_MASTER_SEED: z.string().default("4318dc991c6a139f160d695d32079f74e5753e8281fe6718d64a5e0e0456a545"),
  FAUCET_MAX_AMOUNT: z.coerce.number().int().default(1000000000),
  FEE_PAYER_MODE: z.enum(["issuer", "owner"]).default("issuer"),
  RISK_MODEL_PATH: z.string().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info")
}).superRefine((config, ctx) => {
  if (config.NODE_ENV !== "production") return;

  if (!process.env.MONGODB_URI || /localhost|127\.0\.0\.1/i.test(config.MONGODB_URI)) {
    ctx.addIssue({ code: "custom", path: ["MONGODB_URI"], message: "Set MONGODB_URI to a reachable production MongoDB connection string." });
  }
  if (!/^[a-f0-9]{64}$/i.test(config.FUNDING_MASTER_SEED) || config.FUNDING_MASTER_SEED === "5e3dfc7ccd6f9504f6554d1d5a12117951d2aa73dc464f26fce903bbf58fc4f5") {
    ctx.addIssue({ code: "custom", path: ["FUNDING_MASTER_SEED"], message: "Set a new random 32-byte hex seed; the development default is unsafe for production." });
  }
  if (config.DEMO_ADMIN_TOKEN.length < 32 || config.DEMO_ADMIN_TOKEN === "demo_admin_secret_token_12345") {
    ctx.addIssue({ code: "custom", path: ["DEMO_ADMIN_TOKEN"], message: "Set a unique secret of at least 32 characters." });
  }
  // if (/localhost|127\.0\.0\.1/i.test(config.CORS_ORIGIN)) {
  //   ctx.addIssue({ code: "custom", path: ["CORS_ORIGIN"], message: "Set CORS_ORIGIN to the deployed frontend origin." });
  // }
  if (config.CHAIN_MODE === "real") {
    let keypairValid = false;
    try {
      const secretKey = JSON.parse(config.ISSUER_KEYPAIR);
      keypairValid = Array.isArray(secretKey) && secretKey.length === 64 && secretKey.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255);
    } catch { }
    if (!keypairValid) {
      ctx.addIssue({ code: "custom", path: ["ISSUER_KEYPAIR"], message: "Provide the issuer secret key as a JSON array of 64 bytes." });
    }
  }
});

const parsed = ConfigSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Configuration validation failed:", parsed.error.format());
  process.exit(1);
}

module.exports = parsed.data;
