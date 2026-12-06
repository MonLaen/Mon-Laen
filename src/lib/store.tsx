import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, DEFAULT_SETTINGS, updateSettings } from './db'
import type { Draft, Operation, Profile, Settings, Space } from './types'

export type FlowStep = 'compose' | 'voice' | 'clarify' | 'confirm' | 'success' | 'manual'

export interface Flow {
  step: FlowStep
  text: string
  drafts: Draft[]
  index: number // carte en cours
  saved: Operation[]
  edited: boolean[]
  analyzing?: boolean
}

interface AppState {
  ready: boolean
  profile: Profile | null
  spaces: Space[] // non archivés, triés
  allSpaces: Space[]
  ops: Operation[]
  settings: Settings
  filter: string | 'all' // espace sélectionné en haut de l'écran
  setFilter: (f: string | 'all') => void
  hidden: boolean
  toggleHidden: () => void
  online: boolean
  pendingCount: number
  flow: Flow | null
  setFlow: (f: Flow | null) => void
  openComposer: (text?: string, step?: FlowStep) => void
  spaceById: (id?: string | null) => Space | undefined
  toast: string | null
  showToast: (t: string) => void
}

const Ctx = createContext<AppState | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const profile = useLiveQuery(async () => ((await db.meta.get('profile'))?.value as Profile) ?? null, [], undefined)
  const allSpaces = useLiveQuery(() => db.spaces.orderBy('order').toArray(), [], undefined)
  const ops = useLiveQuery(() => db.operations.toArray(), [], undefined)
  const settingsRaw = useLiveQuery(async () => (await db.meta.get('settings'))?.value as Partial<Settings> | undefined, [], null)
  const pendingCount = useLiveQuery(() => db.pending.count(), [], 0)
  const [filter, setFilter] = useState<string | 'all'>('all')
  const [online, setOnline] = useState(navigator.onLine)
  const [flow, setFlow] = useState<Flow | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...(settingsRaw ?? {}) }), [settingsRaw])
  const spaces = useMemo(() => (allSpaces ?? []).filter((s) => !s.archived), [allSpaces])

  const value: AppState = {
    ready: profile !== undefined && allSpaces !== undefined && ops !== undefined && settingsRaw !== null,
    profile: profile ?? null,
    spaces,
    allSpaces: allSpaces ?? [],
    ops: ops ?? [],
    settings,
    filter,
    setFilter,
    hidden: settings.hideAmounts,
    toggleHidden: () => updateSettings({ hideAmounts: !settings.hideAmounts }),
    online,
    pendingCount: pendingCount ?? 0,
    flow,
    setFlow,
    openComposer: (text = '', step = 'compose') => setFlow({ step, text, drafts: [], index: 0, saved: [], edited: [] }),
    spaceById: (id) => (allSpaces ?? []).find((s) => s.id === id),
    toast,
    showToast: (t) => {
      setToast(t)
      setTimeout(() => setToast((x) => (x === t ? null : x)), 2600)
    },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApp() {
  const c = useContext(Ctx)
  if (!c) throw new Error('AppProvider manquant')
  return c
}
