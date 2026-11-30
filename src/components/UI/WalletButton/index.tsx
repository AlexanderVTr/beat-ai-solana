'use client'

import { useEffect, useState } from 'react'
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui'
import styles from './styles.module.scss'

/**
 * Wallet adapter button reads browser wallet presence (e.g. Phantom icon).
 * Defer until after mount so SSR HTML matches the first client paint.
 */
export function WalletButton() {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  return (
    <div className={styles.wrap}>
      {mounted ? (
        <WalletMultiButton />
      ) : (
        <button
          type='button'
          className='wallet-adapter-button wallet-adapter-button-trigger'
          disabled
          aria-hidden
          tabIndex={-1}>
          Select Wallet
        </button>
      )}
    </div>
  )
}
