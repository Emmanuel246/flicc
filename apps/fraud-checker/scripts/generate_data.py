"""
Synthetic Data Generator for Flicc ML Lane (Spec Part E).
Generates time-ordered transactions with normal behavior and attack patterns:
card_testing, clone, drain, and burst.
"""

import json
import random
import os
from feature_builder import build_features

RANDOM_SEED = 42
random.seed(RANDOM_SEED)

MERCHANTS = [
    {"id": "coffee-shop", "category": "food"},
    {"id": "supermarket-ikeja", "category": "groceries"},
    {"id": "fuel-station-vi", "category": "fuel"},
    {"id": "kiosk-lagos", "category": "retail"},
    {"id": "electronics-hub", "category": "electronics"},
    {"id": "transit-tap", "category": "transport"}
]

CARDS = [
    {"serial": "04a1b2c3d4e5f6", "balance": 150000000, "dailyLimit": 200000000, "usualAmount": 4000000},
    {"serial": "04b2c3d4e5f6a1", "balance": 80000000, "dailyLimit": 100000000, "usualAmount": 2500000},
    {"serial": "04c3d4e5f6a1b2", "balance": 200000000, "dailyLimit": 300000000, "usualAmount": 8000000},
    {"serial": "04d4e5f6a1b2c3", "balance": 50000000, "dailyLimit": 50000000, "usualAmount": 1500000},
    {"serial": "04e5f6a1b2c3d4", "balance": 120000000, "dailyLimit": 150000000, "usualAmount": 5000000}
]

