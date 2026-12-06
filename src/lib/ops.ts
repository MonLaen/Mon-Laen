import { db, pushRecentPhrase, setMeta, getMeta } from './db'
import { significantWords } from './parser'
import { uid, todayISO, addDays, monthKey } from './format'
import type { Draft, Operation, OpKind, Space, PaymentType } from './types'

export async function saveDraft(d: Draft, edited: boolean): Promise<Operation> {
  const now = new Date().toISOString()
  const op: Operation = {
    id: uid(),
    kind: d.kind as OpKind,
    amount: d.amount ?? 0,
    currency: 'XOF',
    spaceId: d.spaceId!,
    toSpaceId: d.kind === 'transfer' ? d.toSpaceId ?? undefined : undefined,
    payment: d.payment,
    toPayment: d.kind === 'transfer' ? d.toPayment ?? d.payment : undefined,
    category: d.category,
    date: d.date,
    description: d.description,
    party: d.party,
    source: d.source,
    originalText: d.source === 'manual' ? undefined : d.originalText,
    confidence: Object.values(d.uncertain).some(Boolean) ? 0.6 : 0.95,
    corrected: edited,
    status: 'valid',
    createdAt: now,
    updatedAt: now,
  }
  await db.operations.add(op)
  if (d.source !== 'manual' && d.originalText) await pushRecentPhrase(d.originalText)
  return op
}

/** Retient la correction de catégorie pour les prochaines phrases similaires */
export async function learnCategory(text: string, kind: OpKind, category: string) {
  const words = significantWords(text).slice(0, 3)
  await db.learned.bulkPut(words.map((word) => ({ word, kind, category })))
}

export async function updateOperation(op: Operation, patch: Partial<Operation>) {
  const at = new Date().toISOString()
  const entries = Object.entries(patch)
    .filter(([k, v]) => k !== 'corrected' && (op as unknown as Record<string, unknown>)[k] !== v)
    .map(([field, v]) => ({ opId: op.id, field, oldValue: String((op as unknown as Record<string, unknown>)[field] ?? ''), newValue: String(v ?? ''), at }))
  if (!entries.length) return
  await db.transaction('rw', db.operations, db.history, async () => {
    await db.operations.update(op.id, { ...patch, updatedAt: at })
    await db.history.bulkAdd(entries)
  })
  if (patch.category && op.originalText && patch.category !== op.category) await learnCategory(op.originalText, op.kind, patch.category)
}

export async function cancelOperation(op: Operation) {
  await updateOperation(op, { status: 'cancelled' })
}

export async function deleteOperationHard(id: string) {
  await db.operations.delete(id)
}

// ---------- Calculs ----------

export interface Totals {
  in: number
  out: number
  result: number
  ownerOut: number // retraits du propriétaire
  ownerIn: number // apports du propriétaire
}

export function valid(ops: Operation[]) {
  return ops.filter((o) => o.status === 'valid')
}

/** Totaux pour un espace (ou tous si spaceId = null), entre deux dates incluses */
export function totals(ops: Operation[], spaceId: string | null, from?: string, to?: string): Totals {
  const t: Totals = { in: 0, out: 0, result: 0, ownerOut: 0, ownerIn: 0 }
  for (const o of valid(ops)) {
    if (from && o.date < from) continue
    if (to && o.date > to) continue
    if (o.kind === 'transfer') {
      if (spaceId === null) continue // les transferts s'annulent dans la vue « Tout »
      if (o.spaceId === spaceId) t.ownerOut += o.amount
      if (o.toSpaceId === spaceId) t.ownerIn += o.amount
      continue
    }
    if (spaceId !== null && o.spaceId !== spaceId) continue
    if (o.kind === 'in') t.in += o.amount
    else t.out += o.amount
  }
  t.result = t.in - t.out
  return t
}

