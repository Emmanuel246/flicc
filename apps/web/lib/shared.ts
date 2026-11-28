/**
 * Single import point for the shared contract (Part A). Every request body,
 * response and event the web app relies on is validated against these
 * schemas. Reason codes and their EN/Pidgin text come only from here.
 */
import * as shared from "@flicc/shared";
import demoCardsJson from "@flicc/shared/fixtures/demo-cards.json";

export const {
  REASON_CODES,
  SerialSchema,
  MerchantIdSchema,
  AmountSchema,
  TapRequestSchema,
  TapResponseSchema,
  OrderRequestSchema,
  RegisterCardRequestSchema,
  DepositRequestSchema,
  CardStatusRequestSchema,
  SimAttackRequestSchema,
  FaucetRequestSchema,
  SubmitTxRequestSchema,
  AttemptCreatedPayloadSchema,
  AttemptScoredPayloadSchema,
  AttemptSettledPayloadSchema,
  CardFundedPayloadSchema,
  EventEnvelopeSchema,
} = shared;

export type TapRequest = ReturnType<typeof TapRequestSchema.parse>;
export type TapResponse = ReturnType<typeof TapResponseSchema.parse>;
export type OrderRequest = ReturnType<typeof OrderRequestSchema.parse>;
export type SimAttackRequest = ReturnType<typeof SimAttackRequestSchema.parse>;
export type EventEnvelope = ReturnType<typeof EventEnvelopeSchema.parse>;
export type AttemptCreatedPayload = ReturnType<typeof AttemptCreatedPayloadSchema.parse>;
export type AttemptScoredPayload = ReturnType<typeof AttemptScoredPayloadSchema.parse>;
export type AttemptSettledPayload = ReturnType<typeof AttemptSettledPayloadSchema.parse>;
export type CardFundedPayload = ReturnType<typeof CardFundedPayloadSchema.parse>;
export type Signal = TapResponse["topSignals"][number];
export type AttackType = SimAttackRequest["type"];

export type ReasonCode = (typeof REASON_CODES)[keyof typeof REASON_CODES];

export function reasonFor(code: number): ReasonCode | undefined {
  return (REASON_CODES as Record<number, ReasonCode>)[code];
}

/** True while any Pidgin entry still awaits native-speaker review (A5). */
export const PIDGIN_IS_DRAFT = Object.values(REASON_CODES as Record<number, ReasonCode>).some(
  (r) => !r.reviewed,
);

export interface DemoCard {
  serial: string;
  owner: string;
  balance: number;
  dailyLimit: number;
  fundingMode: "generated" | "linked";
}

/** Demo card serials from the shared fixture (A12). Used only for "Simulate tap". */
export const DEMO_CARDS = demoCardsJson as DemoCard[];
