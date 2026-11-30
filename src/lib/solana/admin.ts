import { AnchorProvider, BN } from '@coral-xyz/anchor'
import type { Wallet } from '@coral-xyz/anchor'
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from '@solana/web3.js'
import bs58 from 'bs58'
import { getGameStatePda, SOLANA_RPC_URL } from './config'
import { getProgram, GameStateAccount } from './program'

function getAdminKeypair() {
  const secret = process.env.ADMIN_SECRET_KEY
  if (!secret) {
    throw new Error('ADMIN_SECRET_KEY is not set')
  }

  return Keypair.fromSecretKey(bs58.decode(secret))
}

// Anchor's `Wallet` class is Node-only and missing from the browser build that
// Next.js bundles, so we implement the Wallet interface directly.
function createKeypairWallet(keypair: Keypair): Wallet {
  const sign = <T extends Transaction | VersionedTransaction>(tx: T): T => {
    if (tx instanceof VersionedTransaction) {
      tx.sign([keypair])
    } else {
      tx.partialSign(keypair)
    }
    return tx
  }

  return {
    payer: keypair,
    publicKey: keypair.publicKey,
    signTransaction: async (tx) => sign(tx),
    signAllTransactions: async (txs) => txs.map(sign),
  }
}

export function getAdminProvider() {
  const connection = new Connection(SOLANA_RPC_URL, 'confirmed')
  const keypair = getAdminKeypair()
  const wallet = createKeypairWallet(keypair)

  return {
    connection,
    keypair,
    provider: new AnchorProvider(connection, wallet, {
      commitment: 'confirmed',
    }),
  }
}

export async function setAiPredictionOnChain(prediction: number) {
  const { provider, keypair } = getAdminProvider()
  const program = getProgram(provider)
  const [gameState] = getGameStatePda()

  return program.methods
    .setAiPrediction(new BN(Math.round(prediction)))
    .accounts({
      authority: keypair.publicKey,
      gameState,
    })
    .rpc()
}

export async function resetRoundOnChain() {
  const { provider, keypair } = getAdminProvider()
  const program = getProgram(provider)
  const [gameState] = getGameStatePda()

  return program.methods
    .resetRound()
    .accounts({
      authority: keypair.publicKey,
      gameState,
    })
    .rpc()
}

export async function startRoundOnChain() {
  const { provider, keypair } = getAdminProvider()
  const program = getProgram(provider)
  const [gameState] = getGameStatePda()

  return program.methods
    .startRound()
    .accounts({
      authority: keypair.publicKey,
      gameState,
    })
    .rpc()
}

export async function finishRoundOnChain(actualPrice: number) {
  const { provider, keypair, connection } = getAdminProvider()
  const program = getProgram(provider)
  const [gameStatePda] = getGameStatePda()
  const state = (await program.account.gameState.fetch(
    gameStatePda,
  )) as GameStateAccount

  const round = Number(state.roundNumber)
  const remainingAccounts: {
    pubkey: PublicKey
    isWritable: boolean
    isSigner: boolean
  }[] = []

  const betAccounts = await connection.getProgramAccounts(program.programId, {
    filters: [{ dataSize: 8 + 32 + 8 + 8 + 8 + 1 }],
  })

  for (const account of betAccounts) {
    const data = account.account.data
    const roundFromAccount = Number(data.readBigUInt64LE(8 + 32 + 8 + 8))
    if (roundFromAccount !== round) continue

    remainingAccounts.push({
      pubkey: account.pubkey,
      isWritable: true,
      isSigner: false,
    })

    const player = new PublicKey(data.subarray(8, 40))
    remainingAccounts.push({
      pubkey: player,
      isWritable: true,
      isSigner: false,
    })
  }

  return program.methods
    .finishRound(new BN(Math.round(actualPrice)))
    .accounts({
      authority: keypair.publicKey,
      gameState: gameStatePda,
    })
    .remainingAccounts(remainingAccounts)
    .rpc()
}

export async function initializeGame(
  bettingPeriod = 86400,
  resultDelay = 3600,
) {
  const { provider, keypair } = getAdminProvider()
  const program = getProgram(provider)
  const [gameState] = getGameStatePda()

  return program.methods
    .initialize(new BN(bettingPeriod), new BN(resultDelay))
    .accounts({
      authority: keypair.publicKey,
      gameState,
    })
    .rpc()
}

export async function setBettingPeriodOnChain(newPeriod: number) {
  const { provider, keypair } = getAdminProvider()
  const program = getProgram(provider)
  const [gameState] = getGameStatePda()

  return program.methods
    .setBettingPeriod(new BN(newPeriod))
    .accounts({
      authority: keypair.publicKey,
      gameState,
    })
    .rpc()
}

export async function setResultDelayOnChain(newDelay: number) {
  const { provider, keypair } = getAdminProvider()
  const program = getProgram(provider)
  const [gameState] = getGameStatePda()

  return program.methods
    .setResultDelay(new BN(newDelay))
    .accounts({
      authority: keypair.publicKey,
      gameState,
    })
    .rpc()
}
