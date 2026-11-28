const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

async function request(url, options = {}) {
  try {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => null);

    if (!res.ok) {
      const message = data?.error?.message || data?.message || `Request failed (${res.status})`;
      const error = new Error(message);
      error.code = data?.error?.code;
      error.status = res.status;
      error.details = data?.error?.details;
      throw error;
    }

    return data;
  } catch (error) {
    if (error.status) throw error;
    throw new Error("Cannot reach the Flicc backend. Check your connection and try again.");
  }
}

export function fetchHealth() {
  return request(`${API_BASE}/health`);
}

export function fetchMerchants() {
  return request(`${API_BASE}/merchants`);
}

export function createMerchant(name) {
  return request(`${API_BASE}/merchants`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name })
  });
}

export function fetchMerchantSummary(id) {
  return request(`${API_BASE}/merchants/${encodeURIComponent(id)}/summary`);
}

export function fetchMerchantTransactions(id) {
  return request(`${API_BASE}/merchants/${encodeURIComponent(id)}/transactions`);
}

export function fetchNetworkStats() {
  return request(`${API_BASE}/network/stats`);
}

export function createOrder({ merchantId, amount, items }) {
  return request(`${API_BASE}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ merchantId, amount, items })
  });
}

export function submitTap({ serial, merchantId, orderId, tapSource }) {
  return request(`${API_BASE}/tap`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ serial, merchantId, orderId, tapSource })
  });
}

export function fetchCard(serial) {
  return request(`${API_BASE}/cards/${encodeURIComponent(serial)}`);
}

export function fetchCards() {
  return request(`${API_BASE}/cards`);
}

export function fetchCardFunding(serial) {
  return request(`${API_BASE}/cards/${encodeURIComponent(serial)}/funding`);
}

export function registerCard({ serial, owner, dailyLimit }) {
  return request(`${API_BASE}/cards`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ serial, owner: owner || undefined, dailyLimit })
  });
}

export function updateCardStatus(serial, locked) {
  return request(`${API_BASE}/cards/${encodeURIComponent(serial)}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ locked })
  });
}

export function depositCard(serial, amount) {
  return request(`${API_BASE}/cards/${encodeURIComponent(serial)}/deposit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount })
  });
}

export function submitLinkedTransaction(serial, txId, signedTx) {
  return request(`${API_BASE}/cards/${encodeURIComponent(serial)}/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ txId, signedTx })
  });
}

export function triggerAttack(type, serial) {
  return request(`/api/proxy/sim/attack`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, serial })
  });
}

export function triggerDemoReset() {
  return request(`/api/proxy/demo/reset`, { method: "POST" });
}

export function requestFaucet({ address, amount }) {
  return request(`/api/proxy/faucet`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, amount })
  });
}
