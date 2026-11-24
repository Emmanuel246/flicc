import json
import os
import sys
from feature_builder import build_features

def test_fixtures():
    # Find fixtures path
    fixture_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../packages/shared/fixtures/feature-vectors.json"))
    with open(fixture_path, "r") as f:
        fixtures = json.load(f)

    for case in fixtures:
        name = case["name"]
        inp = case["input"]
        signals = build_features(
            inp["card"],
            inp["merchant"],
            inp["amount"],
            inp.get("history", []),
            inp["clockTs"]
        )
        expected = {s["name"]: s["value"] for s in case["expectedSignals"]}
        for s in signals:
            sig_name = s["name"]
            diff = abs(s["value"] - expected[sig_name])
            if diff > 1e-4:
                print(f"FAILED {name} on {sig_name}: got {s['value']}, expected {expected[sig_name]} (diff={diff})")
                sys.exit(1)
        print(f"  ✓ {name} passed parity")

    print("\nAll Python feature extraction matches feature-vectors.json within tolerance!")

if __name__ == "__main__":
    test_fixtures()
