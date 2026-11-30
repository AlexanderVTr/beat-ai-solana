import Image from 'next/image'
import styles from './styles.module.scss'
import { WalletButton } from '@/components/UI/WalletButton'

export default function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.logo}>
        <Image
          quality={100}
          src='/wowailogo.svg'
          alt='Beat AI Solana'
          width={120}
          height={50}
        />
      </div>
      <WalletButton />
    </header>
  )
}
