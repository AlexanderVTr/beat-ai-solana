import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.MAX_BETS_PER_ROUND = '16'
})

vi.mock('@/lib/ai/getAiPrediction', () => ({
  getAiPrediction: vi.fn(),
}))

vi.mock('@/lib/blockchain/getCurrentBTCPrice', () => ({
  getCurrentBTCPrice: vi.fn(),
}))

vi.mock('@/lib/auth/admin', () => ({
  assertAdminWallet: vi.fn(),
}))

vi.mock('./admin', () => ({
  finishRoundOnChain: vi.fn(),
  initializeGame: vi.fn(),
  resetRoundOnChain: vi.fn(),
  setAiPredictionOnChain: vi.fn(),
  startRoundOnChain: vi.fn(),
}))

vi.mock('./program', () => ({
  getReadonlyProgram: vi.fn(),
}))

import { isRoundFull, MAX_BETS_PER_ROUND } from './config'
import {
  assertCanPlaceBetAction,
  getRoundBetCapacityAction,
} from './actions'
import { getReadonlyProgram } from './program'

function mockGameStateTotalBets(totalBets: number) {
  vi.mocked(getReadonlyProgram).mockReturnValue({
    account: {
      gameState: {
        fetch: vi.fn().mockResolvedValue({ totalBets }),
      },
    },
  } as never)
}

describe('isRoundFull / MAX_BETS_PER_ROUND', () => {
  it('uses MAX_BETS_PER_ROUND from env (16)', () => {
    expect(MAX_BETS_PER_ROUND).toBe(16)
  })

  it('accepts bets when under the limit', () => {
    expect(isRoundFull(0)).toBe(false)
    expect(isRoundFull(15)).toBe(false)
  })

  it('marks the round full at and above the limit', () => {
    expect(isRoundFull(16)).toBe(true)
    expect(isRoundFull(20)).toBe(true)
  })
})

describe('getRoundBetCapacityAction / assertCanPlaceBetAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reports capacity from gameState.totalBets when under the limit', async () => {
    mockGameStateTotalBets(10)

    await expect(getRoundBetCapacityAction()).resolves.toEqual({
      totalBets: 10,
      maxBets: 16,
      isFull: false,
    })
  })

  it('allows bet submission when under the limit', async () => {
    mockGameStateTotalBets(15)

    await expect(assertCanPlaceBetAction()).resolves.toEqual({
      totalBets: 15,
      maxBets: 16,
      isFull: false,
    })
  })

  it('rejects bet submission when the round is full', async () => {
    mockGameStateTotalBets(16)

    await expect(assertCanPlaceBetAction()).rejects.toThrow(
      /This round is full \(16\/16 bets\)/,
    )
  })

  it('rejects when totalBets is above the limit', async () => {
    mockGameStateTotalBets(20)

    await expect(assertCanPlaceBetAction()).rejects.toThrow(/This round is full/)
  })
})
