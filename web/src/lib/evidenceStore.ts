import { hashEvidence, toHex, type Evidence } from './evidence'

const EVIDENCE = 'evidence'
const DRAFTS = 'drafts'

/** Fires `saved`, so evidence already on screen appears once it is imported. */
export const evidenceEvents = new EventTarget()

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function withStore<T>(
  name: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const req = indexedDB.open('twindoor', 1)
  req.onupgradeneeded = () => {
    req.result.createObjectStore(EVIDENCE)
    req.result.createObjectStore(DRAFTS)
  }
  const db = await request(req)
  try {
    return await request(run(db.transaction(name, mode).objectStore(name)))
  } finally {
    db.close()
  }
}

/** Stores the evidence under its hash and returns the hash to put on chain. */
export async function saveEvidence(evidence: Evidence): Promise<Uint8Array> {
  const hash = await hashEvidence(evidence)
  await withStore(EVIDENCE, 'readwrite', (store) => store.put(evidence, toHex(hash)))
  evidenceEvents.dispatchEvent(new Event('saved'))
  return hash
}

export async function loadEvidence(hash: Uint8Array): Promise<Evidence | null> {
  const found = await withStore(EVIDENCE, 'readonly', (store) => store.get(toHex(hash)))
  return (found as Evidence | undefined) ?? null
}

/** Unfinished forms live here rather than in localStorage because they hold photos. */
export const drafts = {
  load: (key: string): Promise<unknown> => withStore(DRAFTS, 'readonly', (store) => store.get(key)),
  save: (key: string, value: unknown) =>
    withStore(DRAFTS, 'readwrite', (store) => store.put(value, key)),
  remove: (key: string) => withStore(DRAFTS, 'readwrite', (store) => store.delete(key)),
}
