import { describe, expect, it } from 'vitest'
import { resolveRound } from './resolveRound'

const SOL = 1_000_000_000

describe('resolveRound', () => {
  it('pays the closer player the full distributable pot', () => {
    const r = resolveRound(
      [
        { amount: SOL, predictedPrice: 100_500 },
        { amount: SOL, predictedPrice: 99_000 },
      ],
      100_000,
      101_000,
      1_960_000_000,
    )
    expect(r.aiWon).toBe(false)
    expect(r.payouts).toEqual([{ index: 0, lamports: 1_960_000_000 }])
  })

  it('marks AI win when AI is strictly closer', () => {
    const r = resolveRound(
      [
        { amount: SOL, predictedPrice: 100_500 },
        { amount: SOL, predictedPrice: 99_000 },
      ],
      100_000,
      100_100,
      1_960_000_000,
    )
    expect(r).toEqual({ aiWon: true, payouts: [] })
  })
})
