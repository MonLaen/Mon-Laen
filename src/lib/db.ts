import Dexie, { type Table } from 'dexie'
import type { AdvisorQuestion, CashDay, HistoryEntry, Learned, Operation, PendingPhrase, Profile, Reminder, Settings, Space } from './types'
import { uid } from './format'

export interface Meta {
  key: string
  value: unknown
}

export interface AccessLog {
  id?: number
  member: string
  at: string
  reason: string
}

class MonLaenDB extends Dexie {
  spaces!: Table<Space, string>
  operations!: Table<Operation, string>
  history!: Table<HistoryEntry, number>
  cash!: Table<CashDay, string>
  pending!: Table<PendingPhrase, number>
  learned!: Table<Learned, string>
  reminders!: Table<Reminder, string>
  advisor!: Table<AdvisorQuestion, number>
  meta!: Table<Meta, string>
  accessLog!: Table<AccessLog, number>

  constructor() {
    super('monlaen')
    this.version(1).stores({
      spaces: 'id, type, order',
      operations: 'id, spaceId, toSpaceId, date, kind, status, createdAt',
      history: '++id, opId, at',
      cash: 'id, spaceId, date',
      pending: '++id, createdAt',
      learned: 'word',
      reminders: 'id, spaceId',
      advisor: '++id, at',
      meta: 'key',
      accessLog: '++id, at',
    })
  }
}

export const db = new MonLaenDB()

export const DEFAULT_SETTINGS: Settings = {
  eveningHour: '20:00',
  dailyReminder: true,
  alerts: true,
  hideAmounts: false,
  useDefaultSpace: false,
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const r = await db.meta.get(key)
  return (r?.value as T) ?? fallback
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value })
}

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await getMeta<Partial<Settings>>('settings', {})) }
}

export async function updateSettings(patch: Partial<Settings>) {
  const s = await getSettings()
  await setMeta('settings', { ...s, ...patch })
}

export async function getProfile(): Promise<Profile | null> {
  return getMeta<Profile | null>('profile', null)
}

export async function saveProfile(p: Profile) {
  await setMeta('profile', p)
}

export const SPACE_COLORS = ['#1f7a52', '#c27c0e', '#2f5fb3', '#9c3f8c', '#c2410c', '#0e7490', '#4d7c0f']

export function newSpace(partial: Partial<Space> & Pick<Space, 'type' | 'name'>, order: number): Space {
  const now = new Date().toISOString()
  return {
    id: uid(),
    description: '',
    nicknames: [],
    color: SPACE_COLORS[order % SPACE_COLORS.length],
    icon: partial.type === 'perso' ? '👤' : '🏪',
    currency: 'XOF',
    archived: false,
    paymentMethods: [
      { type: 'cash', initialBalance: 0 },
      { type: 'wave', initialBalance: 0 },
      { type: 'orange', initialBalance: 0 },
    ],
    order,
    createdAt: now,
    updatedAt: now,
    ...partial,
  }
}

export async function recentPhrases(): Promise<string[]> {
  return getMeta<string[]>('recentPhrases', [])
}

export async function pushRecentPhrase(p: string) {
  const list = (await recentPhrases()).filter((x) => x !== p)
  list.unshift(p)
  await setMeta('recentPhrases', list.slice(0, 8))
}

/** Supprime toutes les données locales (compte supprimé) */
export async function wipeAll() {
  await db.delete()
  localStorage.clear()
}

export async function exportAll() {
  const [spaces, operations, history, cash, reminders, advisor, meta, accessLog] = await Promise.all([
    db.spaces.toArray(),
    db.operations.toArray(),
    db.history.toArray(),
    db.cash.toArray(),
    db.reminders.toArray(),
    db.advisor.toArray(),
    db.meta.toArray(),
    db.accessLog.toArray(),
  ])
  return { app: 'Mon Laen', exportedAt: new Date().toISOString(), spaces, operations, history, cash, reminders, advisor, meta: meta.filter((m) => m.key !== 'settings' || true), accessLog }
}
