import { PublicKey, clusterApiUrl, Cluster } from '@solana/web3.js'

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

export function getBetPda(
  roundNumber: bigint | number,
  player: PublicKey,
  betIndex: number,
  programId: PublicKey = PROGRAM_ID,
) {
  const roundBuf = Buffer.alloc(8)
  roundBuf.writeBigUInt64LE(BigInt(roundNumber))

  return PublicKey.findProgramAddressSync(
    [Buffer.from('bet'), roundBuf, player.toBuffer(), Buffer.from([betIndex])],
    programId,
  )
}
