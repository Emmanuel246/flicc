const { z } = require("zod");

const SerialSchema = z
  .string()
  .length(14, "Card serial must be 14 lowercase hex characters")
  .regex(/^[0-9a-f]{14}$/, "Card serial must be lowercase hex");

const MerchantIdSchema = z
  .string()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9-]+$/, "Merchant ID must be slug [a-z0-9-]");

const RiskScoreSchema = z
  .number()
  .int()
  .min(0)
  .max(10000);

const AmountSchema = z
  .number()
  .int()
  .positive("Amount must be integer base units > 0");

const TapRequestSchema = z.object({
  serial: SerialSchema,
  merchantId: MerchantIdSchema,
  orderId: z.string(),
  tapSource: z.enum(["nfc", "simulated"])
});

const TapResponseSchema = z.object({
  attemptId: z.string(),
  orderId: z.string(),
  decision: z.number().int().min(0).max(1),
  reasonCode: z.number().int().min(0).max(7),
  reasonKey: z.string(),
  messages: z.object({
    en: z.string(),
    pidgin: z.string()
  }),
  scoreBps: RiskScoreSchema,
  topSignals: z.array(
    z.object({
      name: z.string(),
      contributionBps: z.number().int(),
      detail: z.string()
    })
  ),
  ruleFlags: z.array(z.string()),
  signature: z.string().nullable(),
  confirmMs: z.number(),
  explorerUrl: z.string().nullable(),
  mode: z.enum(["mock", "real"]),
  tapSource: z.enum(["nfc", "simulated"])
});

module.exports = {
  SerialSchema,
  MerchantIdSchema,
  RiskScoreSchema,
  AmountSchema,
  TapRequestSchema,
  TapResponseSchema
};
