// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'

// Faux serveur Supabase en mémoire (table records, RLS simulée pour un utilisateur)
const server: { kind: string; id: string; data: unknown; deleted: boolean; updated_at: string }[] = []
let clock = 0
const fake = {
  auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
  from: () => ({
    upsert: async (rows: { kind: string; id: string; data: unknown; deleted: boolean }[]) => {
      for (const r of rows) {
        const i = server.findIndex((s) => s.kind === r.kind && s.id === r.id)
        const row = { ...r, updated_at: new Date(1_800_000_000_000 + ++clock * 1000).toISOString() }
        if (i >= 0) server[i] = row
        else server.push(row)
      }
      return { error: null }
    },
    select: () => {
      let since = ''
      const q = {
        gt: (_c: string, v: string) => ((since = v), q),
        order: () => q,
        limit: async () => ({ data: server.filter((s) => s.updated_at > since).sort((a, b) => a.updated_at.localeCompare(b.updated_at)), error: null }),
      }
      return q
    },
  }),
}
vi.mock('./auth', () => ({ serverMode: true, getSupabase: async () => fake }))

describe('synchronisation', () => {
  it('envoie les modifications locales puis récupère celles des autres appareils', async () => {
    const { db, newSpace } = await import('./db')
    const sync = await import('./sync')
    sync.installSyncHooks()
    const sp = newSpace({ type: 'perso', name: 'Perso' }, 0)
    await db.spaces.add(sp)
    await db.history.add({ opId: 'x', field: 'amount', oldValue: '1', newValue: '2', at: '2026-01-01T00:00:00Z' })
    await db.meta.put({ key: 'settings', value: { pinHash: 'secret' } })
    await db.meta.put({ key: 'profile', value: { name: 'Aïcha' } })
    expect(sync.syncStatus().pending).toBe(3) // les réglages (PIN) restent sur le téléphone
    await sync.syncNow()
    expect(sync.syncStatus().pending).toBe(0)
    expect(server.map((s) => s.kind).sort()).toEqual(['history', 'meta', 'spaces'])
    // un autre appareil ajoute une opération
    server.push({ kind: 'operations', id: 'op-remote', data: { id: 'op-remote', amount: 5000, spaceId: sp.id, date: '2026-01-02', status: 'valid' }, deleted: false, updated_at: new Date(1_900_000_000_000).toISOString() })
    await sync.syncNow()
    expect((await db.operations.get('op-remote'))?.amount).toBe(5000)
    expect(sync.syncStatus().pending).toBe(0) // ce qui vient du serveur n'est pas renvoyé
    // l'historique déjà présent n'est pas dupliqué
    expect(await db.history.count()).toBe(1)
    // suppression locale propagée
    await db.operations.delete('op-remote')
    await sync.syncNow()
    expect(server.find((s) => s.id === 'op-remote')?.deleted).toBe(true)
  })
})
