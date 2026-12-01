'use client'

import { useEffect, useState } from 'react'
import type { RoundHistoryEntry } from '@/lib/solana/roundHistoryTypes'
import {
  formatWinnerCell,
  shortWallet,
} from '@/lib/solana/roundHistoryTypes'
import styles from './styles.module.scss'

export function RoundHistory({ limit = 5 }: { limit?: number }) {
  const [rounds, setRounds] = useState<RoundHistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch(`/api/round-history?limit=${limit}`)
        const data = (await res.json()) as {
          rounds?: RoundHistoryEntry[]
          error?: string
        }
        if (!res.ok) throw new Error(data.error || 'Failed to load history')
        if (!cancelled) setRounds(data.rounds ?? [])
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load history')
          setRounds([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [limit])

  return (
    <section className={styles.section}>
      <h2>Recent winners</h2>
      {loading && <p className={styles.muted}>Loading history…</p>}
      {error && <p className={styles.error}>{error}</p>}
      {!loading && !error && rounds.length === 0 && (
        <p className={styles.muted}>No settled rounds yet.</p>
      )}
      {rounds.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Winner</th>
                <th>Rate</th>
                <th>Payout</th>
                <th>Tx</th>
              </tr>
            </thead>
            <tbody>
              {rounds.map((round) => {
                if (round.aiWon) {
                  return (
                    <tr key={round.signature}>
                      <td>AI</td>
                      <td>—</td>
                      <td>pool held</td>
                      <td>
                        <a
                          href={round.explorerUrl}
                          target='_blank'
                          rel='noreferrer'>
                          view
                        </a>
                      </td>
                    </tr>
                  )
                }
                if (round.winners.length === 0) {
                  return (
                    <tr key={round.signature}>
                      <td>{formatWinnerCell(round)}</td>
                      <td>—</td>
                      <td>—</td>
                      <td>
                        <a
                          href={round.explorerUrl}
                          target='_blank'
                          rel='noreferrer'>
                          view
                        </a>
                      </td>
                    </tr>
                  )
                }
                return round.winners.map((winner, idx) => (
                  <tr key={`${round.signature}-${winner.wallet}-${idx}`}>
                    <td title={winner.wallet}>{shortWallet(winner.wallet)}</td>
                    <td>${winner.predictedPrice.toLocaleString('en-US')}</td>
                    <td>{winner.payoutSol.toFixed(4)} SOL</td>
                    <td>
                      {idx === 0 ? (
                        <a
                          href={round.explorerUrl}
                          target='_blank'
                          rel='noreferrer'>
                          view
                        </a>
                      ) : (
                        ''
                      )}
                    </td>
                  </tr>
                ))
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
