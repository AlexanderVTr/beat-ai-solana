/**
 * Server-only Yellowstone Geyser gRPC client for GameState PDA updates.
 * Do not import this module from client components — use the SSE route instead.
 */
import Client, {
  CommitmentLevel,
  type SubscribeUpdate,
} from '@triton-one/yellowstone-grpc'
import { BorshAccountsCoder } from '@coral-xyz/anchor'
import idl from '@/idl/btc_betting.json'
import type { BtcBetting } from '@/idl/btc_betting'
import { getGameStatePda } from './config'
import { getReadonlyProgram, type GameStateAccount } from './program'
import {
  emptyGameStateSnapshot,
  gameStateToSnapshot,
  type GameStateSnapshot,
} from './gameStateSnapshot'

export type GameStateListener = (snapshot: GameStateSnapshot) => void

function getGeyserConfig() {
  const url = process.env.GEYSER_URL?.trim()
  const token = process.env.GEYSER_TOKEN?.trim() || undefined
  return { url, token, enabled: Boolean(url) }
}

export function isGeyserConfigured(): boolean {
  return getGeyserConfig().enabled
}

/** One-shot RPC fetch used for SSE bootstrap and client fallback. */
export async function fetchGameStateSnapshot(): Promise<GameStateSnapshot> {
  try {
    const program = getReadonlyProgram()
    const [pda] = getGameStatePda()
    const state = (await program.account.gameState.fetch(
      pda,
    )) as GameStateAccount
    return { ...gameStateToSnapshot(state), source: 'rpc' }
  } catch {
    return { ...emptyGameStateSnapshot(), source: 'rpc' }
  }
}

function decodeGameStateAccountData(data: Buffer | Uint8Array): GameStateAccount {
  const coder = new BorshAccountsCoder(idl as BtcBetting)
  return coder.decode('gameState', Buffer.from(data)) as GameStateAccount
}

function toBuffer(value: Uint8Array | Buffer | string | undefined): Buffer | null {
  if (!value) return null
  if (Buffer.isBuffer(value)) return value
  if (value instanceof Uint8Array) return Buffer.from(value)
  if (typeof value === 'string') return Buffer.from(value, 'base64')
  return null
}

/**
 * Subscribe to GameState PDA updates via Yellowstone gRPC.
 * Returns an unsubscribe function. Throws if GEYSER_URL is not set.
 */
export async function subscribeGameState(
  onUpdate: GameStateListener,
  onError?: (error: unknown) => void,
): Promise<() => void> {
  const { url, token } = getGeyserConfig()
  if (!url) {
    throw new Error('GEYSER_URL is not set')
  }

  const [pda] = getGameStatePda()
  const client = new Client(url, token, {
    grpcMaxDecodingMessageSize: 64 * 1024 * 1024,
  })

  await client.connect()

  const request = {
    accounts: {
      gameState: {
        account: [pda.toBase58()],
        owner: [],
        filters: [],
      },
    },
    slots: {},
    transactions: {},
    transactionsStatus: {},
    blocks: {},
    blocksMeta: {},
    blockFooter: {},
    entry: {},
    accountsDataSlice: [],
    commitment: CommitmentLevel.CONFIRMED,
  }

  const stream = await client.subscribe(request)
  let closed = false

  const handleData = (update: SubscribeUpdate) => {
    if (closed) return
    const accountUpdate = update.account?.account
    if (!accountUpdate?.data) return

    const data = toBuffer(accountUpdate.data as Uint8Array | Buffer | string)
    if (!data || data.length < 8) return

    try {
      const state = decodeGameStateAccountData(data)
      onUpdate({ ...gameStateToSnapshot(state), source: 'geyser' })
    } catch (error) {
      onError?.(error)
    }
  }

  stream.on('data', handleData)
  stream.on('error', (error: unknown) => {
    if (!closed) onError?.(error)
  })

  return () => {
    closed = true
    try {
      stream.removeListener('data', handleData)
      stream.end()
    } catch {
      // ignore teardown errors
    }
  }
}
