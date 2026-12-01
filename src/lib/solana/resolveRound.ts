/** Mirrors on-chain resolve_round (programs/btc_betting). */

export interface RoundOutcome {
  aiWon: boolean
  /** Indices into the bets array that receive a payout. */
  payouts: Array<{ index: number; lamports: number }>
}

/**
 * Picks winners among player bets `(amount, predictedPrice)`.
 * AI (if set) competes: strictly closer → AI wins, no player payouts.
 * Ties between AI and best player go to the player(s).
 */
export function resolveRound(
  bets: Array<{ amount: number; predictedPrice: number }>,
  actual: number,
  aiPrediction: number | null,
  distributable: number,
): RoundOutcome {
  if (bets.length === 0) {
    return { aiWon: false, payouts: [] }
  }

  const best = Math.min(...bets.map((b) => Math.abs(b.predictedPrice - actual)))
  if (aiPrediction != null && Math.abs(aiPrediction - actual) < best) {
    return { aiWon: true, payouts: [] }
  }

  const winnerIndexes = bets
    .map((b, i) => ({ i, d: Math.abs(b.predictedPrice - actual) }))
    .filter((x) => x.d === best)
    .map((x) => x.i)

  const total = winnerIndexes.reduce((sum, i) => sum + bets[i].amount, 0)
  if (total === 0) {
    return { aiWon: false, payouts: [] }
  }

  const payouts = winnerIndexes
    .map((index) => ({
      index,
      lamports: Math.floor((distributable * bets[index].amount) / total),
    }))
    .filter((p) => p.lamports > 0)

  return { aiWon: false, payouts }
}
