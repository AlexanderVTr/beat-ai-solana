'use client'

import { useEffect, useState } from 'react'
import { BN } from '@coral-xyz/anchor'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import { AnchorProvider } from '@coral-xyz/anchor'
import { Button } from '@/components/UI/Button'
import {
  assertCanPlaceBetAction,
  getRoundBetCapacityAction,
} from '@/lib/solana/actions'
import {
  findNextBetIndex,
  getBetPda,
  getGameStatePda,
  LAMPORTS_PER_SOL,
  MAX_BETS_PER_ROUND,
  MIN_BET_SOL,
} from '@/lib/solana/config'
import { getProgram, GameStateAccount } from '@/lib/solana/program'
import styles from './styles.module.scss'

function formatPlaceBetError(error: unknown): string {
  if (!(error instanceof Error)) return 'Failed to place bet'

  const message = error.message || 'Failed to place bet'

  // Phantom / wallet-adapter rejection (often misread as a program failure)
  if (/User rejected|rejected the request/i.test(message)) {
    return 'Transaction rejected in the wallet. Approve the request in Phantom to place the bet.'
  }

  // Re-init of an existing bet PDA (same wallet + round + index)
  if (/already in use|custom program error: 0x0|account.*exist/i.test(message)) {
    return 'This wallet already has a bet at that slot. Retry — the app will use the next free bet index.'
  }

  // Anchor program errors include Error Code / Error Message lines
  const anchorMsg = message.match(/Error Message:\s*(.+)/i)?.[1]?.trim()
  if (anchorMsg) return `Bet rejected by program: ${anchorMsg}`

  const anchorCode = message.match(/Error Code:\s*(\w+)/i)?.[1]
  if (anchorCode) return `Bet rejected by program (${anchorCode})`

  if (/Unable to simulate|cancelled during simulation/i.test(message)) {
    return 'Phantom could not simulate the transaction. Often this means the bet account already exists for this wallet — refresh and try again.'
  }

  return message
}

export default function PlaceBet() {
  const [predictedPrice, setPredictedPrice] = useState('')
  const [betAmount, setBetAmount] = useState('0.1')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [totalBets, setTotalBets] = useState<number | null>(null)
  const [maxBets, setMaxBets] = useState<number>(16)
  const [roundIsFull, setRoundIsFull] = useState(false)
  const { connection } = useConnection()
  const wallet = useWallet()

  useEffect(() => {
    let active = true

    const loadCapacity = () => {
      getRoundBetCapacityAction()
        .then((capacity) => {
          if (!active) return
          setTotalBets(capacity.totalBets)
          setMaxBets(capacity.maxBets)
          setRoundIsFull(capacity.isFull)
        })
        .catch((error) => {
          if (!active) return
          console.error(error)
        })
    }

    loadCapacity()
    const id = setInterval(loadCapacity, 15000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!wallet.publicKey || !wallet.signTransaction) {
      setStatus('Connect Phantom wallet first')
      return
    }

    setIsSubmitting(true)
    setStatus(null)

    try {
      // Backend gate: reject when round already has MAX_BETS_PER_ROUND bets.
      const capacity = await assertCanPlaceBetAction()
      setTotalBets(capacity.totalBets)
      setMaxBets(capacity.maxBets)
      setRoundIsFull(capacity.isFull)

      const provider = new AnchorProvider(connection, wallet as never, {
        commitment: 'confirmed',
      })
      const program = getProgram(provider)
      const [gameStatePda] = getGameStatePda()
      const state = (await program.account.gameState.fetch(
        gameStatePda,
      )) as GameStateAccount

      const amountSol = Number(betAmount)
      if (amountSol < MIN_BET_SOL) {
        throw new Error(`Minimum bet is ${MIN_BET_SOL} SOL`)
      }

      const amountLamports = Math.round(amountSol * LAMPORTS_PER_SOL)
      const priceValue = Math.round(Number(predictedPrice))
      const roundNumber = Number(state.roundNumber)
      // Program allows multiple bets per wallet via bet_index; never reuse an occupied PDA.
      const betIndex = await findNextBetIndex(
        connection,
        roundNumber,
        wallet.publicKey,
        Math.min(MAX_BETS_PER_ROUND, 64),
      )
      const [betPda] = getBetPda(roundNumber, wallet.publicKey, betIndex)

      const signature = await program.methods
        .placeBet(new BN(priceValue), betIndex, new BN(amountLamports))
        .accounts({
          player: wallet.publicKey,
          gameState: gameStatePda,
          bet: betPda,
        })
        .rpc()

      setTotalBets(capacity.totalBets + 1)
      setRoundIsFull(capacity.totalBets + 1 >= capacity.maxBets)
      setStatus(`Bet placed (index ${betIndex}): ${signature}`)
    } catch (error) {
      console.error(error)
      setStatus(formatPlaceBetError(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!wallet.connected) {
    return (
      <p className={styles.message}>Connect your Solana wallet to place a bet</p>
    )
  }

  if (roundIsFull) {
    return (
      <div className={styles.form}>
        <p className={styles.fullMessage}>
          This round is full ({totalBets ?? maxBets}/{maxBets} bets). Betting is
          closed until the next round.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      <div className={styles.formGroup}>
        <label>Predicted BTC Price (USD)</label>
        <input
          type='number'
          value={predictedPrice}
          onChange={(e) => setPredictedPrice(e.target.value)}
          placeholder='e.g. 95000'
          required
          disabled={isSubmitting}
        />
      </div>

      <div className={styles.formGroup}>
        <label>Bet Amount (SOL)</label>
        <input
          type='number'
          value={betAmount}
          onChange={(e) => setBetAmount(e.target.value)}
          min={MIN_BET_SOL}
          step='0.1'
          required
          disabled={isSubmitting}
        />
        <small className={styles.helper}>Minimum: {MIN_BET_SOL} SOL</small>
      </div>

      {totalBets !== null && (
        <p className={styles.betCount}>
          Bets this round: {totalBets}/{maxBets}
        </p>
      )}

      <Button
        type='submit'
        variant='primary'
        size='lg'
        isLoading={isSubmitting}
        loadingText='Placing Bet...'
        isFullWidth
        disabled={roundIsFull}>
        Place Bet
      </Button>

      {status && <p className={styles.status}>{status}</p>}
    </form>
  )
}
