import { BorshAccountsCoder, BorshCoder, EventParser } from '@coral-xyz/anchor'
import { Connection, PublicKey } from '@solana/web3.js'
import BN from 'bn.js'
import idl from '@/idl/btc_betting.json'
import type { BtcBetting } from '@/idl/btc_betting'
import {
  getGameStatePda,
  LAMPORTS_PER_SOL,
  PROGRAM_ID,
  SOLANA_NETWORK,
  SOLANA_RPC_URL,
} from './config'
import { resolveRound } from './resolveRound'
import type { RoundHistoryBet, RoundHistoryEntry } from './roundHistoryTypes'

export type { RoundHistoryBet, RoundHistoryEntry } from './roundHistoryTypes'
export { formatWinnerCell, shortWallet } from './roundHistoryTypes'

const FEE_BPS = 200
const BET_ACCOUNT_SIZE = 8 + 32 + 8 + 8 + 8 + 1
const CACHE_TTL_MS = 60_000
const TX_CHUNK_SIZE = 5
const CHUNK_PAUSE_MS = 350

interface CacheEntry {
  expiresAt: number
  rounds: RoundHistoryEntry[]
}

let cache: CacheEntry | null = null
let inFlight: Promise<RoundHistoryEntry[]> | null = null

function explorerTxUrl(signature: string): string {
  const cluster =
    SOLANA_NETWORK === 'mainnet-beta' ? '' : `?cluster=${SOLANA_NETWORK}`
  return `https://explorer.solana.com/tx/${signature}${cluster}`
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function toU64Number(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'bigint') return Number(value)
  if (BN.isBN(value)) {
    try {
      return value.toNumber()
    } catch {
      return Number(value.toString(10))
    }
  }
  if (typeof value === 'string') {
    if (/^[0-9]+$/.test(value)) return Number(value)
    if (/^[0-9a-fA-F]+$/.test(value)) return parseInt(value, 16)
  }
  if (
    value &&
    typeof value === 'object' &&
    'toString' in value &&
    typeof (value as { toString: () => string }).toString === 'function'
  ) {
    const raw = (value as { toString: (base?: number) => string }).toString(10)
    if (/^[0-9]+$/.test(raw)) return Number(raw)
  }
  return 0
}

interface DecodedBet {
  player: PublicKey
  amount: number
  predictedPrice: number
  round: number
}

function decodeBetAccount(
  coder: BorshAccountsCoder,
  data: Buffer,
): DecodedBet | null {
  for (const name of ['bet', 'Bet'] as const) {
    try {
      const bet = coder.decode(name, data) as {
        player: PublicKey
        amount: unknown
        predictedPrice?: unknown
        predicted_price?: unknown
        round: unknown
      }
      return {
        player: bet.player,
        amount: toU64Number(bet.amount),
        predictedPrice: toU64Number(bet.predictedPrice ?? bet.predicted_price),
        round: toU64Number(bet.round),
      }
    } catch {
      // try next account name casing
    }
  }
  return null
}

function winnersFromBalanceDeltas(
  accountKeys: PublicKey[],
  preBalances: number[],
  postBalances: number[],
  gamePda: PublicKey,
  feeLamports: number,
  uniqueBets: DecodedBet[],
): RoundHistoryEntry['winners'] {
  const deltas: Array<{ wallet: string; lamports: number }> = []
  for (let ki = 0; ki < accountKeys.length; ki += 1) {
    const delta = postBalances[ki] - preBalances[ki]
    if (delta <= 0) continue
    const key = accountKeys[ki]
    if (key.equals(gamePda)) continue
    deltas.push({ wallet: key.toBase58(), lamports: delta })
  }
  deltas.sort((a, b) => b.lamports - a.lamports)
  return deltas
    .filter((d) => d.lamports !== feeLamports)
    .slice(0, 8)
    .map((d) => {
      const bet = uniqueBets.find((b) => b.player.toBase58() === d.wallet)
      return {
        wallet: d.wallet,
        predictedPrice: bet?.predictedPrice ?? 0,
        payoutSol: d.lamports / LAMPORTS_PER_SOL,
        stakeSol: bet ? bet.amount / LAMPORTS_PER_SOL : 0,
      }
    })
}

