/**
 * Admin wallet allowlist helpers.
 * Server uses ADMIN_WALLETS; client UI uses NEXT_PUBLIC_ADMIN_WALLETS
 * (same comma-separated public keys — not secrets).
 */
function getAdminWallets(): string[] {
  const raw =
    process.env.ADMIN_WALLETS ?? process.env.NEXT_PUBLIC_ADMIN_WALLETS ?? ''

  return raw
    .split(',')
    .map((wallet) => wallet.trim())
    .filter(Boolean)
}

/** Case-insensitive base58 public-key match against the allowlist. */
export function isAdminWallet(address: string | null | undefined): boolean {
  if (!address) return false

  const normalized = address.toLowerCase()
  return getAdminWallets().some((wallet) => wallet.toLowerCase() === normalized)
}

/** Throws if the wallet is missing or not on the allowlist. */
export function assertAdminWallet(address: string | null | undefined): void {
  if (!isAdminWallet(address)) {
    throw new Error('401 Unauthorized')
  }
}
