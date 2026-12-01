import { NextResponse } from 'next/server'
import { fetchRoundHistory } from '@/lib/solana/roundHistory'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const rawLimit = Number(searchParams.get('limit') ?? '8')
  const limit = Number.isFinite(rawLimit) ? Math.min(rawLimit, 15) : 8

  try {
    const rounds = await fetchRoundHistory({ limit })
    return NextResponse.json({ rounds })
  } catch (error) {
    return NextResponse.json(
      {
        rounds: [],
        error:
          error instanceof Error
            ? error.message
            : 'Failed to load round history',
      },
      { status: 500 },
    )
  }
}
