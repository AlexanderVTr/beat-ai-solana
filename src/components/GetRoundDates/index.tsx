'use client'

import { useEffect, useState } from 'react'
import type { Connection } from '@solana/web3.js'
import { useConnection } from '@solana/wallet-adapter-react'
import { getGameStatePda, LAMPORTS_PER_SOL } from '@/lib/solana/config'
import { getReadonlyProgram, GameStateAccount } from '@/lib/solana/program'
import styles from './index.module.scss'

function getRoundStatus(state: GameStateAccount) {
  const now = Math.floor(Date.now() / 1000)
  const start = Number(state.currentRoundStart)
  const bettingEnd = start + Number(state.bettingPeriod)
  const resultTime = bettingEnd + Number(state.resultDelay)

  if (now < bettingEnd) return 'BETTING_OPEN'
  if (now < resultTime) return 'WAITING_RESULT'
  return 'READY_TO_FINISH'
}

async function fetchRoundData(connection: Connection) {
  const program = getReadonlyProgram(connection)
  const [pda] = getGameStatePda()
  const state = (await program.account.gameState.fetch(pda)) as GameStateAccount

  const start = Number(state.currentRoundStart)
  const end = start + Number(state.bettingPeriod)
  const result = end + Number(state.resultDelay)

  return {
    status: getRoundStatus(state),
    roundNumber: String(Number(state.roundNumber)),
    startTime: new Date(start * 1000).toLocaleString(),
    endTime: new Date(end * 1000).toLocaleString(),
    resultTime: new Date(result * 1000).toLocaleString(),
    totalBets: String(Number(state.totalBets)),
    totalPrizePool: (Number(state.prizePool) / LAMPORTS_PER_SOL).toFixed(4),
    isAIPredictionSet: state.aiPredictionSet ? 'Yes' : 'No',
  }
}

export default function GetRoundDates() {
  const { connection } = useConnection()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [roundData, setRoundData] = useState<Awaited<ReturnType<typeof fetchRoundData>> | null>(null)

  useEffect(() => {
    let active = true

    // setState only in promise callbacks, never synchronously in the effect.
    const tick = () => {
      fetchRoundData(connection)
        .then((data) => {
          if (!active) return
          setError(null)
          setRoundData(data)
        })
        .catch((err) => {
          if (!active) return
          console.error(err)
          setError(
            'Game state not found. Deploy the program and run Initialize from /admin.',
          )
          setRoundData(null)
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }

    tick()
    const id = setInterval(tick, 15000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [connection])

  if (loading && !roundData) {
    return (
      <div className={styles.container}>
        <p className={styles.message}>Loading round status...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className={styles.container}>
        <p className={styles.error}>{error}</p>
      </div>
    )
  }

  if (!roundData) return null

  return (
    <div className={styles.container}>
      <h2 className={styles.title}>Current Round Status</h2>
      <p className={styles.status}>
        Status: <strong>{roundData.status}</strong>
      </p>
      <div className={styles.roundInfo}>
        <p>
          <span>Round Number:</span>
          <span>{roundData.roundNumber}</span>
        </p>
        <p>
          <span>Start Time:</span>
          <span>{roundData.startTime}</span>
        </p>
        <p>
          <span>End Time:</span>
          <span>{roundData.endTime}</span>
        </p>
        <p>
          <span>Result Time:</span>
          <span>{roundData.resultTime}</span>
        </p>
        <p>
          <span>Total Bets:</span>
          <span>{roundData.totalBets}</span>
        </p>
        <p>
          <span>Prize Pool:</span>
          <span>{roundData.totalPrizePool} SOL</span>
        </p>
        <p>
          <span>AI Prediction:</span>
          <span>{roundData.isAIPredictionSet}</span>
        </p>
      </div>
    </div>
  )
}
