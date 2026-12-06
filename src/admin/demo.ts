/**
 * Données de démonstration du tableau de bord d'administration.
 * Générées de façon déterministe (graine fixe) : aucune donnée réelle.
 * En production, ces chiffres viendront des tables de statistiques calculées chaque heure.
 */
import { addDays, todayISO } from '../lib/format'

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

export type Role = 'admin' | 'support' | 'finance' | 'produit'
export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrateur', support: 'Support', finance: 'Finance', produit: 'Produit et IA' }

export interface Member {
  id: string
  name: string
  email: string
  role: Role
  active: boolean
}

export interface DayStat {
  date: string
  signups: number
  actives: number
  opsText: number
  opsVoice: number
  opsManual: number
  validatedNoCorrection: number // parmi écrit + voix
  validatedAI: number
  noCorrText: number
  noCorrVoice: number
  corrAmount: number
  corrKind: number
  corrSpace: number
  corrCategory: number
  costTranscription: number // $
  costUnderstanding: number
  costAdvisor: number
  smsCount: number
}

export interface DemoUser {
  id: string
  name: string
  phone?: string
  email?: string
  signup: string
  lastSeen: string
  spaces: string[]
  plan: 'Gratuit' | 'Pro'
  appVersion: string
  device: 'Android' | 'iPhone'
  status: 'actif' | 'bloqué'
  consentImprove: boolean
  channel: 'téléphone' | 'e-mail'
}

export interface DemoOp {
  id: string
  userId: string
  date: string
  space: string
  kind: 'Entrée' | 'Sortie' | 'Transfert'
  amount: number
  payment: string
  category: string
  description: string
}

export interface DataRequest {
  id: string
  userId: string
  type: 'export' | 'suppression'
  requested: string
  deadline: string
  status: 'à traiter' | 'identité vérifiée' | 'en attente du manager' | 'terminée'
}

const FIRST = ['Aïcha', 'Koffi', 'Mariam', 'Yao', 'Adjoua', 'Moussa', 'Fatou', 'Ibrahim', 'Awa', 'Kouamé', 'Salimata', 'Didier', 'Nadège', 'Seydou', 'Affoué', 'Bakary', 'Clarisse', 'Lassina', 'Ange', 'Rokia']
const LAST = ['Koné', 'Traoré', 'Kouassi', 'N’Guessan', 'Bamba', 'Ouattara', 'Yao', 'Diabaté', 'Coulibaly', 'Kouadio']
const BUSINESSES = ['Boutique', 'Traiteur', 'Taxi', 'Élevage', 'Salon', 'Atelier couture', 'Maquis', 'Cabine']

