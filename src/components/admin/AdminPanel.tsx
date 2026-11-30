'use client'

import { useCallback, useEffect, useState } from 'react'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import type { Connection } from '@solana/web3.js'
import {
  finishRoundAction,
  initializeGameAction,
  openFinishWindowAction,
  resetRoundAction,
  setAiPredictionAction,
} from '@/lib/solana/actions'
import { isAdminWallet } from '@/lib/auth/admin'
import { getGameStatePda, LAMPORTS_PER_SOL } from '@/lib/solana/config'
import { getReadonlyProgram, GameStateAccount } from '@/lib/solana/program'
import { Button } from '@/components/UI/Button'
import { WalletButton } from '@/components/UI/WalletButton'
import styles from './AdminPanel.module.scss'

const MIN_BETTING_WINDOW_SECS = 60
const DEFAULT_BETTING_WINDOW_SECS = 86400
const DEFAULT_RESULT_DELAY_SECS = 3600
const STATUS_POLL_MS = 10_000

const BETTING_WINDOW_PRESETS = [
  { label: '10 minutes', value: 600 },
  { label: '1 hour', value: 3600 },
  { label: '6 hours', value: 21600 },
  { label: '12 hours', value: 43200 },
  { label: '24 hours', value: 86400 },
  { label: '48 hours', value: 172800 },
] as const

const RESULT_DELAY_PRESETS = [
  { label: '15 minutes', value: 900 },
  { label: '30 minutes', value: 1800 },
  { label: '1 hour', value: 3600 },
  { label: '2 hours', value: 7200 },
] as const

type RoundPhase = 'BETTING_OPEN' | 'WAITING_RESULT' | 'READY_TO_FINISH'

interface RoundStatus {
  exists: boolean
  phase: RoundPhase | null
  roundNumber: number
  totalBets: number
  prizePoolSol: string
  aiPredictionSet: boolean
  bettingPeriod: number
  resultDelay: number
  bettingEnd: number
  resultTime: number
  secondsUntilBettingEnd: number
  secondsUntilFinish: number
}

function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null
  const n = Number(raw)
  if (!Number.isInteger(n) || n <= 0) return null
  return n
}

function formatDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  if (h > 0) return `${h}h ${m}m ${s}s`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

function phaseLabel(phase: RoundPhase | null, exists: boolean): string {
  if (!exists) return 'Not initialized'
  if (phase === 'BETTING_OPEN') return 'Betting open'
  if (phase === 'WAITING_RESULT') return 'Waiting for result'
  if (phase === 'READY_TO_FINISH') return 'Ready to finish'
  return 'Unknown'
}

async function fetchRoundStatus(connection: Connection): Promise<RoundStatus> {
  const program = getReadonlyProgram(connection)
  const [pda] = getGameStatePda()

  try {
    const state = (await program.account.gameState.fetch(
      pda,
    )) as GameStateAccount
    const now = Math.floor(Date.now() / 1000)
    const start = Number(state.currentRoundStart)
    const bettingPeriod = Number(state.bettingPeriod)
    const resultDelay = Number(state.resultDelay)
    const bettingEnd = start + bettingPeriod
    const resultTime = bettingEnd + resultDelay

    let phase: RoundPhase
    if (now < bettingEnd) phase = 'BETTING_OPEN'
    else if (now < resultTime) phase = 'WAITING_RESULT'
    else phase = 'READY_TO_FINISH'

    return {
      exists: true,
      phase,
      roundNumber: Number(state.roundNumber),
      totalBets: Number(state.totalBets),
      prizePoolSol: (Number(state.prizePool) / LAMPORTS_PER_SOL).toFixed(4),
      aiPredictionSet: Boolean(state.aiPredictionSet),
      bettingPeriod,
      resultDelay,
      bettingEnd,
      resultTime,
      secondsUntilBettingEnd: Math.max(0, bettingEnd - now),
      secondsUntilFinish: Math.max(0, resultTime - now),
    }
  } catch {
    return {
      exists: false,
      phase: null,
      roundNumber: 0,
      totalBets: 0,
      prizePoolSol: '0.0000',
      aiPredictionSet: false,
      bettingPeriod: 0,
      resultDelay: 0,
      bettingEnd: 0,
      resultTime: 0,
      secondsUntilBettingEnd: 0,
      secondsUntilFinish: 0,
    }
  }
}

