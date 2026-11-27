#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CHAIN_DIR="$ROOT_DIR/apps/chain"
cd "$CHAIN_DIR"

export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.cargo/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

SOLANA="${SOLANA:-solana}"
SPL_TOKEN="${SPL_TOKEN:-spl-token}"
ANCHOR="${ANCHOR:-anchor}"

"$SOLANA" config set --url devnet >/dev/null
"$SOLANA" config set --keypair "$HOME/.config/solana/id.json" >/dev/null

BALANCE=$("$SOLANA" balance | awk '{print $1}')
if awk -v b="$BALANCE" 'BEGIN { exit !(b < 2) }'; then
  echo "Insufficient devnet SOL. Wallet needs at least 2 SOL."
  echo "Address: $("$SOLANA" address)"
  exit 1
fi

"$ANCHOR" build

DEPLOY_OUTPUT=$("$ANCHOR" deploy --provider.cluster devnet)
echo "$DEPLOY_OUTPUT"

PROGRAM_ID=$("$SOLANA" address -k target/deploy/flicc-keypair.json)
echo "Program ID: $PROGRAM_ID"

cp target/idl/flicc.json "$ROOT_DIR/packages/shared/src/idl/flicc.json"

python3 - "$ROOT_DIR" "$PROGRAM_ID" <<'PY'
import json
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
program_id = sys.argv[2]

deploy_dir = root / "packages/shared/src/deployment"
deploy_dir.mkdir(parents=True, exist_ok=True)
path = deploy_dir / "devnet.json"
existing = {}
if path.exists():
    existing = json.loads(path.read_text())
existing["programId"] = program_id
existing["cluster"] = "devnet"
path.write_text(json.dumps(existing, indent=2) + "\n")

lib_rs = root / "apps/chain/programs/flicc/src/lib.rs"
text = lib_rs.read_text()
import re
text = re.sub(r'declare_id!\("[^"]+"\);', f'declare_id!("{program_id}");', text, count=1)
lib_rs.write_text(text)

anchor_toml = root / "apps/chain/Anchor.toml"
text = anchor_toml.read_text()
text = re.sub(r'(\[programs\.devnet\]\s*\nflicc = ")[^"]+(")', rf'\1{program_id}\2', text)
text = re.sub(r'(\[provider\]\s*\ncluster = ")[^"]+(")', r'\1devnet\2', text)
anchor_toml.write_text(text)
PY

if ! "$ANCHOR" build >/dev/null 2>&1; then
  echo "Second build after Program ID update failed."
  exit 1
fi

MINT_OUTPUT=$("$SPL_TOKEN" create-token --decimals 6)
MINT_ADDRESS=$(echo "$MINT_OUTPUT" | awk '/Creating token/{print $4}' | tr -d '.')
if [ -z "$MINT_ADDRESS" ]; then
  MINT_ADDRESS=$("$SPL_TOKEN" create-token --decimals 6 2>&1 | tail -n 1)
fi

python3 - "$ROOT_DIR" "$PROGRAM_ID" "$MINT_ADDRESS" <<'PY'
import json
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
program_id = sys.argv[2]
mint = sys.argv[3]

path = root / "packages/shared/src/deployment/devnet.json"
existing = json.loads(path.read_text())
existing["programId"] = program_id
existing["mint"] = mint
existing["cluster"] = "devnet"
path.write_text(json.dumps(existing, indent=2) + "\n")

env_path = root / ".env"
text = env_path.read_text() if env_path.exists() else ""
replacements = {
    "PROGRAM_ID=": f"PROGRAM_ID={program_id}",
    "MINT_ADDRESS=": f"MINT_ADDRESS={mint}",
}
for prefix, replacement in replacements.items():
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if line.startswith(prefix):
            lines[i] = replacement
            break
    else:
        lines.append(replacement)
    text = "\n".join(lines) + "\n"
env_path.write_text(text)
PY

echo "Deployment complete"
echo "Program ID: $PROGRAM_ID"
echo "Mint: $MINT_ADDRESS"
