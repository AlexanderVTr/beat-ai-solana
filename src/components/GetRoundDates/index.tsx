'use client'

import { useGameStateStream } from '@/lib/solana/useGameStateStream'
import styles from './index.module.scss'

export default function GetRoundDates() {
  const { snapshot, loading, error } = useGameStateStream(true)

  if (loading && !snapshot) {
    return (
      <div className={styles.container}>
        <p className={styles.message}>Loading round status...</p>
      </div>
    )
  }

  if (error && !snapshot?.exists) {
    return (
      <div className={styles.container}>
        <p className={styles.error}>{error}</p>
      </div>
    )
  }

  if (!snapshot?.exists) return null

  return (
    <div className={styles.container}>
      <h2 className={styles.title}>Current Round Status</h2>
      <p className={styles.status}>
        Status: <strong>{snapshot.phase}</strong>
        {snapshot.source ? (
          <span className={styles.source}> · {snapshot.source}</span>
        ) : null}
      </p>
      <div className={styles.roundInfo}>
        <p>
          <span>Round Number:</span>
          <span>{snapshot.roundNumber}</span>
        </p>
        <p>
          <span>Start Time:</span>
          <span>{snapshot.startTimeLabel}</span>
        </p>
        <p>
          <span>End Time:</span>
          <span>{snapshot.endTimeLabel}</span>
        </p>
        <p>
          <span>Result Time:</span>
          <span>{snapshot.resultTimeLabel}</span>
        </p>
        <p>
          <span>Total Bets:</span>
          <span>{snapshot.totalBets}</span>
        </p>
        <p>
          <span>Prize Pool:</span>
          <span>{snapshot.prizePoolSol} SOL</span>
        </p>
        <p>
          <span>AI Prediction:</span>
          <span>{snapshot.aiPredictionSet ? 'Yes' : 'No'}</span>
        </p>
      </div>
    </div>
  )
}
