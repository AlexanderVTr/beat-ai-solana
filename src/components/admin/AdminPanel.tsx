'use client'

import { useEffect, useState } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import {
  finishRoundAction,
  initializeGameAction,
  openFinishWindowAction,
  resetRoundAction,
  setAiPredictionAction,
  setBettingPeriodAction,
  setResultDelayAction,
  startRoundAction,
} from '@/lib/solana/actions'
import { isAdminWallet } from '@/lib/auth/admin'
import { SOLANA_NETWORK } from '@/lib/solana/config'
import { useGameStateStream } from '@/lib/solana/useGameStateStream'
import type { RoundPhase } from '@/lib/solana/gameStateSnapshot'
import { Button } from '@/components/UI/Button'
import { WalletButton } from '@/components/UI/WalletButton'
import { AdminRoundHistory } from '@/components/admin/AdminRoundHistory'
import styles from './AdminPanel.module.scss'

type MessageKind = 'success' | 'error'

interface AdminMessage {
  kind: MessageKind
  text: string
  explorerUrl?: string
}

function explorerTxUrl(signature: string): string {
  const cluster =
    SOLANA_NETWORK === 'mainnet-beta' ? '' : `?cluster=${SOLANA_NETWORK}`
  return `https://explorer.solana.com/tx/${signature}${cluster}`
}

function pickTxSignature(data: Record<string, unknown>): string | undefined {
  for (const key of ['transactionHash', 'bettingTx', 'delayTx', 'signature']) {
    const value = data[key]
    if (typeof value === 'string' && value.trim().length > 0) return value.trim()
  }
  return undefined
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return {}
}

function formatAdminResult(result: unknown, actionKey: string): AdminMessage {
  const data = asRecord(result)
  const failed = data.success === false
  const tx = pickTxSignature(data)
  const explorerUrl = tx ? explorerTxUrl(tx) : undefined

  if (failed) {
    const err =
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : 'Action failed'
    return { kind: 'error', text: err, explorerUrl }
  }

  if (actionKey === 'finish') {
    const fromServer =
      typeof data.message === 'string' && data.message.trim()
        ? data.message.trim()
        : ''
    const priceRaw = data.actualPrice
    const price =
      typeof priceRaw === 'number'
        ? priceRaw
        : typeof priceRaw === 'string' && priceRaw.trim()
          ? Number(priceRaw)
          : undefined
    const priceLabel =
      price != null && Number.isFinite(price) ? ` Settled at BTC $${price}.` : ''
    return {
      kind: 'success',
      text:
        fromServer ||
        `Finish Round succeeded.${priceLabel} Bets cleared; winners paid on-chain (fee to authority). Status should show Settled — then Start Round.`,
      explorerUrl,
    }
  }

  if (data.success === true) {
    const note =
      typeof data.note === 'string' && data.note.trim()
        ? data.note.trim()
        : `${actionKey} succeeded.`
    return { kind: 'success', text: note, explorerUrl }
  }

  if (typeof result === 'string' && result.trim()) {
    return { kind: 'success', text: result.trim(), explorerUrl }
  }

  let dumped = ''
  try {
    dumped = JSON.stringify(result, null, 2) ?? ''
  } catch {
    dumped = String(result)
  }

  return {
    kind: 'success',
    text:
      dumped && dumped !== '{}' && dumped !== 'null' && dumped !== 'undefined'
        ? dumped
        : `${actionKey} completed.`,
    explorerUrl,
  }
}

const MIN_BETTING_WINDOW_SECS = 60
const DEFAULT_BETTING_WINDOW_SECS = 86400
const DEFAULT_RESULT_DELAY_SECS = 3600

const BETTING_WINDOW_PRESETS = [
  { label: '15 minutes', value: 900 },
  { label: '10 minutes', value: 600 },
  { label: '1 hour', value: 3600 },
  { label: '6 hours', value: 21600 },
  { label: '12 hours', value: 43200 },
  { label: '24 hours', value: 86400 },
  { label: '48 hours', value: 172800 },
] as const

const RESULT_DELAY_PRESETS = [
  { label: '2 minutes', value: 120 },
  { label: '15 minutes', value: 900 },
  { label: '30 minutes', value: 1800 },
  { label: '1 hour', value: 3600 },
  { label: '2 hours', value: 7200 },
] as const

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

