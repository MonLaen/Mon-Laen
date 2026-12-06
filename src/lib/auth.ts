/**
 * Connexion par code (SMS ou e-mail).
 * - Si VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY sont définis : vrai code via Supabase Auth.
 * - Sinon (mode local, sans serveur) : un code de démonstration est affiché à l'écran.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const serverMode = !!(url && key)
/** Les SMS demandent un fournisseur (Twilio…) configuré dans Supabase */
export const smsEnabled = !serverMode || import.meta.env.VITE_SMS_ENABLED === 'true'

let client: SupabaseClient | null = null
export async function getSupabase(): Promise<SupabaseClient | null> {
  if (!serverMode) return null
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js')
    client = createClient(url!, key!, { auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  }
  return client
}

let demoCode = ''

export async function sendCode(contact: string, type: 'phone' | 'email'): Promise<{ demoCode?: string; error?: string }> {
  const supabase = await getSupabase()
  if (supabase) {
    const { error } = type === 'phone' ? await supabase.auth.signInWithOtp({ phone: contact }) : await supabase.auth.signInWithOtp({ email: contact, options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + '/' } })
    return error ? { error: error.message } : {}
  }
  demoCode = String(Math.floor(100000 + Math.random() * 900000))
  return { demoCode }
}

export async function verifyCode(contact: string, type: 'phone' | 'email', code: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await getSupabase()
  if (supabase) {
    const { error } = type === 'phone' ? await supabase.auth.verifyOtp({ phone: contact, token: code, type: 'sms' }) : await supabase.auth.verifyOtp({ email: contact, token: code, type: 'email' })
    return error ? { ok: false, error: 'Code incorrect ou expiré.' } : { ok: true }
  }
  return code === demoCode ? { ok: true } : { ok: false, error: 'Code incorrect.' }
}

export async function signOut() {
  const supabase = await getSupabase()
  if (supabase) await supabase.auth.signOut()
}

export async function hashPin(pin: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('monlaen:' + pin))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function currentUserId(): Promise<string | null> {
  const supabase = await getSupabase()
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}
