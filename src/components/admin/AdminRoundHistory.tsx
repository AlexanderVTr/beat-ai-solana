'use client'

import { useCallback, useEffect, useState } from 'react'
import type { RoundHistoryEntry } from '@/lib/solana/roundHistoryTypes'
import { shortWallet } from '@/lib/solana/roundHistoryTypes'
import styles from './AdminRoundHistory.module.scss'

export function AdminRoundHistory() {
  const [rounds, setRounds] = useState<RoundHistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/round-history?limit=8')
      const data = (await res.json()) as {
        rounds?: RoundHistoryEntry[]
        error?: string
      }
      if (!res.ok) throw new Error(data.error || 'Failed to load round history')
      setRounds(data.rounds ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load round history')
      setRounds([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className={styles.section}>
      <div className={styles.header}>
        <h2>Round History</h2>
        <button
          type='button'
          className={styles.refreshBtn}
          onClick={() => void load()}
          disabled={loading}>
          Refresh
        </button>
      </div>
      <p className={styles.hint}>
        Settled rounds reconstructed from on-chain RoundResolved events and bet
        accounts in each finish transaction.
      </p>

      {loading && <p className={styles.muted}>Loading history…</p>}
      {error && <p className={styles.error}>{error}</p>}
      {!loading && !error && rounds.length === 0 && (
        <p className={styles.muted}>No settled rounds found yet.</p>
      )}

      <div className={styles.list}>
        {rounds.map((round) => (
          <article key={round.signature} className={styles.card}>
            <div className={styles.cardTop}>
              <div>
                <span className={styles.roundLabel}>Round #{round.roundNumber}</span>
                <span className={styles.time}>
                  {round.settledAtLabel ?? 'Unknown time'}
                </span>
              </div>
              <a
                className={styles.txLink}
                href={round.explorerUrl}
                target='_blank'
                rel='noreferrer'>
                Explorer
              </a>
            </div>

            <div className={styles.metaGrid}>
              <div>
                <span className={styles.metaLabel}>Actual BTC</span>
                <span className={styles.metaValue}>
                  ${round.actualPrice.toLocaleString('en-US')}
                </span>
              </div>
              <div>
                <span className={styles.metaLabel}>Prize pool</span>
                <span className={styles.metaValue}>
                  {round.prizePoolSol.toFixed(4)} SOL
                </span>
              </div>
              <div>
                <span className={styles.metaLabel}>Fee (2%)</span>
                <span className={styles.metaValue}>
                  {round.feeSol.toFixed(4)} SOL
                </span>
              </div>
              <div>
                <span className={styles.metaLabel}>Distributable</span>
                <span className={styles.metaValue}>
                  {round.distributableSol.toFixed(4)} SOL
                </span>
              </div>
              <div>
                <span className={styles.metaLabel}>Outcome</span>
                <span className={styles.metaValue}>
                  {round.aiWon
                    ? 'AI won (pool carry-over)'
                    : round.winners.length > 0
                      ? `${round.winners.length} winner(s)`
                      : 'No payout detected'}
                </span>
              </div>
              <div>
                <span className={styles.metaLabel}>AI prediction</span>
                <span className={styles.metaValue}>
                  {round.aiPrediction != null
                    ? `$${round.aiPrediction.toLocaleString('en-US')}`
                    : round.aiWon
                      ? 'Closer than players (value cleared on settle)'
                      : '—'}
                </span>
              </div>
            </div>

            {round.winners.length > 0 && (
              <div className={styles.subTableWrap}>
                <h3>Winners</h3>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Wallet</th>
                      <th>Predicted</th>
                      <th>Stake</th>
                      <th>Payout</th>
                    </tr>
                  </thead>
                  <tbody>
                    {round.winners.map((w) => (
                      <tr key={`${round.signature}-w-${w.wallet}`}>
                        <td title={w.wallet}>{shortWallet(w.wallet)}</td>
                        <td>${w.predictedPrice.toLocaleString('en-US')}</td>
                        <td>{w.stakeSol.toFixed(4)} SOL</td>
                        <td>{w.payoutSol.toFixed(4)} SOL</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {round.bets.length > 0 && (
              <div className={styles.subTableWrap}>
                <h3>All bets in settle tx</h3>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Wallet</th>
                      <th>Predicted</th>
                      <th>Stake</th>
                      <th>Result</th>
                      <th>Payout</th>
                    </tr>
                  </thead>
                  <tbody>
                    {round.bets.map((bet) => (
                      <tr key={`${round.signature}-b-${bet.wallet}-${bet.predictedPrice}`}>
                        <td title={bet.wallet}>{shortWallet(bet.wallet)}</td>
                        <td>${bet.predictedPrice.toLocaleString('en-US')}</td>
                        <td>{bet.stakeSol.toFixed(4)} SOL</td>
                        <td>{bet.won ? 'Won' : round.aiWon ? 'Lost to AI' : 'Lost'}</td>
                        <td>{bet.payoutSol.toFixed(4)} SOL</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
