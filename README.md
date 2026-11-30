# Beat AI Solana

Solana port of `beat-ai`: BTC price betting with Phantom wallet, an Anchor on-chain program, and AI prediction admin actions.

## Structure

```
beat-ai-solana/
├── programs/btc_betting/   # Anchor program (Rust)
├── src/                    # Next.js 16 app (React 19)
│   ├── app/                # Routes: `/`, `/admin`
│   ├── components/         # PlaceBet, round status, admin UI
│   ├── lib/
│   │   ├── ai/             # LangGraph AI prediction + zod parsing
│   │   ├── auth/           # Admin wallet allowlist helpers
│   │   ├── blockchain/     # CoinGecko BTC price
│   │   └── solana/         # PDA helpers, program client, admin signer, server actions
│   └── idl/                # Checked-in program IDL (`btc_betting.json` / `.ts`)
├── vitest.config.ts
└── Anchor.toml
```

## Stack versions (from `package.json` / Anchor)

| Package | Version |
|---|---|
| Next.js | `16.4.6` |
| React / React DOM | `^19.3.1` |
| `@coral-xyz/anchor` / Anchor toolchain | `0.30.1` |
| `@solana/web3.js` | `^1.99.0` |
| zod | `^4.6.7` |
| vitest | `^5.1.2` |
| Node | `>=20` (see `engines`) |
| pnpm | `9.4.0` (`packageManager`) |

## What changed vs Polygon version

| Polygon | Solana |
|---|---|
| Solidity `BTCBettingPolygon` | Anchor `btc_betting` |
| wagmi / viem / ethers | `@solana/web3.js` + wallet-adapter |
| POL bets | SOL bets (min 0.1) |
| Moralis price | CoinGecko |
| Payload admin auth | Server `ADMIN_SECRET_KEY` signer + `ADMIN_WALLETS` allowlist |

## App features (current)

- **Admin allowlist** — `/admin` UI and admin server actions require a connected wallet listed in `ADMIN_WALLETS` / `NEXT_PUBLIC_ADMIN_WALLETS`. On-chain instructions are still signed by `ADMIN_SECRET_KEY`.
- **Max bets per round** — off-chain limit via `MAX_BETS_PER_ROUND` (default `16`). Enforced in PlaceBet UI and `assertCanPlaceBetAction`; **not** enforced by the Solana program (on-chain cap is separate / higher).
- **AI prediction** — LangGraph + tools; final price validated with **zod** structured output (`aiPredictionSchema`). Invalid AI output throws — no silent CoinGecko fallback.
- **Tests** — Vitest unit tests for zod AI parsing and max-bets logic (`pnpm test`).

## Prerequisites

