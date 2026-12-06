/**
 * Compréhension des phrases : Mistral via la fonction serveur « analyze » quand le réseau et le serveur
 * sont disponibles, sinon l'analyseur local (hors connexion, ou si l'IA n'est pas encore configurée).
 */
import { getSupabase, serverMode } from './auth'
import { parseSentence, type ParseContext } from './parser'
import { todayISO, PAYMENT_LABELS } from './format'
import { CATEGORIES } from './categories'
import type { Draft, OpKind, PaymentType } from './types'

let remoteDisabledUntil = 0

interface RemoteOp {
  kind?: OpKind
  amount?: number | null
  spaceId?: string | null
  toSpaceId?: string | null
  payment?: PaymentType | null
  category?: string
  date?: string
  description?: string
  party?: string | null
  uncertain?: string[]
}

export async function analyze(text: string, ctx: ParseContext): Promise<{ drafts: Draft[]; engine: 'ia' | 'local' }> {
  const local = () => ({ drafts: parseSentence(text, ctx), engine: 'local' as const })
  if (!serverMode || !navigator.onLine || Date.now() < remoteDisabledUntil) return local()
  try {
    const supabase = await getSupabase()
    const { data: s } = await supabase!.auth.getSession()
    if (!s.session) return local()
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 6000)
    const { data, error } = await supabase!.functions.invoke('analyze', {
      body: { text, today: ctx.today ?? todayISO(), spaces: ctx.spaces.filter((x) => !x.archived).map((x) => ({ id: x.id, name: x.name, type: x.type, nicknames: x.nicknames })) },
      signal: ctrl.signal,
    })
    clearTimeout(t)
    if (error || !data?.operations) {
      // IA pas configurée ou en panne : on réessaiera dans 10 minutes
      remoteDisabledUntil = Date.now() + 10 * 60 * 1000
      return local()
    }
    const ops = data.operations as RemoteOp[]
    if (!ops.length) return local()
    const ids = new Set(ctx.spaces.map((x) => x.id))
    const today = ctx.today ?? todayISO()
    const drafts: Draft[] = ops.map((o) => {
      const kind: OpKind = o.kind === 'in' || o.kind === 'out' || o.kind === 'transfer' ? o.kind : 'out'
      const validCat = CATEGORIES.find((c) => c.kind === kind && c.name === o.category)
      const unc = new Set(o.uncertain ?? [])
      const payment = o.payment && o.payment in PAYMENT_LABELS ? o.payment : 'cash'
      const spaceId = o.spaceId && ids.has(o.spaceId) ? o.spaceId : null
      const toSpaceId = o.toSpaceId && ids.has(o.toSpaceId) ? o.toSpaceId : null
      return {
        kind,
        amount: typeof o.amount === 'number' && o.amount > 0 ? Math.round(o.amount) : null,
        spaceId,
        toSpaceId: kind === 'transfer' ? toSpaceId : undefined,
        payment,
        toPayment: kind === 'transfer' ? payment : undefined,
        category: validCat?.name ?? (kind === 'in' ? 'Vente' : kind === 'out' ? 'Divers' : 'Transfert'),
        date: o.date && /^\d{4}-\d{2}-\d{2}$/.test(o.date) && o.date <= today ? o.date : today,
        description: (o.description ?? '').slice(0, 80) || (validCat?.name ?? ''),
        party: o.party ?? undefined,
        originalText: text,
        source: ctx.source ?? 'text',
        uncertain: {
          amount: unc.has('amount') || !o.amount,
          kind: unc.has('kind'),
          space: unc.has('space') || !spaceId,
          payment: unc.has('payment') || !o.payment,
          category: unc.has('category') || !validCat,
        },
      }
    })
    return { drafts, engine: 'ia' }
  } catch {
    return local()
  }
}
