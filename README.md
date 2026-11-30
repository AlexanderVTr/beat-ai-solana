# Beat AI Solana

Solana port of `beat-ai`: BTC price betting with Phantom wallet, Anchor program, and AI prediction admin actions.

## Structure

```
beat-ai-solana/
├── programs/btc_betting/   # Anchor program (Rust)
├── src/                    # Next.js 15 app
│   ├── components/         # PlaceBet, round status, admin
│   ├── lib/solana/         # PDA helpers, program client, admin signer
│   └── idl/                # Program IDL
└── Anchor.toml
```

## What changed vs Polygon version

| Polygon | Solana |
|---|---|
| Solidity `BTCBettingPolygon` | Anchor `btc_betting` |
| wagmi / viem / ethers | `@solana/web3.js` + wallet-adapter |
| POL bets | SOL bets (min 0.1) |
| Moralis price | CoinGecko |
| Payload admin auth | Simple `/admin` (server keypair) |

## Prerequisites

- Node 20+
- pnpm
- [Solana CLI](https://docs.solana.com/cli/install-solana-cli-tools)
- [Anchor 0.30.1](https://www.anchor-lang.com/docs/installation)
- Phantom wallet

## Setup

```bash
cd beat-ai-solana
pnpm install
cp .env.example .env
```

Fill `.env`:

```env
NEXT_PUBLIC_SOLANA_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_SOLANA_NETWORK=devnet
NEXT_PUBLIC_PROGRAM_ID=<your deployed program id>
ADMIN_SECRET_KEY=<base58 secret of admin keypair>
OPENAI_API_KEY=
TAVILY_API_KEY=
```

Generate admin keypair (if needed):

```bash
solana-keygen new -o admin.json
# export secret as base58 for ADMIN_SECRET_KEY
```

## Deploy program

```bash
solana config set --url devnet
solana airdrop 2
anchor build
anchor keys list   # copy program id into declare_id!, Anchor.toml, .env
anchor build
anchor deploy
```

Then open `/admin` → **Initialize Game**.

## Run app

```bash
pnpm dev
```

- `/` — place bets, BTC price, round status  
- `/admin` — initialize, set AI prediction, finish/reset round  

## Program instructions

- `initialize(betting_period, result_delay)`
- `place_bet(predicted_price, bet_index, amount)`
- `set_ai_prediction(ai_prediction)` — authority only
- `finish_round(actual_price)` — pays closest predictors from prize pool
- `reset_round` — resets timers / AI flag

PDA seeds:

- Game state: `["game"]`
- Bet: `["bet", round_u64_le, player, bet_index]`
