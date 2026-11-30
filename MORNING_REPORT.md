# Morning report — 30 Nov 2026

## Done overnight

### 1. Manual round start (on-chain + admin)
- `finish_round` no longer auto-increments / starts the next round.
- Added `start_round` instruction (admin-only): requires finish window reached + `total_bets == 0`, then increments round and resets timers (keeps prize-pool carry-over).
- IDL updated (`start_round`, error `RoundNotSettled`).
- Admin UI: **Start Round** button; Finish disabled when there are no open bets; status shows “Settled”.

### 2. Yellowstone Geyser GameState streaming
- Dep: `@triton-one/yellowstone-grpc`.
- `src/lib/solana/geyser.ts` — server gRPC subscribe to GameState PDA (`GEYSER_URL` / `GEYSER_TOKEN`).
- `GET /api/game-state/stream` — SSE bridge to the browser.
- `useGameStateStream` — used by AdminPanel, GetRoundDates, PlaceBet (replaces 10s/15s polling).
- Fallback: if Geyser is unset or the stream drops → one-shot RPC fetch + 15s poll + reconnect.
- Docs: `.env.example` + README section.

### 3. Devnet deploy + git
- Program rebuilt and **deployed** to Devnet.
  - Program ID: `A2qZcwA27WLJNGBHPtq1XM2dNy8TvSV3PK7oLjcxoDV8`
  - Deploy signature: `37g6ZaFRZkfi82az5izUc17jPNkKuw29VkjYQgKUxXjj9p6Qz4Mj5RHqwJWaauYxhwdtk5Esp8wPgS3KWpUEgtuJ`
- On-chain IDL upgraded at `93v6w3Xvt6qD7boRhjHfK8gdH6MpQ2QdUBSWgMqhpecD`.
- Pushed commit `328a7e9` — *Add Geyser GameState streaming and manual start_round.* → `origin/main`.

## How to verify in the morning
1. `pnpm install && pnpm dev`
2. Without Geyser env: `/admin` should show **Fallback · RPC** and still update (15s).
3. With `GEYSER_URL` (+ token): expect **Live · Geyser**; place a bet / admin action → UI updates without waiting for poll.
4. After Finish Round: Start Round should enable; next bets use the new round.

## Still optional / not done
- Vercel production deploy (only readiness checklist earlier).
- Anchor bankrun integration test file under `tests/` still not written.
- Live Geyser verification needs a real endpoint in `.env` (Triton/Helius/local plugin).

## Files touched (high level)
- Created: `geyser.ts`, `useGameStateStream.ts`, `gameStateSnapshot.ts`, `app/api/game-state/stream/route.ts`
- Updated: `lib.rs`, IDL, AdminPanel, PlaceBet, GetRoundDates, actions/admin, README, `.env.example`, `next.config.ts`, package.json
