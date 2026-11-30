import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  aiPredictionSchema,
  parseAiPrediction,
} from './getAiPrediction'
import * as getCurrentBTCPriceModule from '@/lib/blockchain/getCurrentBTCPrice'

describe('aiPredictionSchema', () => {
  it('accepts a full valid response', () => {
    const result = aiPredictionSchema.safeParse({
      price: 97_250.5,
      confidence: 72,
      factors: ['ETF inflows', 'funding rates'],
    })
    expect(result.success).toBe(true)
  })

  it('accepts empty factors array', () => {
    const result = aiPredictionSchema.safeParse({
      price: 95_000,
      confidence: 50,
      factors: [],
    })
    expect(result.success).toBe(true)
  })

  it('rejects missing price', () => {
    const result = aiPredictionSchema.safeParse({
      confidence: 50,
      factors: [],
    })
    expect(result.success).toBe(false)
  })

  it('rejects missing confidence (strict required fields)', () => {
    const result = aiPredictionSchema.safeParse({
      price: 95_000,
      factors: [],
    })
    expect(result.success).toBe(false)
  })

  it('rejects non-numeric price', () => {
    const result = aiPredictionSchema.safeParse({
      price: '95000',
      confidence: 50,
      factors: [],
    })
    expect(result.success).toBe(false)
  })

  it('rejects wrong format / unrelated shape', () => {
    const result = aiPredictionSchema.safeParse({
      prediction: 95_000,
      text: 'BTC will go up',
    })
    expect(result.success).toBe(false)
  })

  it('rejects confidence out of range', () => {
    expect(
      aiPredictionSchema.safeParse({
        price: 90_000,
        confidence: 120,
        factors: [],
      }).success,
    ).toBe(false)
  })
})

describe('parseAiPrediction', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns a rounded price for valid payloads', () => {
    expect(
      parseAiPrediction({
        price: 95_000.4,
        confidence: 50,
        factors: [],
      }),
    ).toBe(95_000)
    expect(
      parseAiPrediction({
        price: 95_000.6,
        confidence: 80,
        factors: ['momentum'],
      }),
    ).toBe(95_001)
  })

  it('throws when price is not positive', () => {
    expect(() =>
      parseAiPrediction({
        price: 0,
        confidence: 50,
        factors: [],
      }),
    ).toThrow(/price must be positive/)
  })

  it('throws an explicit error for malformed payloads', () => {
    expect(() => parseAiPrediction({ price: 'not-a-number' })).toThrow(
      /AI prediction failed: invalid response shape/,
    )
    expect(() => parseAiPrediction({})).toThrow(
      /AI prediction failed: invalid response shape/,
    )
    expect(() => parseAiPrediction(null)).toThrow(
      /AI prediction failed: invalid response shape/,
    )
  })

  it('does not fall back to CoinGecko on validation failure', () => {
    const coingeckoSpy = vi
      .spyOn(getCurrentBTCPriceModule, 'getCurrentBTCPrice')
      .mockResolvedValue(88_888)

    expect(() => parseAiPrediction({ price: 'bad' })).toThrow(
      /AI prediction failed/,
    )
    expect(coingeckoSpy).not.toHaveBeenCalled()
  })
})
