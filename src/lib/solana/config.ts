import {
  Connection,
  PublicKey,
  clusterApiUrl,
  Cluster,
} from '@solana/web3.js'

export const SOLANA_NETWORK = (process.env.NEXT_PUBLIC_SOLANA_NETWORK ||
  'devnet') as Cluster

export const SOLANA_RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl(SOLANA_NETWORK)

export const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID ||
    'A2qZcwA27WLJNGBHPtq1XM2dNy8TvSV3PK7oLjcxoDV8',
)

export const MIN_BET_SOL = 0.1
export const LAMPORTS_PER_SOL = 1_000_000_000

/**
 * Off-chain cap only — not enforced by the Solana program.
 * Prefer MAX_BETS_PER_ROUND on the server; NEXT_PUBLIC_ for client UI.
 */
export const MAX_BETS_PER_ROUND = Number(
  process.env.MAX_BETS_PER_ROUND ??
    process.env.NEXT_PUBLIC_MAX_BETS_PER_ROUND ??
    16,
)

export function isRoundFull(totalBets: number): boolean {
  return totalBets >= MAX_BETS_PER_ROUND
}

export function getGameStatePda(programId: PublicKey = PROGRAM_ID) {
  return PublicKey.findProgramAddressSync([Buffer.from('game')], programId)
}

function u64ToLittleEndianBytes(value: bigint | number): Uint8Array {
  // Browser Buffer polyfills often lack writeBigUInt64LE — use DataView instead.
  const bytes = new Uint8Array(8)
  new DataView(bytes.buffer).setBigUint64(0, BigInt(value), true)
  return bytes
}

export function getBetPda(
  roundNumber: bigint | number,
  player: PublicKey,
  betIndex: number,
  programId: PublicKey = PROGRAM_ID,
) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from('bet'),
      u64ToLittleEndianBytes(roundNumber),
      player.toBuffer(),
      Buffer.from([betIndex]),
    ],
    programId,
  )
}

/**
 * On-chain bet PDAs include bet_index so one wallet can place multiple bets.
 * PlaceBet must pick a free index — reusing an existing PDA fails `init`.
 */
export async function findNextBetIndex(
  connection: Connection,
  roundNumber: bigint | number,
  player: PublicKey,
  maxIndex: number = MAX_BETS_PER_ROUND,
  programId: PublicKey = PROGRAM_ID,
): Promise<number> {
  for (let betIndex = 0; betIndex < maxIndex; betIndex += 1) {
    const [pda] = getBetPda(roundNumber, player, betIndex, programId)
    const existing = await connection.getAccountInfo(pda, 'confirmed')
    if (!existing) return betIndex
  }

  throw new Error(
    `No free bet slots left for this wallet in the round (0–${maxIndex - 1}).`,
  )
}
