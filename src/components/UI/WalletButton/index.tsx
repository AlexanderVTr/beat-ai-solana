'use client'

import { WalletMultiButton } from '@solana/wallet-adapter-react-ui'
import styles from './styles.module.scss'

export function WalletButton() {
  return (
    <div className={styles.wrap}>
      <WalletMultiButton />
    </div>
  )
}
