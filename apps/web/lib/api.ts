/**
 * Browser API client. Every request body is validated with the shared zod
 * schema before it is sent, and every response is validated before it is
 * returned. Admin-only calls (/sim/*, /demo/*, /faucet) go through the Next
 * server proxy at /api/admin so DEMO_ADMIN_TOKEN never reaches the browser.
 */
import {
  CardStatusRequestSchema,
  DepositRequestSchema,
  FaucetRequestSchema,
  OrderRequestSchema,
  RegisterCardRequestSchema,
  SimAttackRequestSchema,
  SubmitTxRequestSchema,
  TapRequestSchema,
  TapResponseSchema,
  type SimAttackRequest,
  type TapRequest,
  type TapResponse,
} from "./shared";
import {
  ApiErrorSchema,
  AttackResultSchema,
  AttemptListSchema,
  CardDetailSchema,
  DepositResponseSchema,
  FaucetResponseSchema,
  FundingDetailsSchema,
  HealthSchema,
  MerchantListSchema,
  MerchantSummarySchema,
  NetworkStatsSchema,
  OrderSchema,
  RegisteredCardSchema,
  ResetResultSchema,
  StatusResponseSchema,
  SubmitResponseSchema,
} from "./schemas";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Structural schema type. The shared package resolves its own zod copy, so a
 * structural type keeps local and shared schemas interchangeable.
 */
type Schema<T> = {
  safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: unknown[] } };
};

async function request<T>(url: string, schema: Schema<T>, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Cannot reach the Flicc API. Check that it is running.", 0, "NETWORK");
  }

  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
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

function validated<T>(schema: { parse: (v: unknown) => T }, body: unknown): string {
  return JSON.stringify(schema.parse(body));
}

const api = (path: string) => `${API_URL}${path}`;
const admin = (path: string) => `/api/admin${path}`;

export const flicc = {
  health: () => request(api("/health"), HealthSchema),

  listMerchants: () => request(api("/merchants"), MerchantListSchema),
  merchantSummary: (id: string) => request(api(`/merchants/${encodeURIComponent(id)}/summary`), MerchantSummarySchema),
  merchantTransactions: (id: string) =>
    request(api(`/merchants/${encodeURIComponent(id)}/transactions`), AttemptListSchema),

  createOrder: (body: { merchantId: string; amount: number; items?: unknown[] }) =>
    request(api("/orders"), OrderSchema, { method: "POST", body: validated(OrderRequestSchema, body) }),

  tap: (body: TapRequest): Promise<TapResponse> =>
    request(api("/tap"), TapResponseSchema as unknown as Schema<TapResponse>, {
      method: "POST",
      body: validated(TapRequestSchema, body),
    }),

  networkStats: () => request(api("/network/stats"), NetworkStatsSchema),

  getCard: (serial: string) => request(api(`/cards/${serial}`), CardDetailSchema),
  registerCard: (body: { serial: string; owner?: string; dailyLimit: number }) =>
    request(api("/cards"), RegisteredCardSchema, { method: "POST", body: validated(RegisterCardRequestSchema, body) }),
  funding: (serial: string) => request(api(`/cards/${serial}/funding`), FundingDetailsSchema),
  deposit: (serial: string, amount: number) =>
    request(api(`/cards/${serial}/deposit`), DepositResponseSchema, {
      method: "POST",
      body: validated(DepositRequestSchema, { amount }),
    }),
  setStatus: (serial: string, locked: boolean) =>
    request(api(`/cards/${serial}/status`), StatusResponseSchema, {
      method: "POST",
      body: validated(CardStatusRequestSchema, { locked }),
    }),
  submit: (serial: string, txId: string, signedTx: string) =>
    request(api(`/cards/${serial}/submit`), SubmitResponseSchema, {
      method: "POST",
      body: validated(SubmitTxRequestSchema, { txId, signedTx }),
    }),

  // Through the server-side proxy (holds DEMO_ADMIN_TOKEN).
  attack: (body: SimAttackRequest) =>
    request(admin("/sim/attack"), AttackResultSchema, { method: "POST", body: validated(SimAttackRequestSchema, body) }),
  reset: () => request(admin("/demo/reset"), ResetResultSchema, { method: "POST", body: "{}" }),
  faucet: (body: { address: string; amount?: number }) =>
    request(admin("/faucet"), FaucetResponseSchema, { method: "POST", body: validated(FaucetRequestSchema, body) }),
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}
