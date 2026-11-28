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
  modelScoreBps: RiskScoreSchema.optional(),
  modelActive: z.boolean().optional(),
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

const OrderRequestSchema = z.object({
  merchantId: MerchantIdSchema,
  amount: AmountSchema,
  items: z.array(z.any()).optional()
});

const CreateMerchantRequestSchema = z.object({
  name: z.string().trim().min(2).max(48)
});

const RegisterCardRequestSchema = z.object({
  serial: SerialSchema,
  owner: z.string().optional(),
  dailyLimit: AmountSchema,
  name: z.string().trim().min(1).max(32).optional()
});

const CardNameRequestSchema = z.object({
  name: z.string().trim().min(1).max(32)
});

const DepositRequestSchema = z.object({
  amount: AmountSchema
});

const CardStatusRequestSchema = z.object({
  locked: z.boolean()
});

const SimAttackRequestSchema = z.object({
  type: z.enum(["card_testing", "clone", "drain", "burst"]),
  serial: SerialSchema.optional()
});

const FaucetRequestSchema = z.object({
  address: z.string(),
  amount: AmountSchema.optional()
});

const GatewaySimulateRequestSchema = z.object({
  paymentId: z.string().uuid(),
  serial: SerialSchema,
  currency: z.enum(["USD", "NGN", "EUR", "GBP"]),
  amountMinor: z.number().int().min(1).max(1000000000)
});

const SubmitTxRequestSchema = z.object({
  txId: z.string(),
  signedTx: z.string()
});

// Event Schemas (A8)
const AttemptCreatedPayloadSchema = z.object({
  merchantId: z.string(),
  amount: AmountSchema,
  serial: SerialSchema,
  orderId: z.string()
});

const AttemptScoredPayloadSchema = z.object({
  scoreBps: RiskScoreSchema,
  signals: z.array(
    z.object({
      name: z.string(),
      contributionBps: z.number().int(),
      detail: z.string()
    })
  ),
  ruleFlags: z.array(z.string())
});

const AttemptSettledPayloadSchema = z.object({
  decision: z.number().int().min(0).max(1),
  reasonCode: z.number().int().min(0).max(7),
  signature: z.string().nullable(),
  confirmMs: z.number(),
  messages: z.object({
    en: z.string(),
    pidgin: z.string()
  })
});

const CardFundedPayloadSchema = z.object({
  serial: SerialSchema,
  amount: AmountSchema,
  signature: z.string().nullable(),
  fundingMode: z.enum(["linked", "generated"])
});

const EventEnvelopeSchema = z.object({
  type: z.enum(["attempt.created", "attempt.scored", "attempt.settled", "card.funded"]),
  attemptId: z.string().optional(),
  ts: z.string(),
  payload: z.record(z.any())
});

module.exports = {
  SerialSchema,
  MerchantIdSchema,
  RiskScoreSchema,
  AmountSchema,
  TapRequestSchema,
  TapResponseSchema,
  OrderRequestSchema,
  CreateMerchantRequestSchema,
  RegisterCardRequestSchema,
  CardNameRequestSchema,
  DepositRequestSchema,
  CardStatusRequestSchema,
  SimAttackRequestSchema,
  FaucetRequestSchema,
  GatewaySimulateRequestSchema,
  SubmitTxRequestSchema,
  AttemptCreatedPayloadSchema,
  AttemptScoredPayloadSchema,
  AttemptSettledPayloadSchema,
  CardFundedPayloadSchema,
  EventEnvelopeSchema
};
