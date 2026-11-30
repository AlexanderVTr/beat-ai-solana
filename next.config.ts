import type { NextConfig } from 'next'

// Next 16 builds with Turbopack by default. The old webpack `externals`
// (pino-pretty, lokijs, encoding) only silenced optional deps of
// wallet-adapter / web3.js; Turbopack doesn't need them.
const nextConfig: NextConfig = {}

export default nextConfig
