"""
Model Training Script for Flicc ML Lane (Spec Part E).
Trains a regularized Logistic Regression classifier on the eight signals.
Computes Precision, Recall, PR-AUC on the holdout validation split.
Exports the model parameters to JSON for sub-millisecond evaluation in Node.js.
"""

import json
import math
import os
import sys
import numpy as np
from scipy.optimize import minimize
from feature_builder import SIGNAL_NAMES

def load_data(filepath):
    with open(filepath, "r") as f:
        data = json.load(f)

    # Time-ordered rows
    data.sort(key=lambda x: x["clockTs"])

    X = []
    y = []
    for row in data:
        sigs = row["signals"]
        vec = [sigs.get(name, 0.0) for name in SIGNAL_NAMES]
        X.append(vec)
        y.append(row["isFraud"])

    return np.array(X, dtype=np.float64), np.array(y, dtype=np.float64), data

def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-np.clip(z, -25.0, 25.0)))

def loss_func(weights, X, y, l2_reg=1.0):
    w = weights[:-1]
    b = weights[-1]
    z = np.dot(X, w) + b
    p = sigmoid(z)
    eps = 1e-12
    # Binary cross entropy + L2 penalty on w
    loss = -np.mean(y * np.log(p + eps) + (1.0 - y) * np.log(1.0 - p + eps))
    reg = 0.5 * l2_reg * np.sum(w ** 2)
    return loss + reg

def grad_func(weights, X, y, l2_reg=1.0):
    w = weights[:-1]
    b = weights[-1]
    z = np.dot(X, w) + b
    p = sigmoid(z)
    err = p - y
    grad_w = np.dot(X.T, err) / len(y) + l2_reg * w
    grad_b = np.mean(err)
    return np.append(grad_w, grad_b)

def calculate_metrics(y_true, y_prob, threshold_prob=0.8):
    y_pred = (y_prob >= threshold_prob).astype(int)

    tp = np.sum((y_pred == 1) & (y_true == 1))
    fp = np.sum((y_pred == 1) & (y_true == 0))
    fn = np.sum((y_pred == 0) & (y_true == 1))
    tn = np.sum((y_pred == 0) & (y_true == 0))

    precision = tp / (tp + fp) if (tp + fp) > 0 else 1.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0

    # Approximate PR-AUC via trapezoidal integration over sorted thresholds
    thresholds = np.linspace(0.01, 0.99, 50)
    precisions = []
    recalls = []
    for t in thresholds:
        pred_t = (y_prob >= t).astype(int)
        t_tp = np.sum((pred_t == 1) & (y_true == 1))
        t_fp = np.sum((pred_t == 1) & (y_true == 0))
        t_fn = np.sum((pred_t == 0) & (y_true == 1))
        p_t = t_tp / (t_tp + t_fp) if (t_tp + t_fp) > 0 else 1.0
        r_t = t_tp / (t_tp + t_fn) if (t_tp + t_fn) > 0 else 0.0
        precisions.append(p_t)
        recalls.append(r_t)

    # Sort by recall
    rec_arr = np.array(recalls)
    prec_arr = np.array(precisions)
    sorted_indices = np.argsort(rec_arr)
    pr_auc = np.trapezoid(prec_arr[sorted_indices], rec_arr[sorted_indices]) if hasattr(np, 'trapezoid') else np.trapz(prec_arr[sorted_indices], rec_arr[sorted_indices])

    return {
        "precision": round(float(precision), 4),
        "recall": round(float(recall), 4),
        "f1": round(float(f1), 4),
        "prAuc": round(float(abs(pr_auc)), 4),
        "totalHoldout": int(len(y_true)),
        "truePositives": int(tp),
        "falsePositives": int(fp),
        "falseNegatives": int(fn)
    }

def main():
    base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    data_file = os.path.join(base_dir, "data", "synthetic_transactions.json")

    print(f"Loading data from {data_file}...")
    X, y, raw_data = load_data(data_file)
    n_samples = len(X)
    print(f"Loaded {n_samples} samples. Class balance: {int(np.sum(y))} fraud, {int(n_samples - np.sum(y))} normal.")

    # Time-ordered train/val split (80% train, 20% holdout per Part E)
    split_idx = int(n_samples * 0.8)
    X_train, X_val = X[:split_idx], X[split_idx:]
    y_train, y_val = y[:split_idx], y[split_idx:]
    print(f"Train set: {len(X_train)} samples, Validation holdout: {len(X_val)} samples.")

    # Feature scaling (mean and standard deviation)
    mean = np.mean(X_train, axis=0)
    std = np.std(X_train, axis=0)
    std[std == 0] = 1.0 # prevent divide-by-zero

    X_train_scaled = (X_train - mean) / std
    X_val_scaled = (X_val - mean) / std

    # Fit Logistic Regression
    init_w = np.zeros(X_train.shape[1] + 1)
    res = minimize(loss_func, init_w, args=(X_train_scaled, y_train, 0.1), jac=grad_func, method="L-BFGS-B")

    coefficients = res.x[:-1]
    intercept = float(res.x[-1])

    # Validation evaluation
    val_logits = np.dot(X_val_scaled, coefficients) + intercept
    val_probs = sigmoid(val_logits)

    metrics = calculate_metrics(y_val, val_probs, threshold_prob=0.8)
    print("\n--- Validation Holdout Metrics (at threshold 0.8 / 8000 bps) ---")
    print(f"Precision: {metrics['precision']:.4f}")
    print(f"Recall:    {metrics['recall']:.4f}")
    print(f"F1 Score:  {metrics['f1']:.4f}")
    print(f"PR-AUC:    {metrics['prAuc']:.4f}")
    print(f"False Positives: {metrics['falsePositives']}, False Negatives: {metrics['falseNegatives']}")

    # Export model to JSON
    model_payload = {
        "modelType": "logistic_regression",
        "version": "1.0.0",
        "featureOrder": SIGNAL_NAMES,
        "mean": [round(float(m), 6) for m in mean],
        "scale": [round(float(s), 6) for s in std],
        "coefficients": [round(float(c), 6) for c in coefficients],
        "intercept": round(intercept, 6),
        "scoreMapping": {
            "minBps": 0,
            "maxBps": 10000,
            "thresholdBps": 8000
        },
        "metrics": metrics,
        "dataNotes": "Trained on synthetic time-ordered dataset per Part E. Metrics are optimistic as test attacks share generative distribution."
    }

    models_dir = os.path.join(base_dir, "models")
    os.makedirs(models_dir, exist_ok=True)
    out_file = os.path.join(models_dir, "risk-model.json")
    with open(out_file, "w") as f:
        json.dump(model_payload, f, indent=2)
    print(f"\nModel exported successfully to {out_file}")

if __name__ == "__main__":
    main()
