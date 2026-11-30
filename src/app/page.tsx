import styles from './page.module.scss'
import { GetBTCPrice } from '@/components/BTCPrice'
import GetRoundDates from '@/components/GetRoundDates'
import PlaceBet from '@/components/PlaceBet'
import Header from '@/components/UI/Header'

export default function Home() {
  return (
    <main className={styles.page}>
      <Header />
      <h1>Beat AI on Solana</h1>
      <PlaceBet />
      <GetBTCPrice />
      <GetRoundDates />
    </main>
  )
}
