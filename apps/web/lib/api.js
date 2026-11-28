/**
 * Browser API client. Every request body is validated with the shared zod
 * schema before it is sent, and every response is validated before it is
 * returned. Admin-only calls (/sim/*, /demo/*, /faucet) go through the Next
 * server proxy at /api/admin so DEMO_ADMIN_TOKEN never reaches the browser.
 */
import { CardNameRequestSchema, CardStatusRequestSchema, DepositRequestSchema, FaucetRequestSchema, GatewaySimulateRequestSchema, OrderRequestSchema, RegisterCardRequestSchema, SimAttackRequestSchema, SubmitTxRequestSchema, TapRequestSchema, TapResponseSchema, } from "./shared";
import { ApiErrorSchema, AttackResultSchema, AttemptListSchema, CardDetailSchema, CardDirectorySchema, DepositResponseSchema, FaucetResponseSchema, FundingDetailsSchema, GatewayPaymentSchema, GatewayQuoteSchema, HealthSchema, MerchantListSchema, MerchantSummarySchema, NamedCardSchema, NetworkStatsSchema, OrderSchema, RegisteredCardSchema, ResetResultSchema, StatusResponseSchema, SubmitResponseSchema, } from "./schemas";
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
export class ApiError extends Error {
    status;
    code;
    details;
    constructor(message, status, code, details) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
        this.name = "ApiError";
    }
}
async function request(url, schema, init) {
    let res;
    try {
        res = await fetch(url, {
            ...init,
            headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
            cache: "no-store",
        });
    }
    catch {
        throw new ApiError("Cannot reach the Flicc API. Check that it is running.", 0, "NETWORK");
    }
    let body = null;
    const text = await res.text();
    if (text) {
        try {
            body = JSON.parse(text);
        }
        catch {
            throw new ApiError(`Unexpected non-JSON response (${res.status}).`, res.status, "BAD_RESPONSE");
        }
    }
    if (!res.ok) {
        const parsed = ApiErrorSchema.safeParse(body);
        if (parsed.success) {
            throw new ApiError(parsed.data.error.message, res.status, parsed.data.error.code, parsed.data.error.details);
        }
        throw new ApiError(`Request failed (${res.status}).`, res.status, "HTTP_" + res.status);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
        console.error("Response failed contract validation", url, parsed.error.issues);
        throw new ApiError("The API returned data that does not match the contract.", res.status, "CONTRACT", parsed.error.issues);
    }
    return parsed.data;
}
function validated(schema, body) {
    return JSON.stringify(schema.parse(body));
}
const api = (path) => `${API_URL}${path}`;
const admin = (path) => `/api/admin${path}`;
export const flicc = {
    health: () => request(api("/health"), HealthSchema),
    listMerchants: () => request(api("/merchants"), MerchantListSchema),
    merchantSummary: (id) => request(api(`/merchants/${encodeURIComponent(id)}/summary`), MerchantSummarySchema),
    merchantTransactions: (id) => request(api(`/merchants/${encodeURIComponent(id)}/transactions`), AttemptListSchema),
    createOrder: (body) => request(api("/orders"), OrderSchema, { method: "POST", body: validated(OrderRequestSchema, body) }),
    tap: (body) => request(api("/tap"), TapResponseSchema, {
        method: "POST",
        body: validated(TapRequestSchema, body),
    }),
    networkStats: () => request(api("/network/stats"), NetworkStatsSchema),
    getCard: (serial) => request(api(`/cards/${serial}`), CardDetailSchema),
    listCards: () => request(api("/cards"), CardDirectorySchema),
    registerCard: (body) => request(api("/cards"), RegisteredCardSchema, { method: "POST", body: validated(RegisterCardRequestSchema, body) }),
    nameCard: (serial, name) => request(api(`/cards/${serial}/name`), NamedCardSchema, { method: "PATCH", body: validated(CardNameRequestSchema, { name }) }),
    funding: (serial) => request(api(`/cards/${serial}/funding`), FundingDetailsSchema),
    gatewayQuote: (currency) => request(api(`/funding/rate?currency=${encodeURIComponent(currency)}`), GatewayQuoteSchema),
    deposit: (serial, amount) => request(api(`/cards/${serial}/deposit`), DepositResponseSchema, {
        method: "POST",
        body: validated(DepositRequestSchema, { amount }),
    }),
    setStatus: (serial, locked) => request(api(`/cards/${serial}/status`), StatusResponseSchema, {
        method: "POST",
        body: validated(CardStatusRequestSchema, { locked }),
    }),
    submit: (serial, txId, signedTx) => request(api(`/cards/${serial}/submit`), SubmitResponseSchema, {
        method: "POST",
        body: validated(SubmitTxRequestSchema, { txId, signedTx }),
    }),
    // Through the server-side proxy (holds DEMO_ADMIN_TOKEN).
    attack: (body) => request(admin("/sim/attack"), AttackResultSchema, { method: "POST", body: validated(SimAttackRequestSchema, body) }),
    reset: () => request(admin("/demo/reset"), ResetResultSchema, { method: "POST", body: "{}" }),
    faucet: (body) => request(admin("/faucet"), FaucetResponseSchema, { method: "POST", body: validated(FaucetRequestSchema, body) }),
    simulateGateway: (body) => request(admin("/gateway/simulate"), GatewayPaymentSchema, {
        method: "POST",
        body: validated(GatewaySimulateRequestSchema, body),
    }),
};
export function errorMessage(err) {
    if (err instanceof ApiError)
        return err.message;
    if (err instanceof Error)
        return err.message;
    return "Something went wrong.";
}
