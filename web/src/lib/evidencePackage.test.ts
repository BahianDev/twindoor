import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Category, Status, type Agreement } from '../contracts/escrow'
import type { Labels } from './storage'
import { createEvidence, hashEvidence, toHex, type Evidence } from './evidence'
import {
  exportEvidence,
  importEvidence,
  MAX_PACKAGE_BYTES,
  packEvidence,
  unpackEvidence,
} from './evidencePackage'

/** Stands in for IndexedDB, which Node does not have. */
const { store } = vi.hoisted(() => ({ store: new Map<string, unknown>() }))
vi.mock('./evidenceStore', async () => {
  const { hashEvidence, toHex } = await import('./evidence')
  return {
    saveEvidence: async (evidence: Evidence) => {
      const hash = await hashEvidence(evidence)
      store.set(toHex(hash), evidence)
      return hash
    },
    loadEvidence: async (hash: Uint8Array) => store.get(toHex(hash)) ?? null,
  }
})

const LABELS: Labels = { property: 'Apartment 4B', names: { landlord: 'Ana', tenant: 'Bruno' } }
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>'
const photo = (name = 'wall.svg', type = 'image/svg+xml') => new File([SVG], name, { type })
const make = (note = 'Two holes', files = [photo()]) => createEvidence('entry', { files, note })

async function agreementWith(entry: Evidence, claim?: Evidence): Promise<Agreement> {
  return {
    terms: {
      landlord: 'L',
      tenant: 'T',
      resolver: 'R',
      monthly_rent: 1n,
      deposit: 3n,
      end_date: 2_000n,
      windows: { proposal: 180n, response: 180n, decision: 180n },
      entry_inspection: await hashEvidence(entry),
    },
    status: Status.Proposed,
    activated_at: 900n,
    entry_notes: null,
    landlord_wants_end: false,
    tenant_wants_end: false,
    deadline: 0n,
    yield_amount: 0n,
    items: claim
      ? [
          {
            category: Category.Damage,
            claimed: 1n,
            accepted: 0n,
            awarded: 0n,
            evidence: await hashEvidence(claim),
            counter_evidence: null,
          },
        ]
      : [],
    landlord_exit: { hash: null, recorded_at: 0n },
    tenant_exit: { hash: null, recorded_at: 0n },
    rationale: null,
    paid_to_tenant: 0n,
    paid_to_landlord: 0n,
  }
}

const hexOf = async (evidence: Evidence) => toHex(await hashEvidence(evidence))
const put = async (evidence: Evidence) => store.set(await hexOf(evidence), evidence)

/** A package with one field changed by whoever sent it. */
async function tampered(change: (content: any) => void): Promise<Blob> {
  const content = JSON.parse(await (await packEvidence([await make()], LABELS)).text())
  change(content)
  return new Blob([JSON.stringify(content)])
}

beforeEach(() => store.clear())

