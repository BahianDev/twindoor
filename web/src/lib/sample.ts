import { Category } from '../contracts/escrow'
import type { Drawing } from './drawings'
import { UNIT } from './money'
import type { Labels } from './storage'

/** The lease behind "Try a sample lease". Nothing here may reach an agreement someone fills in. */
export const SAMPLE_LABELS: Labels = {
  property: 'Apartment 4B',
  names: { landlord: 'Ana', tenant: 'Bruno', resolver: 'Carla' },
  sample: true,
}
export const SAMPLE_RENT = 1500n * UNIT
export const SAMPLE_DEPOSIT = 4500n * UNIT
export const SAMPLE_LEASE_SECONDS = 365 * 86_400
export const QUICK_WINDOW_SECONDS = 180

export const SAMPLE_ENTRY_NOTE = 'Living room painted last month. Kitchen tap working.'
export const SAMPLE_ENTRY_DRAWINGS: Drawing[] = ['room-in', 'tap-in']
export const SAMPLE_REASONS =
  'The photos show two picture holes. The other marks are normal wear and tear.'

/** Offered to the sample's tenant for the first deduction. It never fills in the answer itself. */
export const SAMPLE_OBJECTION = {
  note: 'The holes are small and easy to fill. The marks came from normal use.',
  drawing: 'room-tenant',
} as const

/** Offered one after the other by "Use an example" in the sample's deduction form. */
export const SAMPLE_DEDUCTIONS = [
  {
    category: Category.Painting,
    amount: '1,200',
    note: 'Marks and holes on the living room wall.',
    drawing: 'room-out',
  },
  {
    category: Category.Damage,
    amount: '300',
    note: 'The kitchen tap is broken.',
    drawing: 'tap-out',
  },
] as const
