require("dotenv").config();
const { z } = require("zod");

const ConfigSchema = z.object({
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().default("mongodb://localhost:27017/flicc_dev"),
  RPC_URL: z.string().default("https://api.devnet.solana.com"),
  RPC_URL_FALLBACK: z.string().default("https://api.devnet.solana.com"),
  ISSUER_KEYPAIR: z.string().optional(),
  PROGRAM_ID: z.string().default("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS"),
  MINT_ADDRESS: z.string().default("fUSDC11111111111111111111111111111111111111"),
  CHAIN_MODE: z.enum(["mock", "real"]).default("mock"),
  RISK_THRESHOLD_BPS: z.coerce.number().int().min(0).max(10000).default(8000),
  VELOCITY_WINDOW_SECS: z.coerce.number().int().min(1).default(60),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  DEMO_MODE: z.preprocess(
    (val) => (val === undefined ? true : val === "true" || val === true),
    z.boolean().default(true)
  ),
  DEMO_ADMIN_TOKEN: z.string().default("demo_admin_secret_token_12345"),
  FUNDING_MASTER_SEED: z.string().default("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
  FAUCET_MAX_AMOUNT: z.coerce.number().int().default(1000000000),
  FEE_PAYER_MODE: z.enum(["issuer", "owner"]).default("issuer"),
  RISK_MODEL_PATH: z.string().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info")
});

const parsed = ConfigSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Configuration validation failed:", parsed.error.format());
  process.exit(1);
}

module.exports = parsed.data;
