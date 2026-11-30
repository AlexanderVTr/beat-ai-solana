import { getCurrentBTCPrice } from '@/lib/blockchain/getCurrentBTCPrice'

export async function GetBTCPrice() {
  let price: number | null = null
  try {
    price = await getCurrentBTCPrice()
  } catch (error) {
    console.error(error)
  }

  if (price === null) {
    return <p style={{ textAlign: 'center' }}>BTC Price unavailable</p>
  }
  return <p style={{ textAlign: 'center' }}>BTC Price: ${price.toFixed(2)}</p>
}
