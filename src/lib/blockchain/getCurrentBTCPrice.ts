export async function getCurrentBTCPrice(): Promise<number> {
  const response = await fetch(
    'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd',
    { next: { revalidate: 30 } },
  )

  if (!response.ok) {
    throw new Error(`Failed to fetch BTC price: ${response.status}`)
  }

  const data = (await response.json()) as { bitcoin?: { usd?: number } }
  const price = data.bitcoin?.usd

  if (!price || Number.isNaN(price)) {
    throw new Error('BTC price unavailable')
  }

  return price
}