- Node 20+
- pnpm 9.4+
- [Solana CLI](https://docs.solana.com/cli/install-solana-cli-tools)
- [Anchor 0.30.1](https://www.anchor-lang.com/docs/installation)
- Phantom wallet

## Setup

```bash
cd beat-ai-solana
pnpm install
cp .env.example .env
```

Fill `.env` (see `.env.example`):

```env
NEXT_PUBLIC_SOLANA_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_SOLANA_NETWORK=devnet
NEXT_PUBLIC_PROGRAM_ID=<your deployed program id>

MAX_BETS_PER_ROUND=16
NEXT_PUBLIC_MAX_BETS_PER_ROUND=16

ADMIN_SECRET_KEY=<base58 secret of admin keypair>
ADMIN_WALLETS=<comma-separated admin public keys>
NEXT_PUBLIC_ADMIN_WALLETS=<same list for client UI gating>

OPENAI_API_KEY=
TAVILY_API_KEY=

# Optional — Yellowstone Geyser gRPC for live GameState updates
GEYSER_URL=
GEYSER_TOKEN=
```

### Yellowstone Geyser (live GameState)

The app streams the `GameState` PDA over **Yellowstone Geyser gRPC** on the server (`src/lib/solana/geyser.ts`) and pushes updates to the browser via **SSE** (`GET /api/game-state/stream`). Admin, PlaceBet capacity, and round status subscribe through `useGameStateStream`.

| Env | Required | Notes |
|---|---|---|
| `GEYSER_URL` | for live stream | gRPC endpoint (e.g. Triton / Helius / local geyser plugin) |
| `GEYSER_TOKEN` | usually | `x-token` for the provider |

**Without `GEYSER_URL`:** the SSE route returns a one-shot RPC snapshot + `fallback`; the client polls RPC every 15s until a stream is available.

**Local geyser plugin:** run a Solana validator with the [yellowstone-grpc](https://github.com/rpcpool/yellowstone-grpc) geyser plugin, point `GEYSER_URL` at that endpoint, leave token empty if none.

**Check:** open `/` or `/admin`, watch the transport hint (`Live · Geyser` vs `Fallback · RPC`). Mutate game state (place bet / admin action) and confirm UI updates without waiting for a 10–15s poll.

Generate an admin keypair (if needed). The repo ignores `admin-wallet.json`:

```bash
solana-keygen new -o admin-wallet.json
# export the secret as base58 for ADMIN_SECRET_KEY
# put the public key into ADMIN_WALLETS / NEXT_PUBLIC_ADMIN_WALLETS
```

## Scripts (`package.json`)

| Script | What it runs |
|---|---|
| `pnpm dev` | Next.js dev server |
| `pnpm build` / `pnpm start` | Production build / serve |
| `pnpm lint` | ESLint |
| `pnpm test` / `pnpm test:watch` | Vitest |
| `pnpm anchor:build` | `anchor build` |
| `pnpm anchor:deploy` | `anchor deploy` |

> Note: `idl:sync` is declared in `package.json` but `scripts/sync-idl.mjs` is not present yet. The IDL used by the app lives under `src/idl/`.

## Deploy program

```bash
solana config set --url devnet
solana airdrop 2
pnpm anchor:build
anchor keys list   # copy program id into declare_id!, Anchor.toml, .env
pnpm anchor:build
pnpm anchor:deploy
```

(`Anchor.toml` provider cluster is `devnet`.)

Then open `/admin` with an allowlisted wallet → **Initialize Game**.

## Run app

```bash
pnpm dev
```

- `/` — place bets, BTC price, round status (respects max-bets limit)
- `/admin` — initialize, set AI prediction, finish/reset round (wallet allowlist gated)

## Deploy to Vercel (readiness)

Next.js apps deploy to Vercel without a custom `vercel.json`. The GitHub repo is public (`AlexanderVTr/beat-ai-solana`); link it in the Vercel dashboard or with the Vercel CLI (`vercel link` / `vercel`) when you are ready — **do not put secrets in git**.

Set these environment variables in the Vercel project (Production + Preview as needed):

| Variable | Public? | Notes |
|---|---|---|
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Yes | e.g. `https://api.devnet.solana.com` |
| `NEXT_PUBLIC_SOLANA_NETWORK` | Yes | e.g. `devnet` |
| `NEXT_PUBLIC_PROGRAM_ID` | Yes | Deployed program id |
| `MAX_BETS_PER_ROUND` | No | Off-chain cap (default `16`) |
| `NEXT_PUBLIC_MAX_BETS_PER_ROUND` | Yes | Same value for PlaceBet UI |
| `ADMIN_WALLETS` | No* | Comma-separated admin public keys (*keys are public data, but keep list intentional) |
| `NEXT_PUBLIC_ADMIN_WALLETS` | Yes | Same list for client UI gating |
| `ADMIN_SECRET_KEY` | **Secret** | Base58 admin keypair — server only |
| `OPENAI_API_KEY` | **Secret** | AI prediction |
| `TAVILY_API_KEY` | **Secret** | Search tool for AI |
| `GEYSER_URL` | No* | Yellowstone gRPC endpoint (*optional; enables live GameState) |
| `GEYSER_TOKEN` | **Secret** | Geyser `x-token` when required by the provider |

Never upload `.env` or `admin-wallet.json`. Use the Vercel dashboard / `vercel env add` instead.

## Program instructions

- `initialize(betting_period, result_delay)`
- `place_bet(predicted_price, bet_index, amount)`
- `set_ai_prediction(ai_prediction)` — authority only
- `finish_round(actual_price)` — pays closest predictors from prize pool (does **not** auto-start the next round)
- `start_round` — admin manually opens the next round after settle
- `reset_round` — resets timers / AI flag
- `set_betting_period` / `set_result_delay` — authority only

PDA seeds:

- Game state: `["game"]`
- Bet: `["bet", round_u64_le, player, bet_index]`
