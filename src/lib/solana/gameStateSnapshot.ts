import { LAMPORTS_PER_SOL } from './config'
import type { GameStateAccount } from './program'

export type RoundPhase = 'BETTING_OPEN' | 'WAITING_RESULT' | 'READY_TO_FINISH'

/** JSON-safe snapshot of on-chain GameState for UI + SSE. */
export interface GameStateSnapshot {
  exists: boolean
  phase: RoundPhase | null
  roundNumber: number
  totalBets: number
  maxBets?: number
  isFull?: boolean
  prizePoolSol: string
  aiPredictionSet: boolean
  /** On-chain AI BTC price prediction (USD), when set. */
  aiPrediction: number | null
  bettingPeriod: number
  resultDelay: number
  bettingEnd: number
  resultTime: number
  secondsUntilBettingEnd: number
  secondsUntilFinish: number
  /** Locale-formatted timestamps for status panels */
  startTimeLabel?: string
  endTimeLabel?: string
  resultTimeLabel?: string
  source?: 'geyser' | 'rpc' | 'fallback'
}

export function emptyGameStateSnapshot(): GameStateSnapshot {
  return {
    exists: false,
    phase: null,
    roundNumber: 0,
    totalBets: 0,
    prizePoolSol: '0.0000',
    aiPredictionSet: false,
    aiPrediction: null,
    bettingPeriod: 0,
    resultDelay: 0,
    bettingEnd: 0,
    resultTime: 0,
    secondsUntilBettingEnd: 0,
    secondsUntilFinish: 0,
  }
}

export function gameStateToSnapshot(
  state: GameStateAccount,
  nowSecs: number = Math.floor(Date.now() / 1000),
): GameStateSnapshot {
  const start = Number(state.currentRoundStart)
  const bettingPeriod = Number(state.bettingPeriod)
  const resultDelay = Number(state.resultDelay)
  const bettingEnd = start + bettingPeriod
  const resultTime = bettingEnd + resultDelay

  let phase: RoundPhase
  if (nowSecs < bettingEnd) phase = 'BETTING_OPEN'
  else if (nowSecs < resultTime) phase = 'WAITING_RESULT'
  else phase = 'READY_TO_FINISH'

  return {
    exists: true,
    phase,
    roundNumber: Number(state.roundNumber),
    totalBets: Number(state.totalBets),
    prizePoolSol: (Number(state.prizePool) / LAMPORTS_PER_SOL).toFixed(4),
    aiPredictionSet: Boolean(state.aiPredictionSet),
    aiPrediction: state.aiPredictionSet
      ? Number(state.aiPrediction)
      : null,
    bettingPeriod,
    resultDelay,
    bettingEnd,
    resultTime,
    secondsUntilBettingEnd: Math.max(0, bettingEnd - nowSecs),
    secondsUntilFinish: Math.max(0, resultTime - nowSecs),
    startTimeLabel: new Date(start * 1000).toLocaleString(),
    endTimeLabel: new Date(bettingEnd * 1000).toLocaleString(),
    resultTimeLabel: new Date(resultTime * 1000).toLocaleString(),
  }
}
