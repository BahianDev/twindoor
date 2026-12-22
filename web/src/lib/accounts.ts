import { Keypair } from '@stellar/stellar-sdk'
import { chain, server } from './chain'
import { deployment, FRIENDBOT_URL } from './deployment'
import { AppError } from './errors'
import { UNIT } from './money'
import { forgetAgreements, readJson, writeJson } from './storage'
import { ROLES, type Role } from './turn'

export type Accounts = Record<Role, Keypair>

const KEY = 'twindoor:accounts'
const FUNDING_ATTEMPTS = 3
export const TENANT_STARTING_BALANCE = 10_000n * UNIT

/**
 * Throwaway testnet keys, kept in this browser only. They never hold real value,
 * which is the only reason storing them this way is acceptable.
 */
export function loadAccounts(): Accounts | null {
  const secrets = readJson<Record<Role, string> | null>(KEY, null)
  if (!secrets) return null
  try {
    return {
      landlord: Keypair.fromSecret(secrets.landlord),
      tenant: Keypair.fromSecret(secrets.tenant),
      resolver: Keypair.fromSecret(secrets.resolver),
    }
  } catch {
    return null
  }
}

function createAccounts(): Accounts {
  const accounts = { landlord: Keypair.random(), tenant: Keypair.random(), resolver: Keypair.random() }
  writeJson(KEY, {
    landlord: accounts.landlord.secret(),
    tenant: accounts.tenant.secret(),
    resolver: accounts.resolver.secret(),
  })
  return accounts
}

export async function accountExists(address: string): Promise<boolean> {
  try {
    await server.getAccount(address)
    return true
  } catch (cause) {
    if (cause instanceof Error && /not found/i.test(cause.message)) return false
    throw new AppError('network', cause)
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function fund(address: string): Promise<void> {
  let cause: unknown
  for (let attempt = 0; attempt < FUNDING_ATTEMPTS; attempt++) {
    if (attempt > 0) await pause(1500 * attempt)
    try {
      const response = await fetch(`${FRIENDBOT_URL}/?addr=${address}`)
      // A refusal can also mean that an earlier attempt did go through.
      if (response.ok || (await accountExists(address))) return
      cause = `HTTP ${response.status}`
    } catch (error) {
      cause = error
    }
  }
  throw new AppError('friendbot', cause)
}

export type SetupStep = 'checking' | 'funding'

/** Opens the accounts these roles need. Safe to run again: it only does what is still missing. */
export async function openAccounts(
  roles: Role[],
  onStep: (step: SetupStep) => void,
): Promise<Accounts> {
  onStep('checking')
  await chain.minWindow()
  const saved = loadAccounts()
  const accounts = saved ?? createAccounts()

  const open: Role[] = []
  if (saved) {
    await Promise.all(
      ROLES.map(async (role) => {
        if (await accountExists(accounts[role].publicKey())) open.push(role)
      }),
    )
    // The test network was reset, which wipes every account and agreement.
    if (open.length === 0) forgetAgreements()
  }

  onStep('funding')
  await Promise.all(
    roles.filter((role) => !open.includes(role)).map((role) => fund(accounts[role].publicKey())),
  )

  return accounts
}

/** Test money for the tenant, and for the reserve that pays the simulated earnings. */
export async function giveTestMoney(tenant: Keypair): Promise<void> {
  await topUp(tenant)
  await refillVault(tenant).catch(() => {
    // Deposits are safe without it: only the simulated earnings run short.
  })
}

export async function prepareAccounts(roles: Role[]): Promise<Accounts> {
  const accounts = await openAccounts(roles, () => {})
  if (roles.includes('tenant')) await giveTestMoney(accounts.tenant)
  return accounts
}

/** The token refuses to mint more than this in one call. */
const MINT_CAP = 100_000n * UNIT

/** Far more than the simulated yield of any one agreement. */
const MIN_VAULT_RESERVE = 10_000n * UNIT

/** The simulated yield comes from a shared reserve that earlier agreements may have used up. */
async function refillVault(signer: Keypair): Promise<void> {
  if (!deployment || (await chain.vaultReserve()) >= MIN_VAULT_RESERVE) return
  await chain.mint(signer, deployment.vault, MINT_CAP)
}

/** Enough for any deposit a person would type, without minting forever for a mistyped one. */
const MAX_MINTS = 10

/** Mints worthless test tokens so the tenant can pay a deposit. */
export async function topUp(tenant: Keypair, needed = TENANT_STARTING_BALANCE): Promise<void> {
  for (let mints = 0; mints <= MAX_MINTS; mints++) {
    const missing = needed - (await chain.balance(tenant.publicKey()))
    if (missing <= 0n) return
    if (mints < MAX_MINTS) {
      await chain.mint(tenant, tenant.publicKey(), missing > MINT_CAP ? MINT_CAP : missing)
    }
  }
  throw new AppError('lowBalance')
}
