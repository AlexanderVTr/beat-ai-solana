'use server'

import { assertAdminWallet } from '@/lib/auth/admin'
import { getAiPrediction } from '@/lib/ai/getAiPrediction'
import { getCurrentBTCPrice } from '@/lib/blockchain/getCurrentBTCPrice'
import {
  finishRoundOnChain,
  initializeGame,
  resetRoundOnChain,
  setAiPredictionOnChain,
} from './admin'
import {
  getGameStatePda,
  isRoundFull,
  MAX_BETS_PER_ROUND,
} from './config'
import { getReadonlyProgram, GameStateAccount } from './program'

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

  const aiPrediction = await getAiPrediction()
  const transactionHash = await setAiPredictionOnChain(aiPrediction)

  return {
    success: true,
    aiPrediction,
    transactionHash,
  }
}

export async function finishRoundAction(
  walletAddress: string,
  actualPrice?: number,
) {
  assertAdminWallet(walletAddress)

  const price = actualPrice ?? Math.round(await getCurrentBTCPrice())
  const transactionHash = await finishRoundOnChain(price)

  return {
    success: true,
    actualPrice: price,
    transactionHash,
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

export async function initializeGameAction(
  walletAddress: string,
  bettingPeriod = 86400,
  resultDelay = 3600,
) {
  assertAdminWallet(walletAddress)

  const transactionHash = await initializeGame(bettingPeriod, resultDelay)

  return {
    success: true,
    transactionHash,
  }
}
