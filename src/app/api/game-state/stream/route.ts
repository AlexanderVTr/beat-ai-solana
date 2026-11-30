import {
  fetchGameStateSnapshot,
  isGeyserConfigured,
  subscribeGameState,
} from '@/lib/solana/geyser'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function sseEncode(event: string, data: unknown): Uint8Array {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  return new TextEncoder().encode(payload)
}

/**
 * Server-Sent Events bridge: Yellowstone Geyser (server) → browser.
 * Without GEYSER_URL, sends a one-shot RPC snapshot + `fallback` so the
 * client can poll/fetch itself.
 */
export async function GET() {
  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let unsubscribe: (() => void) | null = null
      let heartbeat: ReturnType<typeof setInterval> | null = null
      let closed = false

      const safeEnqueue = (chunk: Uint8Array) => {
        if (closed) return
        try {
          controller.enqueue(chunk)
        } catch {
          closed = true
        }
      }

      const close = () => {
        if (closed) return
        closed = true
        if (heartbeat) clearInterval(heartbeat)
        unsubscribe?.()
        try {
          controller.close()
        } catch {
          // already closed
        }
      }

      try {
        const snapshot = await fetchGameStateSnapshot()
        safeEnqueue(sseEncode('snapshot', snapshot))

        if (!isGeyserConfigured()) {
          safeEnqueue(
            sseEncode('fallback', {
              reason: 'GEYSER_URL is not configured',
            }),
          )
          close()
          return
        }

        unsubscribe = await subscribeGameState(
          (next) => safeEnqueue(sseEncode('snapshot', next)),
          (error) => {
            const message =
              error instanceof Error ? error.message : 'Geyser stream error'
            safeEnqueue(sseEncode('stream_error', { message }))
            close()
          },
        )

        heartbeat = setInterval(() => {
          safeEnqueue(encoder.encode(': keepalive\n\n'))
        }, 15_000)
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to open game-state stream'
        safeEnqueue(sseEncode('stream_error', { message }))
        close()
      }
    },
    cancel() {
      // client disconnected
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}
