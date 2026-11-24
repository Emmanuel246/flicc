"""
Feature Builder for Flicc ML Lane (Spec A10 & Part E).
Produces 8 normalized signals matching the JavaScript implementation within 1e-6.
"""

from typing import Dict, List, Any

SIGNAL_NAMES = [
    "amount_vs_usual",
    "amount_share_balance",
    "amount_share_limit",
    "tx_count_5m",
    "tx_count_1h",
    "distinct_merchants_10m",
    "secs_since_last",
    "first_time_merchant_category"
]

def build_features(
    card: Dict[str, Any],
    merchant: Dict[str, Any],
    amount: int,
    history: List[Dict[str, Any]],
    clock_ts: int
) -> List[Dict[str, Any]]:
    # 1. amount_vs_usual
    approved = [h for h in history if h.get("decision") == 1]
    if len(approved) > 0:
        avg_past = sum(h["amount"] for h in approved) / len(approved)
        if avg_past > 0:
            ratio = amount / avg_past
            amount_vs_usual = min(max((ratio - 1.0) / 3.0, 0.0), 1.0)
        else:
            amount_vs_usual = 0.5
    else:
        amount_vs_usual = 0.2

    # 2. amount_share_balance
    card_balance = card.get("balance", 0)
    if card_balance > 0:
        amount_share_balance = min(amount / card_balance, 1.0)
    else:
        amount_share_balance = 1.0

    # 3. amount_share_limit
    daily_limit = card.get("dailyLimit", 0)
    if daily_limit > 0:
        amount_share_limit = min(amount / daily_limit, 1.0)
    else:
        amount_share_limit = 0.0

    # 4. tx_count_5m
    five_mins_ago = clock_ts - 300
    count_5m = len([h for h in history if h.get("clockTs", 0) >= five_mins_ago])
    tx_count_5m = min(count_5m / 5.0, 1.0)

    # 5. tx_count_1h
    one_hour_ago = clock_ts - 3600
    count_1h = len([h for h in history if h.get("clockTs", 0) >= one_hour_ago])
    tx_count_1h = min(count_1h / 15.0, 1.0)

    # 6. distinct_merchants_10m
    ten_mins_ago = clock_ts - 600
    recent_merchants = set(
        h["merchantId"] for h in history if h.get("clockTs", 0) >= ten_mins_ago
    )
    recent_merchants.add(merchant["id"])
    distinct_merchants_10m = min(max(len(recent_merchants) - 1, 0) / 3.0, 1.0)

    # 7. secs_since_last
    if len(history) > 0:
        last_clock = history[-1].get("clockTs", clock_ts)
        diff = max(clock_ts - last_clock, 0)
        secs_since_last = max(1.0 - diff / 60.0, 0.0)
    else:
        secs_since_last = 1.0

    # 8. first_time_merchant_category
    previously_tapped = any(h.get("merchantId") == merchant["id"] for h in history)
    first_time_merchant_category = 0.0 if previously_tapped else 0.8

    signals = [
        {"name": "amount_vs_usual", "value": round(amount_vs_usual, 4)},
        {"name": "amount_share_balance", "value": round(amount_share_balance, 4)},
        {"name": "amount_share_limit", "value": round(amount_share_limit, 4)},
        {"name": "tx_count_5m", "value": round(tx_count_5m, 4)},
        {"name": "tx_count_1h", "value": round(tx_count_1h, 4)},
        {"name": "distinct_merchants_10m", "value": round(distinct_merchants_10m, 4)},
        {"name": "secs_since_last", "value": round(secs_since_last, 4)},
        {"name": "first_time_merchant_category", "value": round(first_time_merchant_category, 4)}
    ]

    return signals
