import type { Metadata } from 'next'
import { SolanaProvider } from '@/components/providers/SolanaProvider'
import '@/designSystem/theme/globalVariables.scss'
import './globals.scss'

export const metadata: Metadata = {
  title: 'Beat AI Solana',
  description: 'AI-powered BTC betting on Solana',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang='en'>
      <body>
        <SolanaProvider>{children}</SolanaProvider>
      </body>
    </html>
  )
}
