import { hashEvidence, toHex, type Evidence } from './evidence'

const STORE = 'evidence'

/** Fires `saved`, so evidence already on screen appears once it is imported. */
export const evidenceEvents = new EventTarget()

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function open(): Promise<IDBDatabase> {
  const req = indexedDB.open('caucao-clara', 1)
  req.onupgradeneeded = () => req.result.createObjectStore(STORE)
  return request(req)
}

/** Stores the evidence under its hash and returns the hash to put on chain. */
export async function saveEvidence(evidence: Evidence): Promise<Uint8Array> {
  const hash = await hashEvidence(evidence)
  const db = await open()
  try {
    await request(db.transaction(STORE, 'readwrite').objectStore(STORE).put(evidence, toHex(hash)))
  } finally {
    db.close()
  }
  evidenceEvents.dispatchEvent(new Event('saved'))
  return hash
}

export async function loadEvidence(hash: Uint8Array): Promise<Evidence | null> {
  const db = await open()
  try {
    const found = await request(db.transaction(STORE).objectStore(STORE).get(toHex(hash)))
    return (found as Evidence | undefined) ?? null
  } finally {
    db.close()
  }
}
