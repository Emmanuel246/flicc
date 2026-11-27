require("dotenv").config();
const { z } = require("zod");

const ConfigSchema = z.object({
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().default("mongodb://localhost:27017/flicc_dev"),
  RPC_URL: z.string().default("https://api.devnet.solana.com"),
  RPC_URL_FALLBACK: z.string().default("https://api.devnet.solana.com"),
  ISSUER_KEYPAIR: z.string().default([195,100,99,224,224,207,246,157,122,35,234,145,183,73,19,131,248,102,15,98,50,26,99,2,137,94,56,175,189,65,211,50,91,119,55,139,38,242,2,254,28,107,235,215,183,250,213,166,88,160,18,234,210,54,76,241,156,144,192,153,22,209,244,69]),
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
  DEMO_ADMIN_TOKEN: z.string().default("demo_admin_secret_token_12345"),
  FUNDING_MASTER_SEED: z.string().default("5e3dfc7ccd6f9504f6554d1d5a12117951d2aa73dc464f26fce903bbf58fc4f5"),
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