describe('evidence package', () => {
  it('takes evidence to another device, where it matches the same hash', async () => {
    const [entry, claim] = [await make(), await make('Broken door')]
    const agreement = await agreementWith(entry, claim)
    await put(entry)
    await put(claim)
    const file = await exportEvidence(agreement, LABELS)

    store.clear()
    expect(await importEvidence(agreement, file!)).toEqual({ added: 2, refused: 0, labels: LABELS })
    const received = store.get(await hexOf(entry)) as Evidence
    expect(received.note).toBe('Two holes')
    expect(await received.files[0]!.blob.text()).toBe(SVG)
    expect(received.files[0]!.blob.type).toBe('image/svg+xml')
    // A second time there is nothing new, and nothing is replaced.
    expect(await importEvidence(agreement, file!)).toEqual({ added: 0, refused: 0, labels: LABELS })
    expect(store.get(await hexOf(entry))).toBe(received)
  })

  it('exports nothing when this browser has nothing', async () => {
    expect(await exportEvidence(await agreementWith(await make()), LABELS)).toBeNull()
  })

  it.each([
    ['note', (c: any) => (c.evidences[0].note = 'Ten holes')],
    ['photo', (c: any) => (c.evidences[0].files[0].data = btoa('another photo'))],
    ['salt', (c: any) => (c.evidences[0].salt = '0'.repeat(64))],
    ['kind', (c: any) => (c.evidences[0].kind = 'claim')],
  ])('refuses a changed %s', async (_, change) => {
    const entry = await make()
    const content = JSON.parse(await (await packEvidence([entry], LABELS)).text())
    change(content)
    const file = new Blob([JSON.stringify(content)])
    const outcome = await importEvidence(await agreementWith(entry), file)
    expect(outcome).toEqual({ added: 0, refused: 1, labels: null })
    expect(store.size).toBe(0)
  })

  it.each([
    ['another format', (c: any) => (c.format = 'zip')],
    ['a later version', (c: any) => (c.version = 2)],
    ['too many pieces', (c: any) => (c.evidences = Array(16).fill(c.evidences[0]))],
    ['too many files', (c: any) => (c.evidences[0].files = Array(31).fill(c.evidences[0].files[0]))],
    ['an unknown kind', (c: any) => (c.evidences[0].kind = '__proto__')],
    ['a bad salt', (c: any) => (c.evidences[0].salt = 'abc')],
    ['an endless note', (c: any) => (c.evidences[0].note = 'a'.repeat(5_001))],
    ['a note that is not text', (c: any) => (c.evidences[0].note = { html: '<b>' })],
    ['a path as file name', (c: any) => (c.evidences[0].files[0].name = '../../etc/passwd')],
    ['a Windows path', (c: any) => (c.evidences[0].files[0].name = 'C:\\photo.png')],
    ['a disguised extension', (c: any) => (c.evidences[0].files[0].name = 'photo\u202egnp.exe')],
    ['an HTML file', (c: any) => (c.evidences[0].files[0].type = 'text/html')],
    ['bytes that are not base64', (c: any) => (c.evidences[0].files[0].data = '<script>')],
    ['no evidence list', (c: any) => (c.evidences = null)],
  ])('refuses a package with %s', async (_, change) => {
    await expect(unpackEvidence(await tampered(change))).rejects.toMatchObject({
      code: 'packageInvalid',
    })
  })

  it('refuses what is not a package at all', async () => {
    for (const text of ['', '<html></html>', 'null', '[]', '{}']) {
      await expect(unpackEvidence(new Blob([text]))).rejects.toMatchObject({ code: 'packageInvalid' })
    }
  })

  it('refuses a huge file without reading it', async () => {
    const text = vi.fn()
    const file = { size: MAX_PACKAGE_BYTES + 1, text } as unknown as Blob
    await expect(unpackEvidence(file)).rejects.toMatchObject({ code: 'packageTooBig' })
    expect(text).not.toHaveBeenCalled()
  })

  it('exports names and types that the other side accepts', async () => {
    const entry = await make('', [photo('a/b\\c.html', 'text/html')])
    const {
      evidences: [received],
    } = await unpackEvidence(await packEvidence([entry], LABELS))
    expect(received!.files[0]).toMatchObject({
      name: 'a_b_c.html',
      type: 'application/octet-stream',
    })
    expect(await hexOf(received!)).toBe(await hexOf(entry))
  })

  it('takes names as plain, short text and never as a claim to be a sample', async () => {
    const file = await tampered((c) => {
      c.labels = {
        property: `Flat \u202e1/2${'x'.repeat(200)}`,
        names: { landlord: ' Ana ', tenant: 7, judge: 'Zed' },
        sample: true,
      }
    })
    const { labels } = await unpackEvidence(file)
    expect(labels.property).toMatch(/^Flat 1\/2x+$/)
    expect(labels.property).toHaveLength(60)
    expect(labels.names).toEqual({ landlord: 'Ana' })
    expect(labels.sample).toBeUndefined()
  })
})