function ActionButton({
  title,
  disabled,
  children,
  ...buttonProps
}: {
  title?: string
  disabled?: boolean
  children: React.ReactNode
} & React.ComponentProps<typeof Button>) {
  return (
    <span className={styles.actionWrap} title={disabled ? title : undefined}>
      <Button {...buttonProps} disabled={disabled}>
        {children}
      </Button>
    </span>
  )
}

export function AdminPanel() {
  const { connection } = useConnection()
  const { publicKey, connected } = useWallet()
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState<string | null>(null)
  const [status, setStatus] = useState<RoundStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(true)
  const [nowTick, setNowTick] = useState(() => Math.floor(Date.now() / 1000))
  const [bettingWindowSecs, setBettingWindowSecs] = useState(
    String(DEFAULT_BETTING_WINDOW_SECS),
  )
  const [resultDelaySecs, setResultDelaySecs] = useState(
    String(DEFAULT_RESULT_DELAY_SECS),
  )

  const walletAddress = publicKey?.toBase58() ?? null
  const isAuthorized = isAdminWallet(walletAddress)

  const refreshStatus = useCallback(async () => {
    const next = await fetchRoundStatus(connection)
    setStatus(next)
    setStatusLoading(false)
    setNowTick(Math.floor(Date.now() / 1000))
  }, [connection])

  useEffect(() => {
    if (!connected || !isAuthorized) return

    let active = true
    const tick = () => {
      fetchRoundStatus(connection)
        .then((next) => {
          if (!active) return
          setStatus(next)
        })
        .catch(() => {
          if (!active) return
          setStatus(null)
        })
        .finally(() => {
          if (active) setStatusLoading(false)
        })
    }

    tick()
    const pollId = setInterval(tick, STATUS_POLL_MS)
    const clockId = setInterval(
      () => setNowTick(Math.floor(Date.now() / 1000)),
      1000,
    )

    return () => {
      active = false
      clearInterval(pollId)
      clearInterval(clockId)
    }
  }, [connected, isAuthorized, connection])

  const run = async (key: string, fn: (address: string) => Promise<unknown>) => {
    if (!walletAddress) {
      setMessage('Connect an admin wallet first')
      return
    }

    setLoading(key)
    setMessage(null)
    try {
      const result = await fn(walletAddress)
      if (
        result &&
        typeof result === 'object' &&
        'success' in result &&
        (result as { success: unknown }).success === false
      ) {
        const err = (result as { error?: string }).error
        setMessage(err || 'Action failed')
      } else {
        setMessage(JSON.stringify(result, null, 2))
      }
      await refreshStatus()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action failed')
    } finally {
      setLoading(null)
    }
  }

  const handleInitialize = () => {
    const bettingPeriod = parsePositiveInt(bettingWindowSecs)
    const resultDelay = parsePositiveInt(resultDelaySecs)

    if (bettingPeriod === null || resultDelay === null) {
      setMessage('Betting window and result delay must be positive integers.')
      return
    }
    if (bettingPeriod < MIN_BETTING_WINDOW_SECS) {
      setMessage(
        `Betting window must be at least ${MIN_BETTING_WINDOW_SECS} seconds.`,
      )
      return
    }
    if (resultDelay < MIN_BETTING_WINDOW_SECS) {
      setMessage(
        `Result delay must be at least ${MIN_BETTING_WINDOW_SECS} seconds.`,
      )
      return
    }

    void run('init', (address) =>
      initializeGameAction(address, bettingPeriod, resultDelay),
    )
  }

  if (!connected || !walletAddress) {
    return (
      <div className={styles.panel}>
        <h1>Solana Contract Admin</h1>
        <p>Connect a wallet to continue.</p>
        <WalletButton />
      </div>
    )
  }

  if (!isAuthorized) {
    return (
      <div className={styles.panel}>
        <h1>Solana Contract Admin</h1>
        <p className={styles.unauthorized}>
          Not authorized. Connected wallet is not on the admin allowlist.
        </p>
        <p className={styles.walletHint}>{walletAddress}</p>
        <WalletButton />
      </div>
    )
  }

  const gameExists = status?.exists === true
  const phase = status?.phase ?? null
  const busy = loading !== null

  const secondsUntilBettingEnd = status
    ? Math.max(0, status.bettingEnd - nowTick)
    : 0
  const secondsUntilFinish = status
    ? Math.max(0, status.resultTime - nowTick)
    : 0

  const timeRemainingLabel = !gameExists
    ? '—'
    : phase === 'BETTING_OPEN'
      ? `Betting closes in ${formatDuration(secondsUntilBettingEnd)}`
      : phase === 'WAITING_RESULT'
        ? `Finish ready in ${formatDuration(secondsUntilFinish)}`
        : 'Finish available now'

  const initDisabled = busy || gameExists
  const initReason = gameExists
    ? 'Game already initialized. Use Round Actions or Reset Round.'
    : undefined

  const aiDisabled =
    busy ||
    !gameExists ||
    phase !== 'BETTING_OPEN' ||
    Boolean(status?.aiPredictionSet)
  const aiReason = !gameExists
    ? 'Initialize the game first.'
    : phase !== 'BETTING_OPEN'
      ? 'AI prediction can only be set while betting is open.'
      : status?.aiPredictionSet
        ? 'AI prediction is already set for this round.'
        : undefined

  const openFinishDisabled = busy || !gameExists || phase === 'READY_TO_FINISH'
  const openFinishReason = !gameExists
    ? 'Initialize the game first.'
    : phase === 'READY_TO_FINISH'
      ? 'Finish window is already open — you can Finish Round now.'
      : undefined

  const finishDisabled = busy || !gameExists || phase !== 'READY_TO_FINISH'
  const finishReason = !gameExists
    ? 'Initialize the game first.'
    : phase === 'BETTING_OPEN'
      ? `Finish Round is locked until after the result delay (${formatDuration(secondsUntilFinish)} left). Use Open Finish Window for testing.`
      : phase === 'WAITING_RESULT'
        ? `Result delay still running (${formatDuration(secondsUntilFinish)} left). Use Open Finish Window for testing.`
        : undefined

  const resetDisabled = busy || !gameExists
  const resetReason = !gameExists
    ? 'Initialize the game first.'
    : 'Resets timers and AI prediction for the current round. Does not refund bets.'

  return (
    <div className={styles.panel}>
      <header className={styles.header}>
        <div>
          <h1>Solana Contract Admin</h1>
          <p className={styles.subtitle}>
            Uses ADMIN_SECRET_KEY on the server to sign program instructions.
          </p>
        </div>
        <WalletButton />
      </header>

      <section className={styles.statusCard} aria-live='polite'>
        <div className={styles.statusHeader}>
          <h2>Current Round</h2>
          <button
            type='button'
            className={styles.refreshBtn}
            onClick={() => void refreshStatus()}
            disabled={statusLoading || busy}>
            Refresh
          </button>
        </div>

        {statusLoading && !status ? (
          <p className={styles.statusLoading}>Loading round status…</p>
        ) : (
          <>
            <div className={styles.statusGrid}>
              <div className={styles.statusItem}>
                <span className={styles.statusLabel}>Round</span>
                <span className={styles.statusValue}>
                  {gameExists ? `#${status?.roundNumber}` : '—'}
                </span>
              </div>
              <div className={styles.statusItem}>
                <span className={styles.statusLabel}>Status</span>
                <span
                  className={`${styles.statusBadge} ${
                    !gameExists
                      ? styles.badgeMuted
                      : phase === 'READY_TO_FINISH'
                        ? styles.badgeReady
                        : phase === 'BETTING_OPEN'
                          ? styles.badgeOpen
                          : styles.badgeWait
                  }`}>
                  {phaseLabel(phase, gameExists)}
                </span>
              </div>
              <div className={styles.statusItem}>
                <span className={styles.statusLabel}>Time remaining</span>
                <span className={styles.statusValue}>{timeRemainingLabel}</span>
              </div>
              <div className={styles.statusItem}>
                <span className={styles.statusLabel}>Bets / Pool</span>
                <span className={styles.statusValue}>
                  {gameExists
                    ? `${status?.totalBets ?? 0} bets · ${status?.prizePoolSol} SOL`
                    : '—'}
                </span>
              </div>
              <div className={styles.statusItem}>
                <span className={styles.statusLabel}>AI prediction</span>
                <span className={styles.statusValue}>
                  {gameExists
                    ? status?.aiPredictionSet
                      ? 'Set'
                      : 'Not set'
                    : '—'}
                </span>
              </div>
              <div className={styles.statusItem}>
                <span className={styles.statusLabel}>Windows</span>
                <span className={styles.statusValue}>
                  {gameExists
                    ? `${status?.bettingPeriod}s bet · ${status?.resultDelay}s delay`
                    : '—'}
                </span>
              </div>
            </div>
          </>
        )}
      </section>

      <section className={styles.section}>
        <h2>Game Setup</h2>
        <p className={styles.sectionHint}>
          Choose timing presets, then initialize once. Defaults: 24h betting, 1h
          result delay.
        </p>
        <div className={styles.timingFields}>
          <label className={styles.field}>
            <span>Betting window</span>
            <select
              value={bettingWindowSecs}
              onChange={(e) => setBettingWindowSecs(e.target.value)}
              disabled={busy || gameExists}>
              {BETTING_WINDOW_PRESETS.map((preset) => (
                <option key={preset.value} value={preset.value}>
                  {preset.label} ({preset.value}s)
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <span>Result delay</span>
            <select
              value={resultDelaySecs}
              onChange={(e) => setResultDelaySecs(e.target.value)}
              disabled={busy || gameExists}>
              {RESULT_DELAY_PRESETS.map((preset) => (
                <option key={preset.value} value={preset.value}>
                  {preset.label} ({preset.value}s)
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className={styles.actions}>
          <ActionButton
            isLoading={loading === 'init'}
            disabled={initDisabled}
            title={initReason}
            onClick={handleInitialize}>
            Initialize Game
          </ActionButton>
        </div>
      </section>

      <section className={styles.section}>
        <h2>Round Actions</h2>
        <p className={styles.sectionHint}>
          Set the AI entry while betting is open. Finish settles with the live
          CoinGecko BTC price after betting window + result delay.
        </p>
        <div className={styles.actions}>
          <ActionButton
            isLoading={loading === 'ai'}
            disabled={aiDisabled}
            title={aiReason}
            onClick={() =>
              void run('ai', (address) => setAiPredictionAction(address))
            }>
            Set AI Prediction
          </ActionButton>
          <ActionButton
            variant='secondary'
            isLoading={loading === 'openFinish'}
            disabled={openFinishDisabled}
            title={openFinishReason}
            onClick={() =>
              void run('openFinish', (address) =>
                openFinishWindowAction(address),
              )
            }>
            Open Finish Window
          </ActionButton>
          <ActionButton
            isLoading={loading === 'finish'}
            disabled={finishDisabled}
            title={finishReason}
            onClick={() =>
              void run('finish', (address) => finishRoundAction(address))
            }>
            Finish Round
          </ActionButton>
        </div>
      </section>

      <section className={`${styles.section} ${styles.dangerSection}`}>
        <h2>Danger Zone</h2>
        <p className={styles.sectionHint}>
          Reset timers and clear AI prediction for the current round. Does not
          refund stakes.
        </p>
        <div className={styles.actions}>
          <ActionButton
            variant='secondary'
            isLoading={loading === 'reset'}
            disabled={resetDisabled}
            title={resetReason}
            onClick={() =>
              void run('reset', (address) => resetRoundAction(address))
            }>
            Reset Round
          </ActionButton>
        </div>
      </section>

      {message && <pre className={styles.output}>{message}</pre>}
    </div>
  )
}
