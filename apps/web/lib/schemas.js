/**
 * Response schemas for A7 endpoints that @flicc/shared does not define yet.
 *
 * These mirror the shapes documented in A7 and returned by apps/api today.
 * They are deliberately permissive (passthrough) and exist only so every
 * response is validated before it reaches the UI. They should move into
 * packages/shared via a contract PR; see the PR description.
 */
import { z } from "zod";
const Int = z.number().int();
export const ApiErrorSchema = z.object({
    error: z.object({
        code: z.string(),
        message: z.string(),
        details: z.unknown().optional(),
    }),
});
export const HealthSchema = z
    .object({
    status: z.string(),
    chainMode: z.enum(["mock", "real"]),
    "mongo ok": z.boolean().optional(),
    "rpc ok": z.boolean().optional(),
})
    .passthrough();
export const OrderSchema = z
    .object({
    orderId: z.string().startsWith("ord_"),
    merchantId: z.string(),
    amount: Int.positive(),
    items: z.array(z.unknown()).optional(),
    createdAt: z.string(),
})
    .passthrough();
export const MerchantSchema = z
    .object({
    id: z.string(),
    active: z.boolean(),
    settledTotal: Int.nonnegative().optional(),
    tokenAccount: z.string().optional(),
})
    .passthrough();
export const MerchantListSchema = z.array(MerchantSchema);
export const MerchantSummarySchema = z
    .object({
    id: z.string(),
    active: z.boolean(),
    balance: Int,
    salesToday: Int,
    count: Int,
    declines: Int,
    amountKeptFromFraud: Int,
})
    .passthrough();
const SignalSchema = z.object({
    name: z.string(),
    contributionBps: Int,
    detail: z.string(),
});
export const AttemptRecordSchema = z
    .object({
    attemptId: z.string(),
    orderId: z.string(),
    serial: z.string(),
    merchantId: z.string(),
    amount: Int,
    scoreBps: Int,
    signals: z.array(SignalSchema).default([]),
    ruleFlags: z.array(z.string()).default([]),
    decision: z.number().int().min(0).max(1),
    reasonCode: z.number().int().min(0).max(7),
    signature: z.string().nullable(),
    confirmMs: z.number().nullable().optional(),
    createdAt: z.string(),
    source: z.enum(["live", "attack", "seed"]).optional(),
    explorerUrl: z.string().nullable().optional(),
})
    .passthrough();
export const AttemptListSchema = z.array(AttemptRecordSchema);
export const CardDetailSchema = z
    .object({
    serial: z.string(),
    name: z.string().nullable().optional(),
    owner: z.string(),
    status: z.number().int(),
    locked: z.boolean(),
    balance: Int,
    dailyLimit: Int,
    spentToday: Int,
    fundingMode: z.enum(["linked", "generated"]),
    recentAttempts: AttemptListSchema,
})
    .passthrough();
export const CardDirectorySchema = z.array(z.object({
    serial: z.string(),
    name: z.string().nullable().optional(),
}).passthrough());
export const RegisteredCardSchema = z
    .object({
    serial: z.string(),
    name: z.string().nullable().optional(),
    fundingMode: z.enum(["linked", "generated"]),
})
    .passthrough();
export const NamedCardSchema = z.object({ serial: z.string(), name: z.string() });
export const FundingDetailsSchema = z
    .object({
    fundingMode: z.enum(["linked", "generated"]),
    address: z.string(),
    tokenAccount: z.string(),
    mint: z.string(),
    solUsdQuote: z.object({
        priceUsd: z.number().positive(),
        fetchedAt: z.string(),
        stale: z.boolean(),
        provider: z.string(),
    }).nullable().optional(),
})
    .passthrough();
export const GatewayQuoteSchema = z.object({
    currency: z.enum(["USD", "NGN", "EUR", "GBP"]),
    currencyPerUsd: z.number().positive(),
    usdPerUnit: z.number().positive(),
    updatedAt: z.string(),
    fetchedAt: z.string(),
    stale: z.boolean(),
    provider: z.string(),
});
export const GatewayPaymentSchema = z.object({
    paymentId: z.string().uuid(),
    status: z.enum(["succeeded", "credited_pending_sweep"]),
    mode: z.literal("simulated"),
    currency: z.enum(["USD", "NGN", "EUR", "GBP"]),
    amountMinor: Int,
    usdAmount: z.number(),
    fxCurrencyPerUsd: z.number(),
    fxUpdatedAt: z.string(),
    fxStale: z.boolean(),
    fusdcAmount: Int,
    mintSignature: z.string().nullable(),
    depositSignature: z.string().nullable(),
    newBalance: Int.nullable(),
    pendingSweep: z.boolean(),
}).passthrough();
export const PreparedTxSchema = z.object({
    requiresSignature: z.literal(true),
    txId: z.string(),
    tx: z.string(),
});
export const GeneratedDepositSchema = z
    .object({
    serial: z.string(),
    amount: Int,
    signature: z.string().nullable(),
    newBalance: Int.optional(),
})
    .passthrough();
export const DepositResponseSchema = z.union([PreparedTxSchema, GeneratedDepositSchema]);
export const StatusResponseSchema = z.union([
    PreparedTxSchema,
    z
        .object({
        serial: z.string(),
        locked: z.boolean(),
        signature: z.string().nullable().optional(),
    })
        .passthrough(),
]);
export const SubmitResponseSchema = z
    .object({ txId: z.string(), signature: z.string(), status: z.string() })
    .passthrough();
export const FaucetResponseSchema = z
    .object({
    address: z.string(),
    amount: Int,
    signature: z.string().nullable(),
    status: z.string(),
    solSent: z.number().optional(),
})
    .passthrough();
export const NetworkStatsSchema = z.object({
    volume: Int,
    count: Int,
    approved: Int,
    declined: Int,
    avgConfirmMs: z.number(),
    ruleStops: Int,
    modelStops: Int,
    pendingCount: Int,
    pendingAmount: Int,
});
export const AttackResultSchema = z
    .object({
    type: z.enum(["card_testing", "clone", "drain", "burst"]),
    serial: z.string(),
    startingBalance: Int,
    totalApprovedAmount: Int,
    designatedCode: Int,
    designatedCodeAppeared: z.boolean(),
    spendCapHolds: z.boolean(),
    passed: z.boolean(),
    tapsExecuted: Int,
    results: z.array(z
        .object({
        merchantId: z.string(),
        amount: Int,
        decision: Int,
        reasonCode: Int,
        ruleFlags: z.array(z.string()),
    })
        .passthrough()),
})
    .passthrough();
export const ResetResultSchema = z
    .object({ status: z.string(), seededCardsCount: Int })
    .passthrough();
/** Non-contract greeting the API sends on connect. Not part of A8. */
export const FeedConnectedSchema = z.object({
    type: z.literal("feed.connected"),
    ts: z.string(),
    payload: z.object({
        moneyInTransit: z.object({ pendingCount: Int, pendingAmount: Int }).optional(),
    }).passthrough(),
});
