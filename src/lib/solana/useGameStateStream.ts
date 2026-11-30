'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameStateSnapshot } from './gameStateSnapshot'
import { emptyGameStateSnapshot } from './gameStateSnapshot'
import { getGameStatePda } from './config'
import { getReadonlyProgram, type GameStateAccount } from './program'
import { gameStateToSnapshot } from './gameStateSnapshot'
import { useConnection } from '@solana/wallet-adapter-react'
import { MAX_BETS_PER_ROUND, isRoundFull } from './config'

const FALLBACK_POLL_MS = 15_000
const RECONNECT_BASE_MS = 2_000
const RECONNECT_MAX_MS = 30_000

async function fetchSnapshotViaRpc(
  connection: ReturnType<typeof useConnection>['connection'],
): Promise<GameStateSnapshot> {
  try {
    const program = getReadonlyProgram(connection)
    const [pda] = getGameStatePda()
    const state = (await program.account.gameState.fetch(
      pda,
    )) as GameStateAccount
    const snapshot = gameStateToSnapshot(state)
    return {
      ...snapshot,
      maxBets: MAX_BETS_PER_ROUND,
      isFull: isRoundFull(snapshot.totalBets),
      source: 'fallback',
    }
  } catch {
    return {
      ...emptyGameStateSnapshot(),
      maxBets: MAX_BETS_PER_ROUND,
      isFull: false,
      source: 'fallback',
    }
  }
}

function withCapacity(snapshot: GameStateSnapshot): GameStateSnapshot {
  return {
    ...snapshot,
    maxBets: MAX_BETS_PER_ROUND,
    isFull: isRoundFull(snapshot.totalBets),
  }
}

/**
 * Live GameState via `/api/game-state/stream` (Geyser → SSE).
 * On stream error / missing Geyser config, falls back to one-shot RPC fetch
 * and light polling until the stream reconnects.
 */
export function useGameStateStream(enabled = true) {
  const { connection } = useConnection()
  const [snapshot, setSnapshot] = useState<GameStateSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [transport, setTransport] = useState<'geyser' | 'fallback' | 'connecting'>(
    'connecting',
  )
  const reconnectAttempt = useRef(0)
  const fallbackPollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const stopFallbackPoll = useCallback(() => {
    if (fallbackPollRef.current) {
      clearInterval(fallbackPollRef.current)
      fallbackPollRef.current = null
    }
  }, [])

  const runFallbackFetch = useCallback(async () => {
    const next = await fetchSnapshotViaRpc(connection)
    setSnapshot(next)
    setLoading(false)
    setTransport('fallback')
    if (!next.exists) {
      setError(
        'Game state not found. Deploy the program and run Initialize from /admin.',
      )
    } else {
      setError(null)
    }
  }, [connection])

  const startFallbackPoll = useCallback(() => {
    stopFallbackPoll()
    void runFallbackFetch()
    fallbackPollRef.current = setInterval(() => {
      void runFallbackFetch()
    }, FALLBACK_POLL_MS)
  }, [runFallbackFetch, stopFallbackPoll])

  const refresh = useCallback(async () => {
    await runFallbackFetch()
  }, [runFallbackFetch])

  useEffect(() => {
    if (!enabled) return

    let active = true
    let source: EventSource | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null

    const connect = () => {
      if (!active) return
      stopFallbackPoll()
      setTransport('connecting')
      source = new EventSource('/api/game-state/stream')

      source.addEventListener('snapshot', (event) => {
        if (!active) return
        try {
          const raw = JSON.parse((event as MessageEvent).data) as GameStateSnapshot
          const next = withCapacity(raw)
          setSnapshot(next)
          setLoading(false)
          setError(next.exists ? null : 'Game state not found.')
          setTransport(raw.source === 'geyser' ? 'geyser' : 'fallback')
          reconnectAttempt.current = 0
          stopFallbackPoll()
        } catch (err) {
          console.error(err)
        }
      })

      source.addEventListener('fallback', () => {
        if (!active) return
        source?.close()
        startFallbackPoll()
      })

      source.addEventListener('stream_error', (event) => {
        if (!active) return
        try {
          const raw = JSON.parse((event as MessageEvent).data) as {
            message?: string
          }
          if (raw.message) setError(raw.message)
        } catch {
          // ignore parse errors
        }
        source?.close()
        startFallbackPoll()
        const delay = Math.min(
          RECONNECT_BASE_MS * 2 ** reconnectAttempt.current,
          RECONNECT_MAX_MS,
        )
        reconnectAttempt.current += 1
        reconnectTimer = setTimeout(connect, delay)
      })

      source.onerror = () => {
        if (!active) return
        source?.close()
        startFallbackPoll()
        const delay = Math.min(
          RECONNECT_BASE_MS * 2 ** reconnectAttempt.current,
          RECONNECT_MAX_MS,
        )
        reconnectAttempt.current += 1
        reconnectTimer = setTimeout(connect, delay)
      }
    }

    connect()

    return () => {
      active = false
      source?.close()
      if (reconnectTimer) clearTimeout(reconnectTimer)
      stopFallbackPoll()
    }
  }, [enabled, startFallbackPoll, stopFallbackPoll])

  return {
    snapshot,
    loading,
    error,
    transport,
    refresh,
  }
}