def generate_dataset(num_normal=800):
    dataset = []
    base_ts = 1728000000 # fixed reference epoch
    current_ts = base_ts

    card_histories = {c["serial"]: [] for c in CARDS}
    card_balances = {c["serial"]: c["balance"] for c in CARDS}

    # 1. Generate normal transactions
    for _ in range(num_normal):
        card = random.choice(CARDS)
        serial = card["serial"]
        merchant = random.choice(MERCHANTS)

        # Time advance: 10 minutes to 6 hours between legitimate taps on a card
        current_ts += random.randint(300, 3600 * 4)

        # Amount around usual amount (+- 40%)
        variance = random.uniform(0.6, 1.4)
        amount = int(card["usualAmount"] * variance)
        amount = max(amount, 500000) # min 0.5 USDC

        if card_balances[serial] < amount:
            card_balances[serial] += 50000000 # simulate deposit

        card_state = {"balance": card_balances[serial], "dailyLimit": card["dailyLimit"]}
        history = list(card_histories[serial])

        signals = build_features(card_state, merchant, amount, history, current_ts)

        row = {
            "serial": serial,
            "merchantId": merchant["id"],
            "amount": amount,
            "clockTs": current_ts,
            "isFraud": 0,
            "pattern": "normal",
            "signals": {s["name"]: s["value"] for s in signals}
        }
        dataset.append(row)

        # Update card history
        card_histories[serial].append({
            "merchantId": merchant["id"],
            "amount": amount,
            "decision": 1,
            "clockTs": current_ts
        })
        card_balances[serial] -= amount

    # 2. Inject Attack Scenarios
    attacks = ["card_testing", "clone", "drain", "burst"]
    for attack in attacks:
        for _ in range(25): # 25 runs of each attack
            card = random.choice(CARDS)
            serial = card["serial"]
            current_ts += random.randint(1800, 7200)

            if attack == "card_testing":
                # >= 4 micro-taps within 60s on one merchant
                merchant = random.choice(MERCHANTS)
                for step in range(4):
                    current_ts += random.randint(5, 12)
                    amount = random.randint(50000, 150000) # micro-taps ~0.1 USDC
                    card_state = {"balance": card_balances[serial], "dailyLimit": card["dailyLimit"]}
                    signals = build_features(card_state, merchant, amount, list(card_histories[serial]), current_ts)
                    row = {
                        "serial": serial,
                        "merchantId": merchant["id"],
                        "amount": amount,
                        "clockTs": current_ts,
                        "isFraud": 1 if step >= 2 else 0,
                        "pattern": "card_testing",
                        "signals": {s["name"]: s["value"] for s in signals}
                    }
                    dataset.append(row)
                    card_histories[serial].append({
                        "merchantId": merchant["id"],
                        "amount": amount,
                        "decision": 0 if step >= 3 else 1,
                        "clockTs": current_ts
                    })

            elif attack == "clone":
                # Merchant A approval, then tap at Merchant B < 60s with unusual amount
                mA = MERCHANTS[0]
                mB = MERCHANTS[1]
                # First legitimate tap at A
                amtA = card["usualAmount"]
                card_state = {"balance": card_balances[serial], "dailyLimit": card["dailyLimit"]}
                sigA = build_features(card_state, mA, amtA, list(card_histories[serial]), current_ts)
                dataset.append({
                    "serial": serial,
                    "merchantId": mA["id"],
                    "amount": amtA,
                    "clockTs": current_ts,
                    "isFraud": 0,
                    "pattern": "clone_setup",
                    "signals": {s["name"]: s["value"] for s in sigA}
                })
                card_histories[serial].append({"merchantId": mA["id"], "amount": amtA, "decision": 1, "clockTs": current_ts})

                # Rapid cloned tap at B 20s later with large amount
                current_ts += 20
                amtB = int(card["usualAmount"] * 4.5)
                sigB = build_features(card_state, mB, amtB, list(card_histories[serial]), current_ts)
                dataset.append({
                    "serial": serial,
                    "merchantId": mB["id"],
                    "amount": amtB,
                    "clockTs": current_ts,
                    "isFraud": 1,
                    "pattern": "clone",
                    "signals": {s["name"]: s["value"] for s in sigB}
                })
                card_histories[serial].append({"merchantId": mB["id"], "amount": amtB, "decision": 0, "clockTs": current_ts})

            elif attack == "drain":
                # Large tap attempting 85% of balance
                merchant = random.choice(MERCHANTS)
                current_ts += random.randint(10, 30)
                amount = int(card_balances[serial] * 0.88)
                if amount > 1000000:
                    card_state = {"balance": card_balances[serial], "dailyLimit": card["dailyLimit"]}
                    signals = build_features(card_state, merchant, amount, list(card_histories[serial]), current_ts)
                    dataset.append({
                        "serial": serial,
                        "merchantId": merchant["id"],
                        "amount": amount,
                        "clockTs": current_ts,
                        "isFraud": 1,
                        "pattern": "drain",
                        "signals": {s["name"]: s["value"] for s in signals}
                    })
                    card_histories[serial].append({"merchantId": merchant["id"], "amount": amount, "decision": 0, "clockTs": current_ts})

            elif attack == "burst":
                # Rapid alternating taps across two merchants: A -> B -> A inside velocity window
                mA = MERCHANTS[2]
                mB = MERCHANTS[3]
                amt = 2000000
                card_state = {"balance": card_balances[serial], "dailyLimit": card["dailyLimit"]}

                for i, m in enumerate([mA, mB, mA]):
                    current_ts += random.randint(10, 18)
                    sig = build_features(card_state, m, amt, list(card_histories[serial]), current_ts)
                    dataset.append({
                        "serial": serial,
                        "merchantId": m["id"],
                        "amount": amt,
                        "clockTs": current_ts,
                        "isFraud": 1 if i > 0 else 0,
                        "pattern": "burst",
                        "signals": {s["name"]: s["value"] for s in sig}
                    })
                    card_histories[serial].append({"merchantId": m["id"], "amount": amt, "decision": 1 if i == 0 else 0, "clockTs": current_ts})

    # Sort all by clockTs (time-ordered rows per Part E)
    dataset.sort(key=lambda x: x["clockTs"])
    return dataset, card_histories

def main():
    dataset, histories = generate_dataset()
    base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    data_dir = os.path.join(base_dir, "data")
    os.makedirs(data_dir, exist_ok=True)

    # Save synthetic dataset
    dataset_file = os.path.join(data_dir, "synthetic_transactions.json")
    with open(dataset_file, "w") as f:
        json.dump(dataset, f, indent=2)
    print(f"Generated {len(dataset)} synthetic transactions saved to {dataset_file}")

    # Generate demo_history.json for seeding per Part E
    demo_seed = []
    for row in dataset[:40]: # First 40 legitimate transactions
        demo_seed.append({
            "orderId": f"ord_seed_{row['clockTs']}",
            "serial": row["serial"],
            "merchantId": row["merchantId"],
            "amount": row["amount"],
            "scoreBps": 1200,
            "decision": 1,
            "reasonCode": 0,
            "signature": None, # Seed rows have signature: null per A9
            "confirmMs": 15,
            "createdAt": "2026-11-24T12:00:00.000Z",
            "source": "seed" # Marked source: seed per A9 & Part E
        })

    seed_file = os.path.join(data_dir, "demo_history.json")
    with open(seed_file, "w") as f:
        json.dump(demo_seed, f, indent=2)
    print(f"Generated {len(demo_seed)} demo seed transactions saved to {seed_file}")

if __name__ == "__main__":
    main()
