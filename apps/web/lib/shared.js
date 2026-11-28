/**
 * Single import point for the shared contract (Part A). Every request body,
 * response and event the web app relies on is validated against these
 * schemas. Reason codes and their EN/Pidgin text come only from here.
 */
import * as shared from "@flicc/shared";
import demoCardsJson from "@flicc/shared/fixtures/demo-cards.json";
export const { REASON_CODES, SerialSchema, MerchantIdSchema, AmountSchema, TapRequestSchema, TapResponseSchema, OrderRequestSchema, RegisterCardRequestSchema, CardNameRequestSchema, DepositRequestSchema, CardStatusRequestSchema, SimAttackRequestSchema, FaucetRequestSchema, GatewaySimulateRequestSchema, SubmitTxRequestSchema, AttemptCreatedPayloadSchema, AttemptScoredPayloadSchema, AttemptSettledPayloadSchema, CardFundedPayloadSchema, EventEnvelopeSchema, } = shared;
export function reasonFor(code) {
    return REASON_CODES[code];
}
/** True while any Pidgin entry still awaits native-speaker review (A5). */
export const PIDGIN_IS_DRAFT = Object.values(REASON_CODES).some((r) => !r.reviewed);
/** Demo card serials from the shared fixture (A12). Used only for "Simulate tap". */
export const DEMO_CARDS = demoCardsJson;
