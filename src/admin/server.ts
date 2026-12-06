/**
 * Tableau de bord branché sur le vrai serveur Supabase.
 * Toutes les lectures passent par des fonctions protégées (admin_*) :
 * seuls les e-mails inscrits dans admin_members y ont accès.
 */
import { getSupabase, serverMode } from '../lib/auth'
import type { DataRequest, DayStat, DemoOp, DemoUser, Member } from './demo'

export const live = serverMode

export interface LiveLog {
  at: string
  who: string
  role: Member['role']
  action: string
  target?: string
}

export interface LiveData {
  me: Member
  days: DayStat[]
  users: DemoUser[]
  requests: DataRequest[]
  members: Member[]
  log: LiveLog[]
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const sb = await getSupabase()
  if (!sb) throw new Error('Serveur non configuré')
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(error.code === '42501' ? 'forbidden' : error.message)
  return data as T
}

export async function loadData(): Promise<LiveData> {
  const raw = await rpc<{ me: { email: string; name: string; role: Member['role']; active: boolean }; days: DayStat[]; users: DemoUser[]; requests: DataRequest[]; members: Member[]; log: LiveLog[] }>('admin_data')
  return {
    ...raw,
    me: { id: raw.me.email, email: raw.me.email, name: raw.me.name, role: raw.me.role, active: raw.me.active },
    users: raw.users.map((u) => ({ ...u, phone: u.phone || undefined, email: u.email || undefined })),
    log: raw.log.map((l) => ({ ...l, target: l.target ?? undefined })),
  }
}

export const userOps = (userId: string, reason: string) => rpc<DemoOp[]>('admin_user_ops', { p_user: userId, p_reason: reason })
export const logAction = (action: string, target?: string) => rpc<void>('admin_log_action', { p_action: action, p_target: target ?? null }).catch(() => undefined)
export const setRequest = (id: string, status: string) => rpc<void>('admin_set_request', { p_id: Number(id), p_status: status })
export const saveMember = (m: Member) => rpc<void>('admin_save_member', { p_email: m.email, p_name: m.name, p_role: m.role, p_active: m.active })

export async function resendCode(email: string) {
  const sb = await getSupabase()
  return sb?.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
}

export async function signOutAdmin() {
  const sb = await getSupabase()
  await sb?.auth.signOut()
}

export async function hasSession() {
  const sb = await getSupabase()
  const { data } = (await sb?.auth.getSession()) ?? { data: { session: null } }
  return !!data.session
}