/** Solde d'un espace (ou de tous) à partir des soldes initiaux et de toutes les opérations */
export function balance(ops: Operation[], spaces: Space[], spaceId: string | null, payment?: PaymentType, until?: string): number {
  let b = 0
  for (const s of spaces) {
    if (spaceId && s.id !== spaceId) continue
    for (const pm of s.paymentMethods) if (!payment || pm.type === payment) b += pm.initialBalance
  }
  for (const o of valid(ops)) {
    if (until && o.date > until) continue
    if (o.kind === 'transfer') {
      if (spaceId === null) continue
      if (o.spaceId === spaceId && (!payment || o.payment === payment)) b -= o.amount
      if (o.toSpaceId === spaceId && (!payment || (o.toPayment ?? o.payment) === payment)) b += o.amount
      continue
    }
    if (spaceId && o.spaceId !== spaceId) continue
    if (payment && o.payment !== payment) continue
    b += o.kind === 'in' ? o.amount : -o.amount
  }
  return b
}

export function periodRange(period: 'day' | 'week' | 'month', today = todayISO()): [string, string] {
  if (period === 'day') return [today, today]
  if (period === 'week') {
    const d = new Date(today + 'T12:00:00')
    return [addDays(today, -((d.getDay() + 6) % 7)), today]
  }
  return [today.slice(0, 8) + '01', today]
}

export function byCategory(ops: Operation[], spaceId: string | null, kind: 'in' | 'out', from: string, to: string) {
  const m = new Map<string, number>()
  for (const o of valid(ops)) {
    if (o.kind !== kind || o.date < from || o.date > to) continue
    if (spaceId && o.spaceId !== spaceId) continue
    m.set(o.category, (m.get(o.category) ?? 0) + o.amount)
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}

export function byPayment(ops: Operation[], spaceId: string | null, from: string, to: string) {
  const m = new Map<PaymentType, number>()
  for (const o of valid(ops)) {
    if (o.kind === 'transfer' || o.date < from || o.date > to) continue
    if (spaceId && o.spaceId !== spaceId) continue
    m.set(o.payment, (m.get(o.payment) ?? 0) + o.amount)
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}

/** Moyenne des montants d'un espace (pour l'alerte « montant inhabituel ») */
export function averageAmount(ops: Operation[], spaceId: string | null): number {
  const list = valid(ops).filter((o) => o.kind !== 'transfer' && (!spaceId || o.spaceId === spaceId))
  if (list.length < 5) return 0
  return list.reduce((a, o) => a + o.amount, 0) / list.length
}

export function categoryAverage(ops: Operation[], spaceId: string, category: string, excludeId?: string): number {
  const list = valid(ops).filter((o) => o.spaceId === spaceId && o.category === category && o.id !== excludeId && o.kind === 'out')
  if (list.length < 3) return 0
  return list.reduce((a, o) => a + o.amount, 0) / list.length
}

// ---------- Caisse ----------

export function cashMovements(ops: Operation[], spaceId: string, date: string) {
  let ins = 0
  let outs = 0
  for (const o of valid(ops)) {
    if (o.date !== date) continue
    if (o.kind === 'transfer') {
      if (o.spaceId === spaceId && o.payment === 'cash') outs += o.amount
      if (o.toSpaceId === spaceId && (o.toPayment ?? o.payment) === 'cash') ins += o.amount
      continue
    }
    if (o.spaceId !== spaceId || o.payment !== 'cash') continue
    if (o.kind === 'in') ins += o.amount
    else outs += o.amount
  }
  return { ins, outs }
}

export async function openingFor(spaceId: string, date: string): Promise<{ amount: number; confirmed: boolean; suggested: number | null }> {
  const today = await db.cash.get(`${spaceId}_${date}`)
  if (today) return { amount: today.opening, confirmed: true, suggested: today.opening }
  const prev = await db.cash.where('spaceId').equals(spaceId).filter((c) => c.date < date).sortBy('date')
  const last = prev[prev.length - 1]
  const suggested = last ? last.counted ?? last.opening : null
  return { amount: suggested ?? 0, confirmed: false, suggested }
}

// ---------- Rappels quotidiens / anti-doublon ----------

export async function markNotified(key: string) {
  const list = await getMeta<string[]>('notified', [])
  if (!list.includes(key)) await setMeta('notified', [...list.slice(-50), key])
}

export async function wasNotified(key: string) {
  return (await getMeta<string[]>('notified', [])).includes(key)
}

export function currentMonth() {
  return monthKey(todayISO())
}