function timingSelectOptions(
  presets: ReadonlyArray<{ label: string; value: number }>,
  currentSecs: number | null,
): Array<{ label: string; value: number }> {
  const options = presets.map((p) => ({ label: p.label, value: p.value }))
  if (
    currentSecs != null &&
    currentSecs > 0 &&
    !options.some((o) => o.value === currentSecs)
  ) {
    options.unshift({
      label: `On-chain (${formatDuration(currentSecs)})`,
      value: currentSecs,
    })
  }
  return options
}

function phaseLabel(phase: RoundPhase | null, exists: boolean): string {
  if (!exists) return 'Not initialized'
  if (phase === 'BETTING_OPEN') return 'Betting open'
  if (phase === 'WAITING_RESULT') return 'Waiting for result'
  if (phase === 'READY_TO_FINISH') return 'Ready to finish'
  return 'Unknown'
}

function ActionButton({
  title,
  disabled,
  className,
  children,
  ...buttonProps
}: {
  title?: string
  disabled?: boolean
  children: React.ReactNode
} & React.ComponentProps<typeof Button>) {
  return (
    <span className={styles.actionWrap} title={disabled ? title : undefined}>
      <Button
        {...buttonProps}
        size='sm'
        disabled={disabled}
        className={[styles.adminBtn, className].filter(Boolean).join(' ')}>
        {children}
      </Button>
    </span>
  )
}

