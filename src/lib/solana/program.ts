import { AnchorProvider, IdlAccounts, Program } from '@coral-xyz/anchor'
import { Connection, PublicKey } from '@solana/web3.js'
import idl from '@/idl/btc_betting.json'
import type { BtcBetting } from '@/idl/btc_betting'
import { PROGRAM_ID, SOLANA_RPC_URL } from './config'

export type GameStateAccount = IdlAccounts<BtcBetting>['gameState']

export function getConnection() {
  return new Connection(SOLANA_RPC_URL, 'confirmed')
}

export function getReadonlyProgram(connection = getConnection()) {
  const wallet = {
    publicKey: PublicKey.default,
    signTransaction: async <T>(tx: T) => tx,
    signAllTransactions: async <T>(txs: T[]) => txs,
  }

  const provider = new AnchorProvider(connection, wallet as never, {
    commitment: 'confirmed',
  })

  return new Program<BtcBetting>(idl as BtcBetting, provider)
}

export function getProgram(provider: AnchorProvider) {
  return new Program<BtcBetting>(idl as BtcBetting, provider)
}

export function getProgramId() {
  return PROGRAM_ID
}
