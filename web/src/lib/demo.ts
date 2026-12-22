import { Category, type Item } from '../contracts/escrow'
import type { Lang } from '../i18n/lang'
import { UNIT } from './money'

/** Everything the forms are filled with, so the demo can be walked through in clicks. */
export const DEMO_RENT = 1500n * UNIT
export const DEMO_DEPOSIT = 4500n * UNIT
export const DEMO_LEASE_SECONDS = 120
export const DEMO_WINDOW_SECONDS = 180

export const DEMO_CLAIMS = [
  { category: Category.Painting, amount: 1200n * UNIT, sample: 'wall-out' },
  { category: Category.Damage, amount: 300n * UNIT, sample: 'tap' },
] as const

const DEMO_PAINTING_ACCEPTED = 200n * UNIT

const isDemoPainting = (item: Item) =>
  item.category === Category.Painting && item.claimed === DEMO_CLAIMS[0].amount
const isDemoTap = (item: Item) =>
  item.category === Category.Damage && item.claimed === DEMO_CLAIMS[1].amount

/** Suggested answer for the demo items; anything else starts at zero. */
export function demoAnswer(item: Item): { accepted: bigint; counter: boolean } {
  if (isDemoPainting(item)) return { accepted: DEMO_PAINTING_ACCEPTED, counter: true }
  if (isDemoTap(item)) return { accepted: item.claimed, counter: false }
  return { accepted: 0n, counter: false }
}

export type Sample = 'wall-in' | 'wall-out' | 'tap' | 'wall-tenant'

const NAMES: Record<Sample, Record<Lang, string>> = {
  'wall-in': { pt: 'sala-entrada.svg', en: 'living-room-move-in.svg' },
  'wall-out': { pt: 'sala-saida.svg', en: 'living-room-move-out.svg' },
  tap: { pt: 'torneira-quebrada.svg', en: 'broken-tap.svg' },
  'wall-tenant': { pt: 'sala-foto-inquilino.svg', en: 'living-room-tenant-photo.svg' },
}

const room = (extra: string, wall: string) =>
  `<rect width="320" height="240" fill="${wall}"/><path d="M0 186h320v54H0z" fill="#9b7653"/><path d="M0 182h320v5H0z" fill="#fff"/><path d="M206 40h78v88h-78z" fill="#bcd9ea" stroke="#fff" stroke-width="7"/><path d="M245 40v88" stroke="#fff" stroke-width="5"/>${extra}`

const DRAWINGS: Record<Sample, string> = {
  'wall-in': room('', '#e9e2d0'),
  'wall-out': room(
    '<path d="M52 66h52M52 66v38" stroke="#cfc4a8" stroke-width="3" fill="none"/><circle cx="142" cy="92" r="3" fill="#7d725a"/><circle cx="78" cy="60" r="3" fill="#7d725a"/><path d="M28 150c24-9 52 5 82-4" stroke="#bfb28f" stroke-width="6" fill="none"/>',
    '#e2d9c2',
  ),
  'wall-tenant': room(
    '<circle cx="142" cy="92" r="3" fill="#7d725a"/><circle cx="78" cy="60" r="3" fill="#7d725a"/>',
    '#e6decb',
  ),
  tap: '<rect width="320" height="240" fill="#dfe7e8"/><path d="M0 170h320v70H0z" fill="#fff"/><path d="M60 170h200l-24 52H84z" fill="#c9d3d5"/><path d="M150 170v-70q0-26 26-26h22v24h-20q-6 0-6 8v64z" fill="#8b989c"/><path d="m140 88 44-22" stroke="#5f6c70" stroke-width="9"/><path d="M190 108q-9 15 0 19 9-4 0-19z" fill="#4c97bd"/>',
}

/** Drawings, not real photos: the demo must not look like it shows someone's home. */
export function sampleFile(sample: Sample, lang: Lang): File {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">${DRAWINGS[sample]}</svg>`
  return new File([svg], NAMES[sample][lang], { type: 'image/svg+xml' })
}

export const SAMPLE_NOTES: Record<'entry' | 'landlordExit' | 'tenantExit' | 'rationale', Record<Lang, string>> = {
  entry: {
    pt: 'Exemplo: sala pintada há um mês, torneira da cozinha funcionando.',
    en: 'Example: living room painted a month ago, kitchen tap working.',
  },
  landlordExit: {
    pt: 'Exemplo: marcas na parede da sala, torneira da cozinha quebrada.',
    en: 'Example: marks on the living room wall, kitchen tap broken.',
  },
  tenantExit: {
    pt: 'Exemplo: só dois furos de quadro na parede. A torneira quebrou mesmo.',
    en: 'Example: only two picture holes in the wall. The tap did break.',
  },
  rationale: {
    pt: 'Exemplo: as fotos mostram dois furos. O resto é desgaste de uso normal.',
    en: 'Example: the photos show two holes. The rest is normal wear and tear.',
  },
}
