export interface RoundHistoryBet {
  wallet: string
  stakeSol: number
  predictedPrice: number
  payoutSol: number
  won: boolean
}

export interface RoundHistoryEntry {
  roundNumber: number
  actualPrice: number
  prizePoolSol: number
  feeSol: number
  distributableSol: number
  aiWon: boolean
  aiPrediction: number | null
  winners: Array<{
    wallet: string
    predictedPrice: number
    payoutSol: number
    stakeSol: number
  }>
  bets: RoundHistoryBet[]
  signature: string
  explorerUrl: string
  blockTime: number | null
  settledAtLabel: string | null
}

export function shortWallet(address: string): string {
  if (address.length <= 10) return address
  return `${address.slice(0, 4)}…${address.slice(-4)}`
}

export function formatWinnerCell(entry: RoundHistoryEntry): string {
  if (entry.aiWon) return 'AI'
  if (entry.winners.length === 0) return '—'
  if (entry.winners.length === 1) return shortWallet(entry.winners[0].wallet)
  return entry.winners.map((w) => shortWallet(w.wallet)).join(', ')
}
