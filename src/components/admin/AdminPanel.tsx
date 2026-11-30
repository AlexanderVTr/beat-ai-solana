'use client'

import { useState } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import {
  finishRoundAction,
  initializeGameAction,
  resetRoundAction,
  setAiPredictionAction,
} from '@/lib/solana/actions'
import { isAdminWallet } from '@/lib/auth/admin'
import { Button } from '@/components/UI/Button'
import { WalletButton } from '@/components/UI/WalletButton'
import styles from './AdminPanel.module.scss'

export function AdminPanel() {
  const { publicKey, connected } = useWallet()
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState<string | null>(null)

  const walletAddress = publicKey?.toBase58() ?? null
  const isAuthorized = isAdminWallet(walletAddress)

  const run = async (key: string, fn: (address: string) => Promise<unknown>) => {
    if (!walletAddress) {
      setMessage('Connect an admin wallet first')
      return
    }

    setLoading(key)
    setMessage(null)
    try {
      const result = await fn(walletAddress)
      setMessage(JSON.stringify(result, null, 2))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action failed')
    } finally {
      setLoading(null)
    }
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

  return (
    <div className={styles.panel}>
      <h1>Solana Contract Admin</h1>
      <p>Uses ADMIN_SECRET_KEY on the server to sign program instructions.</p>
      <WalletButton />

      <div className={styles.actions}>
        <Button
          isLoading={loading === 'init'}
          onClick={() =>
            void run('init', (address) =>
              initializeGameAction(address, 86400, 3600),
            )
          }>
          Initialize Game
        </Button>
        <Button
          isLoading={loading === 'ai'}
          onClick={() =>
            void run('ai', (address) => setAiPredictionAction(address))
          }>
          Set AI Prediction
        </Button>
        <Button
          isLoading={loading === 'finish'}
          onClick={() =>
            void run('finish', (address) => finishRoundAction(address))
          }>
          Finish Round
        </Button>
        <Button
          variant='secondary'
          isLoading={loading === 'reset'}
          onClick={() =>
            void run('reset', (address) => resetRoundAction(address))
          }>
          Reset Round
        </Button>
      </div>

      {message && <pre className={styles.output}>{message}</pre>}
    </div>
  )
}