export function AdminPanel() {
  const { publicKey, connected } = useWallet()
  const [message, setMessage] = useState<AdminMessage | null>(null)
  const [loading, setLoading] = useState<string | null>(null)
  const [nowTick, setNowTick] = useState(() => Math.floor(Date.now() / 1000))
  const [bettingWindowSecs, setBettingWindowSecs] = useState(
    String(DEFAULT_BETTING_WINDOW_SECS),
  )
  const [resultDelaySecs, setResultDelaySecs] = useState(
    String(DEFAULT_RESULT_DELAY_SECS),
  )

  const walletAddress = publicKey?.toBase58() ?? null
  const isAuthorized = isAdminWallet(walletAddress)
  const { snapshot, loading: statusLoading, transport, refresh } =
    useGameStateStream(Boolean(connected && isAuthorized))

  useEffect(() => {
    const clockId = setInterval(
      () => setNowTick(Math.floor(Date.now() / 1000)),
      1000,
    )
    return () => clearInterval(clockId)
  }, [])

  // Keep Game Setup selects aligned with on-chain GameState timing.
  useEffect(() => {
    if (!snapshot?.exists) return
    if (snapshot.bettingPeriod > 0) {
      setBettingWindowSecs(String(snapshot.bettingPeriod))
    }
    if (snapshot.resultDelay > 0) {
      setResultDelaySecs(String(snapshot.resultDelay))
    }
  }, [snapshot?.exists, snapshot?.bettingPeriod, snapshot?.resultDelay])

  const run = async (key: string, fn: (address: string) => Promise<unknown>) => {
    if (!walletAddress) {
      setMessage({ kind: 'error', text: 'Connect an admin wallet first' })
      return
    }

    setLoading(key)
    setMessage(null)
    try {
      const result = await fn(walletAddress)
      const next = formatAdminResult(result, key)
      if (!next.text.trim()) {
        next.text =
          key === 'finish'
            ? 'Finish Round completed, but the response had no message payload. Check Current Round status and Explorer if a signature is available.'
            : `${key} completed.`
      }
      setMessage(next)
      await refresh()
    } catch (error) {
      const text =
        error instanceof Error && error.message.trim()
          ? error.message
          : 'Action failed'
      setMessage({ kind: 'error', text })
    } finally {
      setLoading(null)
    }
  }

  const handleInitialize = () => {
    const bettingPeriod = parsePositiveInt(bettingWindowSecs)
    const resultDelay = parsePositiveInt(resultDelaySecs)

    if (bettingPeriod === null || resultDelay === null) {
      setMessage({
        kind: 'error',
        text: 'Betting window and result delay must be positive integers.',
      })
      return
    }
    if (bettingPeriod < MIN_BETTING_WINDOW_SECS) {
      setMessage({
        kind: 'error',
        text: `Betting window must be at least ${MIN_BETTING_WINDOW_SECS} seconds.`,
      })
      return
    }
    if (resultDelay < MIN_BETTING_WINDOW_SECS) {
      setMessage({
        kind: 'error',
        text: `Result delay must be at least ${MIN_BETTING_WINDOW_SECS} seconds.`,
      })
      return
    }

    void run('init', (address) =>
      initializeGameAction(address, bettingPeriod, resultDelay),
    )
  }

  const handleUpdateBettingPeriod = () => {
    const bettingPeriod = parsePositiveInt(bettingWindowSecs)
    if (bettingPeriod === null || bettingPeriod < MIN_BETTING_WINDOW_SECS) {
      setMessage({
        kind: 'error',
        text: `Betting window must be at least ${MIN_BETTING_WINDOW_SECS} seconds.`,
      })
      return
    }
    void run('setBetting', (address) =>
      setBettingPeriodAction(address, bettingPeriod),
    )
  }

  const handleUpdateResultDelay = () => {
    const resultDelay = parsePositiveInt(resultDelaySecs)
    if (resultDelay === null || resultDelay < MIN_BETTING_WINDOW_SECS) {
      setMessage({
        kind: 'error',
        text: `Result delay must be at least ${MIN_BETTING_WINDOW_SECS} seconds.`,
      })
      return
    }
    void run('setDelay', (address) =>
      setResultDelayAction(address, resultDelay),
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

  const status = snapshot
  const gameExists = status?.exists === true
  const phase = status?.phase ?? null
  const busy = loading !== null

  const secondsUntilBettingEnd = status
    ? Math.max(0, status.bettingEnd - nowTick)
    : 0
  const secondsUntilFinish = status
    ? Math.max(0, status.resultTime - nowTick)
    : 0

  const settledReadyForNext =
    gameExists &&
    phase === 'READY_TO_FINISH' &&
    (status?.totalBets ?? 0) === 0

  const timeRemainingLabel = !gameExists
    ? '—'
    : settledReadyForNext
      ? 'Settled — start next round'
      : phase === 'BETTING_OPEN'
        ? `Betting closes in ${formatDuration(secondsUntilBettingEnd)}`
        : phase === 'WAITING_RESULT'
          ? `Finish ready in ${formatDuration(secondsUntilFinish)}`
          : 'Finish available now'

  const initDisabled = busy || gameExists
  const initReason = gameExists
    ? 'Game already initialized. Use Update Timing below or Round Actions.'
    : undefined

  const updateTimingDisabled = busy || !gameExists
  const updateTimingReason = !gameExists
    ? 'Initialize the game first.'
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

  const finishDisabled =
    busy ||
    !gameExists ||
    phase !== 'READY_TO_FINISH' ||
    (status?.totalBets ?? 0) === 0
  const finishReason = !gameExists
    ? 'Initialize the game first.'
    : (status?.totalBets ?? 0) === 0
      ? 'No open bets in this round. Use Start Round to open the next one.'
      : phase === 'BETTING_OPEN'
        ? `Finish Round is locked until after the result delay (${formatDuration(secondsUntilFinish)} left). Use Open Finish Window for testing.`
        : phase === 'WAITING_RESULT'
          ? `Result delay still running (${formatDuration(secondsUntilFinish)} left). Use Open Finish Window for testing.`
          : undefined

  const startDisabled = busy || !settledReadyForNext
  const startReason = !gameExists
    ? 'Initialize the game first.'
    : !settledReadyForNext
      ? 'Start Round is available after Finish (or when the finish window is open and there are no open bets).'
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

      {message && (
        <div
          className={`${styles.toast} ${
            message.kind === 'error' ? styles.toastError : styles.toastSuccess
          }`}
          role='status'
          aria-live='polite'>
          <div className={styles.toastBody}>
            <strong className={styles.toastTitle}>
              {message.kind === 'error' ? 'Error' : 'Success'}
            </strong>
            <p className={styles.toastText}>{message.text || 'No details.'}</p>
            {message.explorerUrl ? (
              <a
                className={styles.toastLink}
                href={message.explorerUrl}
                target='_blank'
                rel='noreferrer'>
                View transaction on Explorer
              </a>
            ) : null}
          </div>
          <button
            type='button'
            className={styles.toastDismiss}
            aria-label='Close'
            onClick={() => setMessage(null)}>
            ×
          </button>
        </div>
      )}

      <section className={styles.statusCard} aria-live='polite'>
        <div className={styles.statusHeader}>
          <h2>Current Round</h2>
          <div className={styles.statusHeaderActions}>
            <span className={styles.transportHint}>
              {transport === 'geyser'
                ? 'Live · Geyser'
                : transport === 'fallback'
                  ? 'Fallback · RPC'
                  : 'Connecting…'}
            </span>
            <button
              type='button'
              className={styles.refreshBtn}
              onClick={() => void refresh()}
              disabled={statusLoading || busy}>
              Refresh
            </button>
          </div>
        </div>

        {statusLoading && !status ? (
          <p className={styles.statusLoading}>Loading round status…</p>
        ) : (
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
                    : settledReadyForNext
                      ? styles.badgeReady
                      : phase === 'READY_TO_FINISH'
                        ? styles.badgeReady
                        : phase === 'BETTING_OPEN'
                          ? styles.badgeOpen
                          : styles.badgeWait
                }`}>
                {settledReadyForNext
                  ? 'Settled'
                  : phaseLabel(phase, gameExists)}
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
                  ? status?.aiPredictionSet && status.aiPrediction != null
                    ? `$${status.aiPrediction.toLocaleString('en-US')}`
                    : 'Not set'
                  : '—'}
              </span>
            </div>
            <div className={styles.statusItem}>
              <span className={styles.statusLabel}>Betting window</span>
              <span className={styles.statusValue}>
                {gameExists && status?.bettingPeriod
                  ? `${formatDuration(status.bettingPeriod)} (${status.bettingPeriod}s)`
                  : '—'}
              </span>
            </div>
            <div className={styles.statusItem}>
              <span className={styles.statusLabel}>Result delay</span>
              <span className={styles.statusValue}>
                {gameExists && status?.resultDelay
                  ? `${formatDuration(status.resultDelay)} (${status.resultDelay}s)`
                  : '—'}
              </span>
            </div>
          </div>
        )}
      </section>

      <section className={styles.section}>
        <h2>Game Setup</h2>
        <p className={styles.sectionHint}>
          Init once, then Update timing anytime. Selects follow on-chain values.
        </p>
        <div className={styles.timingFields}>
          <div className={styles.timingRow}>
            <label className={styles.field}>
              <span>Betting Window</span>
              <select
                value={bettingWindowSecs}
                onChange={(e) => setBettingWindowSecs(e.target.value)}
                disabled={busy}
                aria-label='Betting Window'>
                {timingSelectOptions(
                  BETTING_WINDOW_PRESETS,
                  gameExists ? (status?.bettingPeriod ?? null) : null,
                ).map((preset) => (
                  <option key={preset.value} value={preset.value}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>
            <ActionButton
              variant='secondary'
              isLoading={loading === 'setBetting'}
              disabled={updateTimingDisabled}
              title={updateTimingReason ?? 'Update betting window'}
              onClick={handleUpdateBettingPeriod}>
              Update
            </ActionButton>
          </div>
          <div className={styles.timingRow}>
            <label className={styles.field}>
              <span>Result Delay</span>
              <select
                value={resultDelaySecs}
                onChange={(e) => setResultDelaySecs(e.target.value)}
                disabled={busy}
                aria-label='Result Delay'>
                {timingSelectOptions(
                  RESULT_DELAY_PRESETS,
                  gameExists ? (status?.resultDelay ?? null) : null,
                ).map((preset) => (
                  <option key={preset.value} value={preset.value}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>
            <ActionButton
              variant='secondary'
              isLoading={loading === 'setDelay'}
              disabled={updateTimingDisabled}
              title={updateTimingReason ?? 'Update result delay'}
              onClick={handleUpdateResultDelay}>
              Update
            </ActionButton>
          </div>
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
          Flow: Start Round → Set AI while betting is open → Finish Round
          (CoinGecko BTC). Open Finish Window shortens timers for testing. After
          settle, Start Round opens the next one (no auto-start).
        </p>
        <div className={styles.actionRows}>
          <div className={styles.actions}>
            <ActionButton
              isLoading={loading === 'start'}
              disabled={startDisabled}
              title={startReason}
              onClick={() =>
                void run('start', (address) => startRoundAction(address))
              }>
              Start Round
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
          </div>
        </div>
      </section>

      <AdminRoundHistory />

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

    </div>
  )
}
