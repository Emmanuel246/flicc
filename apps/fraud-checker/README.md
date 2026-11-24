# Flicc Fraud Checker & ML Risk Engine

The **Fraud Checker** (`apps/fraud-checker`) is the intelligent risk scoring and anomaly detection engine for Flicc. It evaluates contactless payment attempts, flags suspicious behavioral patterns, and calculates risk scores (0–10,000 basis points) before transactions are submitted to the Solana smart contract.

---

## 1. System Architecture & Uniformity

Flicc enforces strict architectural uniformity across its three core operational layers:

```
[ Card Tap (NFC / Kiosk) ]
          │
          ▼
┌────────────────────────────────────────────────────────┐
│  Backend API (apps/api)                                │
│  - Receives tap request & fetches card attempt history │
│  - Calls Fraud Checker to extract signals & score tap  │
└─────────────────────────┬──────────────────────────────┘
                          │
         ┌────────────────┴────────────────┐
         ▼                                 ▼
┌───────────────────────────────┐   ┌───────────────────────────────┐
│  Rule Engine (Deterministic)  │   │  ML Evaluator (Probabilistic) │
│  - card_testing: floor 8200   │   │  - Evaluates risk-model.json  │
│  - clone:        floor 8200   │   │  - Logistic regression sigmoid│
│  - drain:        floor 8200   │   │  - Scale & weight mapping     │
│  - burst:        floor 8200   │   │  - Output: 0..10,000 bps      │
└───────────────┬───────────────┘   └───────────────┬───────────────┘
                │                                   │
                └───────────────┬───────────────────┘
                                ▼
         Enforce A10 Rule: max(ruleScore, modelScore)
                                │
                                ▼
┌────────────────────────────────────────────────────────┐
│  Solana Program (apps/chain - programs/flicc)          │
│  - Check 8: risk_score_bps < config.risk_threshold_bps │
│  - If >= 8000 bps -> Decline Reason Code 4             │
│  - If < 8000 bps  -> Approves and settles SPL tokens   │
└────────────────────────────────────────────────────────┘
```

### Invariants Maintained Across All Layers
1. **Source of Truth for Decisions**: The Solana smart contract (`apps/chain`) enforces the final risk threshold (`config.risk_threshold_bps`, default `8000`). If `risk_score_bps >= 8000`, the transaction declines on-chain with reason code `4`.
2. **Model Safety Invariant (Spec A10)**: A trained model may **only raise** the risk score relative to rules, never lower it (`finalScore = Math.max(ruleScore, modelScore)`). If the model fails or is unvalidated, the system gracefully falls back to deterministic rule scoring.
3. **Zero-Python API Runtime**: To guarantee median payment confirmation under 1.5 seconds, the ML model parameters are exported to [`models/risk-model.json`](./models/risk-model.json). The API evaluates logistic regression in pure JavaScript in **under 1 ms**, eliminating inter-process communication overhead or Python dependencies at runtime.

---

## 2. The Eight Standardized Risk Signals

All eight signals are calculated in fixed order and normalized between `0.0` and `1.0`:

| Signal Name | Weight (bps) | Window / Horizon | Normalization Formula | Default / Edge Cases |
|---|---|---|---|---|
| `amount_vs_usual` | 1,800 | Lifetime approved | `clamp((amount / avgPast - 1.0) / 3.0, 0.0, 1.0)` | `0.20` on first tap; `0.50` if avg is 0 |
| `amount_share_balance` | 1,800 | Instantaneous | `min(amount / card.balance, 1.0)` | `1.0` if card balance <= 0 |
| `amount_share_limit` | 1,200 | Instantaneous | `min(amount / card.dailyLimit, 1.0)` | `0.0` if limit <= 0 |
| `tx_count_5m` | 1,500 | Past 300 seconds | `min(count_5m / 5.0, 1.0)` | `0.0` if no prior taps |
| `tx_count_1h` | 800 | Past 3,600 seconds | `min(count_1h / 15.0, 1.0)` | `0.0` if no prior taps |
| `distinct_merchants_10m`| 1,200 | Past 600 seconds | `min(max(unique_merchants - 1, 0) / 3.0, 1.0)` | `0.0` if only 1 merchant |
| `secs_since_last` | 700 | Time delta | `max(1.0 - (now - last_ts) / 60.0, 0.0)` | `1.0` on first tap (cautious) |
| `first_time_merchant_category` | 1,000 | Lifetime history | `0.0` if merchant visited before, else `0.8` | `0.8` on new merchant |