async function loadRoundHistory(options?: {
  limit?: number
  connection?: Connection
}): Promise<RoundHistoryEntry[]> {
  const limit = Math.min(Math.max(options?.limit ?? 8, 1), 15)
  const connection =
    options?.connection ?? new Connection(SOLANA_RPC_URL, 'confirmed')
  const [gamePda] = getGameStatePda()
  const coder = new BorshCoder(idl as BtcBetting)
  const accountsCoder = new BorshAccountsCoder(idl as BtcBetting)
  const parser = new EventParser(PROGRAM_ID, coder)

  // Scan a small window only — public RPCs throttle getTransaction hard.
  const scanLimit = Math.min(Math.max(limit * 3, 12), 24)
  const signatures = await connection.getSignaturesForAddress(gamePda, {
    limit: scanLimit,
  })

  const entries: RoundHistoryEntry[] = []
  const seenRounds = new Set<number>()

  for (let offset = 0; offset < signatures.length; offset += TX_CHUNK_SIZE) {
    if (entries.length >= limit) break

    const chunk = signatures.slice(offset, offset + TX_CHUNK_SIZE)
    let txs: Array<Awaited<ReturnType<Connection['getTransaction']>> | null> =
      []
    try {
      txs = await connection.getTransactions(
        chunk.map((s) => s.signature),
        { maxSupportedTransactionVersion: 0, commitment: 'confirmed' },
      )
    } catch {
      // Fallback: one-by-one with pause if batch is rejected (429).
      txs = []
      for (const info of chunk) {
        try {
          txs.push(
            await connection.getTransaction(info.signature, {
              maxSupportedTransactionVersion: 0,
              commitment: 'confirmed',
            }),
          )
        } catch {
          txs.push(null)
        }
        await sleep(CHUNK_PAUSE_MS)
      }
    }

    for (let i = 0; i < chunk.length; i += 1) {
      if (entries.length >= limit) break
      const info = chunk[i]
      const tx = txs[i]
      if (info.err || !tx?.meta?.logMessages) continue

      const logs = tx.meta.logMessages
      const events = [...parser.parseLogs(logs)]
      const resolved = events.find(
        (e) => e.name === 'RoundResolved' || e.name === 'roundResolved',
      )
      if (!resolved) continue

      const data = resolved.data as Record<string, unknown>
      const roundNumber = toU64Number(data.roundNumber ?? data.round_number)
      const actualPrice = toU64Number(data.actualPrice ?? data.actual_price)
      const prizePoolLamports = toU64Number(
        data.totalPrizePool ?? data.total_prize_pool,
      )
      if (roundNumber <= 0 || seenRounds.has(roundNumber)) continue
      seenRounds.add(roundNumber)

      const aiWon = logs.some((l) => /AI prediction was closest/i.test(l))
      const feeLamports = Math.floor((prizePoolLamports * FEE_BPS) / 10_000)
      const distributableLamports = prizePoolLamports - feeLamports

      const message = tx.transaction.message
      const accountKeys = message
        .getAccountKeys({
          accountKeysFromLookups: tx.meta.loadedAddresses,
        })
        .keySegments()
        .flat()

      let uniqueBets: DecodedBet[] = []
      // Skip extra account fetches for AI-won rounds — landing/admin still work.
      if (!aiWon) {
        try {
          const accountInfos =
            await connection.getMultipleAccountsInfo(accountKeys)
          const bets: DecodedBet[] = []
          for (let ai = 0; ai < accountKeys.length; ai += 1) {
            const acc = accountInfos[ai]
            if (!acc) continue
            if (!acc.owner.equals(PROGRAM_ID)) continue
            if (acc.data.length < BET_ACCOUNT_SIZE) continue
            if (accountKeys[ai].equals(gamePda)) continue
            const decoded = decodeBetAccount(
              accountsCoder,
              Buffer.from(acc.data),
            )
            if (!decoded) continue
            if (decoded.round !== roundNumber) continue
            bets.push(decoded)
          }
          const seenBet = new Set<string>()
          for (const bet of bets) {
            const key = `${bet.player.toBase58()}:${bet.predictedPrice}:${bet.amount}`
            if (seenBet.has(key)) continue
            seenBet.add(key)
            uniqueBets.push(bet)
          }
        } catch {
          uniqueBets = []
        }
      }

      const outcome = resolveRound(
        uniqueBets.map((b) => ({
          amount: b.amount,
          predictedPrice: b.predictedPrice,
        })),
        actualPrice,
        null,
        distributableLamports,
      )

      let winners = aiWon
        ? []
        : outcome.payouts.map((p) => {
            const bet = uniqueBets[p.index]
            return {
              wallet: bet.player.toBase58(),
              predictedPrice: bet.predictedPrice,
              payoutSol: p.lamports / LAMPORTS_PER_SOL,
              stakeSol: bet.amount / LAMPORTS_PER_SOL,
            }
          })

      if (
        !aiWon &&
        winners.length === 0 &&
        tx.meta.preBalances &&
        tx.meta.postBalances
      ) {
        winners = winnersFromBalanceDeltas(
          accountKeys,
          tx.meta.preBalances,
          tx.meta.postBalances,
          gamePda,
          feeLamports,
          uniqueBets,
        )
      }

      const betRows: RoundHistoryBet[] = uniqueBets.map((bet) => {
        const win = winners.find((w) => w.wallet === bet.player.toBase58())
        return {
          wallet: bet.player.toBase58(),
          stakeSol: bet.amount / LAMPORTS_PER_SOL,
          predictedPrice: bet.predictedPrice,
          payoutSol: win?.payoutSol ?? 0,
          won: Boolean(win),
        }
      })

      entries.push({
        roundNumber,
        actualPrice,
        prizePoolSol: prizePoolLamports / LAMPORTS_PER_SOL,
        feeSol: feeLamports / LAMPORTS_PER_SOL,
        distributableSol: distributableLamports / LAMPORTS_PER_SOL,
        aiWon,
        aiPrediction: null,
        winners,
        bets: betRows,
        signature: info.signature,
        explorerUrl: explorerTxUrl(info.signature),
        blockTime: info.blockTime ?? null,
        settledAtLabel: info.blockTime
          ? new Date(info.blockTime * 1000).toLocaleString()
          : null,
      })
    }

    if (offset + TX_CHUNK_SIZE < signatures.length && entries.length < limit) {
      await sleep(CHUNK_PAUSE_MS)
    }
  }

  entries.sort((a, b) => b.roundNumber - a.roundNumber)
  return entries
}

/**
 * Reconstruct settled-round history from GameState PDA signatures.
 * Cached + single-flight to avoid 429s on public Solana RPCs.
 */
export async function fetchRoundHistory(options?: {
  limit?: number
  connection?: Connection
  bypassCache?: boolean
}): Promise<RoundHistoryEntry[]> {
  const limit = Math.min(Math.max(options?.limit ?? 8, 1), 15)

  if (!options?.bypassCache && cache && cache.expiresAt > Date.now()) {
    return cache.rounds.slice(0, limit)
  }

  if (inFlight) {
    const rounds = await inFlight
    return rounds.slice(0, limit)
  }

  inFlight = loadRoundHistory({ ...options, limit: Math.max(limit, 8) })
    .then((rounds) => {
      cache = { rounds, expiresAt: Date.now() + CACHE_TTL_MS }
      return rounds
    })
    .finally(() => {
      inFlight = null
    })

  const rounds = await inFlight
  return rounds.slice(0, limit)
}
