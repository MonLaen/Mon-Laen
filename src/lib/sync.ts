/**
 * Synchronisation avec le serveur (Supabase), « le téléphone d'abord » :
 * - chaque modification locale est notée dans une file d'envoi (persistée) ;
 * - au retour du réseau, la file est envoyée puis les changements des autres appareils sont récupérés ;
 * - en cas de conflit, la dernière modification gagne.
 */
import { db } from './db'
import { getSupabase, serverMode } from './auth'

type Kind = 'spaces' | 'operations' | 'history' | 'cash' | 'reminders' | 'advisor' | 'learned' | 'meta'
const KINDS: Kind[] = ['spaces', 'operations', 'history', 'cash', 'reminders', 'advisor', 'learned', 'meta']
const SYNCED_META = new Set(['profile', 'recentPhrases'])
const OUTBOX_KEY = 'monlaen:outbox'
const PULL_KEY = 'monlaen:lastPull'

let applyingRemote = false
const outbox = new Set<string>(JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]'))
const listeners = new Set<() => void>()
let status: { pending: number; syncing: boolean; lastSync: string | null; error: string | null } = { pending: outbox.size, syncing: false, lastSync: localStorage.getItem('monlaen:lastSync'), error: null }

function emit() {
  status = { ...status, pending: outbox.size }
  listeners.forEach((l) => l())
}
export function subscribeSync(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function syncStatus() {
  return status
}

function save() {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify([...outbox]))
  emit()
}

let timer: number | undefined
function schedule(ms = 1500) {
  if (!serverMode) return
  clearTimeout(timer)
  timer = window.setTimeout(() => void syncNow(), ms)
}

/** clé serveur d'un enregistrement local */
function remoteId(kind: Kind, obj: Record<string, unknown>, pk: unknown): string {
  if (kind === 'history') return `${obj.opId}|${obj.at}|${obj.field}`
  if (kind === 'advisor') return String(obj.at)
  return String(pk)
}

function mark(kind: Kind, id: string) {
  if (applyingRemote) return
  if (kind === 'meta' && !SYNCED_META.has(id.split('|')[0])) return
  outbox.add(`${kind}|${id}`)
  save()
  schedule()
}

export function installSyncHooks() {
  if (!serverMode) return
  for (const kind of KINDS) {
    const table = db.table(kind)
    table.hook('creating', function (pk, obj) {
      if (kind === 'history' || kind === 'advisor') mark(kind, remoteId(kind, obj, pk))
      else mark(kind, String(pk ?? (obj as Record<string, unknown>)[table.schema.primKey.keyPath as string]))
    })
    table.hook('updating', function (_mods, pk, obj) {
      if (kind === 'history' || kind === 'advisor') mark(kind, remoteId(kind, obj as Record<string, unknown>, pk))
      else mark(kind, String(pk))
    })
    table.hook('deleting', function (pk, obj) {
      if (kind === 'history' || kind === 'advisor') mark(kind, remoteId(kind, obj as Record<string, unknown>, pk))
      else mark(kind, String(pk))
    })
  }
  // Première connexion sur cet appareil (code ou lien e-mail) : envoyer ce qui existe déjà
  // (chargé un peu après l'ouverture pour ne pas la ralentir)
  setTimeout(() => getSupabase().then((sb) =>
    sb?.auth.onAuthStateChange((ev, session) => {
      // SIGNED_IN : connexion par code ; INITIAL_SESSION : retour par le lien de l'e-mail
      if ((ev === 'SIGNED_IN' || (ev === 'INITIAL_SESSION' && session)) && !localStorage.getItem(PULL_KEY)) void markAllDirty().then(() => syncNow())
    }),
  ), 1200)
  window.addEventListener('online', () => schedule(200))
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && schedule(200))
  window.setInterval(() => navigator.onLine && document.visibilityState === 'visible' && void syncNow(), 60_000)
}

/** Première connexion d'un téléphone qui avait déjà des données : tout envoyer */
export async function markAllDirty() {
  for (const kind of KINDS) {
    const rows = await db.table(kind).toArray()
    for (const r of rows) {
      if (kind === 'meta' && !SYNCED_META.has(r.key)) continue
      const pk = kind === 'meta' ? r.key : kind === 'learned' ? r.word : r.id
      outbox.add(`${kind}|${remoteId(kind, r, pk)}`)
    }
  }
  save()
}

