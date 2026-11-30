'use server'

import { assertAdminWallet } from '@/lib/auth/admin'
import { getAiPrediction } from '@/lib/ai/getAiPrediction'
import { getCurrentBTCPrice } from '@/lib/blockchain/getCurrentBTCPrice'
import {
  finishRoundOnChain,
  initializeGame,
  resetRoundOnChain,
  setAiPredictionOnChain,
  setBettingPeriodOnChain,
  setResultDelayOnChain,
  startRoundOnChain,
} from './admin'
import {
  getGameStatePda,
  isRoundFull,
  MAX_BETS_PER_ROUND,
} from './config'
import { getReadonlyProgram, GameStateAccount } from './program'

const MIN_ONCHAIN_PERIOD_SECS = 60

function getRoundTiming(state: GameStateAccount) {
  const start = Number(state.currentRoundStart)
  const bettingPeriod = Number(state.bettingPeriod)
  const resultDelay = Number(state.resultDelay)
  const bettingEnd = start + bettingPeriod
  const resultTime = bettingEnd + resultDelay
  const now = Math.floor(Date.now() / 1000)

  return {
    start,
    bettingPeriod,
    resultDelay,
    bettingEnd,
    resultTime,
    now,
    canFinish: now >= resultTime,
    secondsUntilReady: Math.max(0, resultTime - now),
  }
}

/** Server-side round capacity check (off-chain max bets). */
export async function getRoundBetCapacityAction() {
  const program = getReadonlyProgram()
  const [pda] = getGameStatePda()
  const state = (await program.account.gameState.fetch(pda)) as GameStateAccount
  const totalBets = Number(state.totalBets)

  return {
    totalBets,
    maxBets: MAX_BETS_PER_ROUND,
    isFull: isRoundFull(totalBets),
  }
}

/** Rejects bet submission when the current round is already at capacity. */
export async function assertCanPlaceBetAction() {
  const capacity = await getRoundBetCapacityAction()

  if (capacity.isFull) {
    throw new Error(
      `This round is full (${capacity.maxBets}/${capacity.maxBets} bets). Try the next round.`,
    )
  }

  return capacity
}

export async function setAiPredictionAction(walletAddress: string) {
  assertAdminWallet(walletAddress)

  try {
    const aiPrediction = await getAiPrediction()
    const transactionHash = await setAiPredictionOnChain(aiPrediction)

    return {
      success: true as const,
      aiPrediction,
      transactionHash,
    }
  } catch (error) {
    // Return a structured failure so the admin UI never spins forever on
    // opaque Next.js server-action error wrappers.
    return {
      success: false as const,
      error:
        error instanceof Error ? error.message : 'AI prediction action failed',
    }
  }
}

export async function finishRoundAction(
  walletAddress: string,
  actualPrice?: number,
) {
  assertAdminWallet(walletAddress)

  try {
    const program = getReadonlyProgram()
    const [pda] = getGameStatePda()
    const state = (await program.account.gameState.fetch(
      pda,
    )) as GameStateAccount
    const timing = getRoundTiming(state)

    if (!timing.canFinish) {
      const readyAt = new Date(timing.resultTime * 1000).toISOString()
      const hours = (timing.secondsUntilReady / 3600).toFixed(1)
      return {
        success: false as const,
        error: `ResultNotReady: finish is allowed after ${readyAt} (~${hours}h). Initialize used bettingPeriod=${timing.bettingPeriod}s + resultDelay=${timing.resultDelay}s. Use "Open Finish Window" for testing, then Finish Round again.`,
        timing,
      }
    }

    // Actual settlement price comes from CoinGecko (or override) — not the AI prediction.
    // AI prediction is only used on-chain as a competing price in resolve_round.
    const price = actualPrice ?? Math.round(await getCurrentBTCPrice())
    const transactionHash = await finishRoundOnChain(price)

    return {
      success: true as const,
      actualPrice: price,
      transactionHash,
    }
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error ? error.message : 'Finish round action failed',
    }
  }
}

/** Shorten on-chain windows to the program minimum so Finish Round can run in testing. */
export async function openFinishWindowAction(walletAddress: string) {
  assertAdminWallet(walletAddress)

  try {
    const bettingTx = await setBettingPeriodOnChain(MIN_ONCHAIN_PERIOD_SECS)
    const delayTx = await setResultDelayOnChain(MIN_ONCHAIN_PERIOD_SECS)

    return {
      success: true as const,
      bettingPeriod: MIN_ONCHAIN_PERIOD_SECS,
      resultDelay: MIN_ONCHAIN_PERIOD_SECS,
      bettingTx,
      delayTx,
      note: 'Timing shortened to 60s/60s from round start. If the round started >2 minutes ago, Finish Round should succeed now.',
    }
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : 'Failed to open finish window',
    }
  }
}

export async function resetRoundAction(walletAddress: string) {
  assertAdminWallet(walletAddress)

  const transactionHash = await resetRoundOnChain()

  return {
    success: true,
    transactionHash,
  }
}

export async function startRoundAction(walletAddress: string) {
  assertAdminWallet(walletAddress)

  try {
    const transactionHash = await startRoundOnChain()
    return {
      success: true as const,
      transactionHash,
    }
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error ? error.message : 'Start round action failed',
    }
  }
}

export async function initializeGameAction(
  walletAddress: string,
  bettingPeriod = 86400,
  resultDelay = 3600,
) {
  assertAdminWallet(walletAddress)

  if (
    !Number.isInteger(bettingPeriod) ||
    !Number.isInteger(resultDelay) ||
    bettingPeriod <= 0 ||
    resultDelay <= 0
  ) {
    return {
      success: false,
      error: 'Betting window and result delay must be positive integers.',
    }
  }

  if (bettingPeriod < MIN_ONCHAIN_PERIOD_SECS) {
    return {
      success: false,
      error: `Betting window must be at least ${MIN_ONCHAIN_PERIOD_SECS} seconds.`,
    }
  }

  if (resultDelay < MIN_ONCHAIN_PERIOD_SECS) {
    return {
      success: false,
      error: `Result delay must be at least ${MIN_ONCHAIN_PERIOD_SECS} seconds.`,
    }
  }

  const transactionHash = await initializeGame(bettingPeriod, resultDelay)

  return {
    success: true,
    transactionHash,
  }
}
