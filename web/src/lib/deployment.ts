/** Written by the deploy script. Absent until the contracts are published. */
export interface Deployment {
  escrow: string
  vault: string
  token: string
}

const files = import.meta.glob<Deployment>('../contracts/testnet.json', {
  eager: true,
  import: 'default',
})

export const deployment: Deployment | null = Object.values(files)[0] ?? null

export const RPC_URL = 'https://soroban-testnet.stellar.org'
export const FRIENDBOT_URL = 'https://friendbot.stellar.org'
export const NETWORK_PASSPHRASE = 'Test SDF Network ; September 2015'
const EXPLORER = 'https://stellar.expert/explorer/testnet'

export const explorer = {
  tx: (hash: string) => `${EXPLORER}/tx/${hash}`,
  contract: (id: string) => `${EXPLORER}/contract/${id}`,
}
