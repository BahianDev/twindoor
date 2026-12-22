import type { Labels } from './storage'
import type { Role } from './turn'

export type Names = Record<Role, string>

const ROLES: Role[] = ['landlord', 'tenant', 'resolver']

const FALLBACK: Names = {
  landlord: 'the landlord',
  tenant: 'the tenant',
  resolver: 'the third party',
}
const ROLE: Names = { landlord: 'landlord', tenant: 'tenant', resolver: 'third party' }

/** Two names that a reader could not tell apart are the same name. */
const comparable = (name: string) => name.normalize('NFKC').replace(/\s+/g, '').toLowerCase()

export const sameName = (one: string, other: string) =>
  comparable(one) !== '' && comparable(one) === comparable(other)

/**
 * What to call each person in a sentence: their name, or their role when nobody
 * gave one. Agreements made before equal names were refused get the role added.
 */
export function namesIn({ names }: Partial<Labels> & Pick<Labels, 'names'>): Names {
  const call = (role: Role) => {
    const name = names[role]
    if (!name) return FALLBACK[role]
    const shared = ROLES.some((other) => other !== role && sameName(name, names[other] ?? ''))
    return shared ? `${name} (${ROLE[role]})` : name
  }
  return { landlord: call('landlord'), tenant: call('tenant'), resolver: call('resolver') }
}

/** For the start of a sentence, or a label standing on its own. */
export const start = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** What stands for someone in a small space: "A" for Ana, "L" for "the landlord". */
export function initialOf(name: string): string {
  const role = name.replace(/^the /i, '')
  // Its letter would be the tenant's.
  return role.toLowerCase() === ROLE.resolver ? '3' : (start(role)[0] ?? '')
}

export const titleOf = (id: number, { property }: Labels) => property || `Agreement ${id}`