*Total Base Weights Sum: 10,000 bps.*

---

## 3. Attack Pattern Rules & Designated Codes

Deterministic rules detect coordinated attacks and immediately elevate the score to a floor of `threshold + 200` (`8200 bps`), guaranteeing a decline:

1. **Card Testing (`card_testing`)**:
   - *Condition*: $\ge 4$ micro-taps within 60 seconds on a single merchant.
   - *Designated Decline Code*: **Code 4** (`risk_threshold`).
2. **Card Cloning (`clone`)**:
   - *Condition*: A tap at Merchant B within 60 seconds of an approved payment at Merchant A, with an unusual purchase amount.
   - *Designated Decline Code*: **Code 5** (`velocity_two_merchants`).
3. **Balance Drain (`drain`)**:
   - *Condition*: Repeated large taps consuming $\ge 80\%$ of card balance within 3 minutes.
   - *Designated Decline Code*: **Code 4** (`risk_threshold`) or **Code 3** (`daily_limit_exceeded`) if the limit hits first.
4. **Velocity Burst (`burst`)**:
   - *Condition*: Rapid alternating taps across two merchants ($A \to B \to A$) within the velocity window (`VELOCITY_WINDOW_SECS`).
   - *Designated Decline Code*: **Code 5** (`velocity_two_merchants`).

An attack simulation passes when its designated decline code appears at least once and the total amount approved during the attack is $\le 30\%$ of the card's starting balance.

---

## 4. Machine Learning Model Specification

- **Algorithm**: Regularized Logistic Regression (L2 penalty) trained on time-ordered synthetic transaction vectors.
- **Input Dimensions**: 8 normalized continuous signals.
- **Normalization**: Standard scaling $(x - \mu) / \sigma$ applied per feature.
- **Scoring Function**:
  $$\text{logit} = \beta_0 + \sum_{i=1}^8 \beta_i \left(\frac{x_i - \mu_i}{\sigma_i}\right)$$
  $$P(\text{fraud}) = \frac{1}{1 + e^{-\text{logit}}}$$
  $$\text{scoreBps} = \text{round}(P(\text{fraud}) \times 10{,}000)$$
- **Export Format**: [`models/risk-model.json`](./models/risk-model.json) contains `featureOrder`, `mean`, `scale`, `coefficients`, `intercept`, and `scoreMapping`.

### Validation Holdout Performance (20% Time-Ordered Split)
- **Precision**: `1.0000` (Zero false positives on holdout)
- **Recall**: `0.1385` (Conservative model; heavy lifting for edge attacks handled by rule engine)
- **PR-AUC**: `0.5545`
- *Note*: As mandated by Spec Part E, metrics are labeled synthetic with optimistic distribution assumptions since attack patterns originate from the synthetic generator.

---

## 5. Important Notes & Requirements for Full Runtime

### Dependencies & Tooling
- **Node.js**: `v20+` or `v24+` (evaluates JS evaluator without any Python dependency).
- **Python**: `3.10+` with `numpy` and `scipy` (only needed for generating new synthetic datasets or retraining).

### Environment Configuration
The following environment variables control fraud checker execution in [`apps/api/.env`](../api/.env.example):
- `RISK_THRESHOLD_BPS`: Default `8000`. Scores at or above this threshold result in on-chain declines.
- `VELOCITY_WINDOW_SECS`: Default `60`. Time window for multi-merchant velocity and burst detection.
- `RISK_MODEL_PATH`: Path to the exported `risk-model.json` file. If omitted, the server defaults to [`apps/fraud-checker/models/risk-model.json`](./models/risk-model.json).

### Parity Verification
Parity between the Python generator and JavaScript runtime is enforced by [`packages/shared/fixtures/feature-vectors.json`](../../packages/shared/fixtures/feature-vectors.json). Any change to signal definitions must pass both test suites within $10^{-4}$ tolerance.

---

## 6. Verification Commands

Run all tests from the repository root:
```bash
# Run Fraud Checker test suite (Parity, Rules, Evaluator)
npm run test:fraud

# Run Backend API integration test suite
npm run test:api

# Run Chain scenario verification test suite
npm run test:chain
```

Or run Python parity and training directly:
```bash
# Verify Python feature parity
python apps/fraud-checker/scripts/verify_parity.py

# Re-generate synthetic data and seed history
python apps/fraud-checker/scripts/generate_data.py

# Re-train logistic regression model and export JSON
python apps/fraud-checker/scripts/train_model.py
```