export function buildDemo() {
  const r = rng(42)
  const today = todayISO()
  const days: DayStat[] = []
  for (let i = 89; i >= 0; i--) {
    const date = addDays(today, -i)
    const growth = 1 + (89 - i) / 60
    const weekday = new Date(date + 'T12:00').getDay()
    const wk = weekday === 0 ? 0.7 : 1
    const signups = Math.round((3 + r() * 5) * growth * wk)
    const actives = Math.round((18 + r() * 6) * growth * growth * wk)
    const opsText = Math.round(actives * (2.2 + r()))
    const opsVoice = Math.round(actives * (1.3 + r() * 0.8))
    const opsManual = Math.round(actives * (0.3 + r() * 0.3))
    const dip = i === 3 ? 0.08 : 0 // incident simulé il y a 3 jours
    const rateText = 0.92 - dip + (r() - 0.5) * 0.03
    const rateVoice = 0.86 - dip * 1.5 + (r() - 0.5) * 0.04
    const noCorrText = Math.round(opsText * rateText)
    const noCorrVoice = Math.round(opsVoice * rateVoice)
    const corrected = opsText + opsVoice - noCorrText - noCorrVoice
    const corrAmount = Math.round(corrected * 0.12)
    const corrKind = Math.round(corrected * 0.08)
    const corrSpace = Math.round(corrected * (0.38 + dip * 2))
    days.push({
      date,
      signups,
      actives,
      opsText,
      opsVoice,
      opsManual,
      validatedAI: opsText + opsVoice,
      validatedNoCorrection: noCorrText + noCorrVoice,
      noCorrText,
      noCorrVoice,
      corrAmount,
      corrKind,
      corrSpace,
      corrCategory: Math.max(0, corrected - corrAmount - corrKind - corrSpace),
      costTranscription: opsVoice * 0.0005,
      costUnderstanding: (opsText + opsVoice) * 0.0001,
      costAdvisor: actives * 0.0004 * (i < 30 ? 1 : 0.2),
      smsCount: Math.round(signups * 1.3 + actives * 0.05),
    })
  }

  const users: DemoUser[] = []
  for (let k = 0; k < 60; k++) {
    const name = `${FIRST[k % FIRST.length]} ${LAST[(k * 7) % LAST.length]}`
    const byPhone = r() < 0.78
    const signup = addDays(today, -Math.floor(r() * 85))
    const nb = r() < 0.55 ? 2 : r() < 0.8 ? 1 : 0
    const spaces = ['Perso', ...BUSINESSES.slice((k * 3) % 6, ((k * 3) % 6) + nb)]
    users.push({
      id: 'u' + (1000 + k),
      name,
      phone: byPhone ? `+225 07 ${String(10 + k).padStart(2, '0')} ${String(Math.floor(r() * 90 + 10))} ${String(Math.floor(r() * 90 + 10))} ${String(Math.floor(r() * 90 + 10))}` : undefined,
      email: byPhone ? undefined : `${FIRST[k % FIRST.length].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}.${k}@exemple.ci`,
      signup,
      lastSeen: addDays(today, -Math.floor(r() * Math.min(20, 1 + (Number(today.replace(/-/g, '')) - Number(signup.replace(/-/g, '')))))),
      spaces,
      plan: r() < 0.06 ? 'Pro' : 'Gratuit',
      appVersion: r() < 0.8 ? '1.0.3' : '1.0.2',
      device: r() < 0.88 ? 'Android' : 'iPhone',
      status: k === 4 ? 'bloqué' : 'actif',
      consentImprove: r() < 0.45,
      channel: byPhone ? 'téléphone' : 'e-mail',
    })
  }

  const CATS_IN = ['Vente', 'Vente', 'Prestation', 'Salaire']
  const CATS_OUT = ['Achat marchandises', 'Carburant', 'Transport', 'Loyer', 'Nourriture', 'Téléphone et internet', 'Salaires']
  const PAY = ['Espèces', 'Espèces', 'Wave', 'Orange Money', 'MTN MoMo']
  const opsFor = (u: DemoUser): DemoOp[] => {
    const rr = rng(Number(u.id.slice(1)))
    const list: DemoOp[] = []
    let d = u.signup
    let n = 0
    while (d <= today && n < 120) {
      const count = Math.floor(rr() * 4)
      for (let j = 0; j < count; j++) {
        const space = u.spaces[Math.floor(rr() * u.spaces.length)]
        const t = rr()
        const kind = t < 0.45 ? 'Entrée' : t < 0.93 ? 'Sortie' : 'Transfert'
        const category = kind === 'Entrée' ? (space === 'Perso' ? 'Salaire' : CATS_IN[Math.floor(rr() * 3)]) : kind === 'Sortie' ? CATS_OUT[Math.floor(rr() * CATS_OUT.length)] : 'Retrait du propriétaire'
        const amount = Math.round((kind === 'Entrée' && category === 'Salaire' ? 150000 + rr() * 150000 : 500 + rr() * 40000) / 500) * 500
        list.push({ id: `${u.id}-${n}`, userId: u.id, date: d, space: kind === 'Transfert' ? `${u.spaces[1] ?? 'Perso'} → Perso` : space, kind, amount, payment: PAY[Math.floor(rr() * PAY.length)], category, description: kind === 'Transfert' ? 'Retrait du propriétaire' : category })
        n++
      }
      d = addDays(d, 1 + Math.floor(rr() * 2))
    }
    return list.reverse()
  }

  const requests: DataRequest[] = [
    { id: 'r1', userId: users[7].id, type: 'suppression', requested: addDays(today, -2), deadline: addDays(today, 28), status: 'à traiter' },
    { id: 'r2', userId: users[12].id, type: 'export', requested: addDays(today, -1), deadline: addDays(today, 29), status: 'à traiter' },
    { id: 'r3', userId: users[20].id, type: 'suppression', requested: addDays(today, -6), deadline: addDays(today, 24), status: 'en attente du manager' },
    { id: 'r4', userId: users[3].id, type: 'export', requested: addDays(today, -15), deadline: addDays(today, 15), status: 'terminée' },
  ]

  const members: Member[] = [
    { id: 'm1', name: 'Mael', email: 'mael@monlaen.ci', role: 'admin', active: true },
    { id: 'm2', name: 'Awa', email: 'awa@monlaen.ci', role: 'support', active: true },
    { id: 'm3', name: 'Koné', email: 'kone@monlaen.ci', role: 'finance', active: true },
    { id: 'm4', name: 'Yao', email: 'yao@monlaen.ci', role: 'produit', active: true },
  ]

  return { days, users, opsFor, requests, members }
}

export type Demo = ReturnType<typeof buildDemo>