async function readLocal(kind: Kind, id: string): Promise<unknown | undefined> {
  const t = db.table(kind)
  if (kind === 'history') {
    const [opId, at, field] = id.split('|')
    return (await db.history.where('opId').equals(opId).filter((h) => h.at === at && h.field === field).first()) ?? undefined
  }
  if (kind === 'advisor') return db.advisor.where('at').equals(id).first()
  return t.get(id)
}

async function writeLocal(kind: Kind, id: string, data: Record<string, unknown> | null) {
  if (kind === 'history' || kind === 'advisor') {
    const existing = (await readLocal(kind, id)) as { id?: number } | undefined
    if (!data) {
      if (existing?.id) await db.table(kind).delete(existing.id)
      return
    }
    const { id: _local, ...rest } = data
    void _local
    if (existing?.id) await db.table(kind).put({ ...rest, id: existing.id })
    else await db.table(kind).add(rest)
    return
  }
  if (!data) await db.table(kind).delete(id)
  else await db.table(kind).put(data)
}

let running: Promise<void> | null = null
export function syncNow(): Promise<void> {
  if (!serverMode || !navigator.onLine) return Promise.resolve()
  if (running) return running
  running = (async () => {
    const supabase = await getSupabase()
    const { data: sess } = await supabase!.auth.getSession()
    if (!sess.session) return
    status = { ...status, syncing: true, error: null }
    emit()
    try {
      // 1. envoyer
      const keys = [...outbox]
      for (let i = 0; i < keys.length; i += 200) {
        const batch = keys.slice(i, i + 200)
        const rows = []
        for (const k of batch) {
          const [kind, ...rest] = k.split('|')
          const id = rest.join('|')
          const val = await readLocal(kind as Kind, id)
          const clean = val && typeof val === 'object' ? stripBlobs(val as Record<string, unknown>) : null
          rows.push({ kind, id, data: clean ?? {}, deleted: !clean })
        }
        const { error } = await supabase!.from('records').upsert(rows, { onConflict: 'owner,kind,id' })
        if (error) throw error
        batch.forEach((k) => outbox.delete(k))
        save()
      }
      // 2. recevoir
      const since = localStorage.getItem(PULL_KEY) ?? '1970-01-01T00:00:00Z'
      let last = since
      for (;;) {
        const { data, error } = await supabase!.from('records').select('kind,id,data,deleted,updated_at').gt('updated_at', last).order('updated_at').limit(500)
        if (error) throw error
        if (!data?.length) break
        applyingRemote = true
        try {
          for (const r of data) {
            if (outbox.has(`${r.kind}|${r.id}`)) continue // modification locale plus récente en attente
            await writeLocal(r.kind as Kind, r.id, r.deleted ? null : r.data)
          }
        } finally {
          applyingRemote = false
        }
        last = data[data.length - 1].updated_at
        if (data.length < 500) break
      }
      localStorage.setItem(PULL_KEY, last)
      const now = new Date().toISOString()
      localStorage.setItem('monlaen:lastSync', now)
      status = { ...status, syncing: false, lastSync: now }
    } catch (e) {
      status = { ...status, syncing: false, error: e instanceof Error ? e.message : 'Erreur de synchronisation' }
    } finally {
      emit()
      running = null
    }
  })()
  return running
}

function stripBlobs(o: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) if (!(v instanceof Blob)) out[k] = v
  return out
}

/** Données du serveur pour ce compte : y a-t-il déjà un profil ? (nouvel appareil) */
export async function hasRemoteProfile(): Promise<boolean> {
  const supabase = await getSupabase()
  if (!supabase) return false
  const { data } = await supabase.from('records').select('id').eq('kind', 'meta').eq('id', 'profile').eq('deleted', false).limit(1)
  return !!data?.length
}

export async function resetSyncState() {
  outbox.clear()
  localStorage.removeItem(OUTBOX_KEY)
  localStorage.removeItem(PULL_KEY)
  localStorage.removeItem('monlaen:lastSync')
  emit()
}

import { useSyncExternalStore } from 'react'
export function useSyncStatus() {
  return useSyncExternalStore(subscribeSync, syncStatus)
}
