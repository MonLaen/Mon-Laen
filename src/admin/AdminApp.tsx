import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { buildDemo, ROLE_LABEL, type DataRequest, type Demo, type DemoOp, type DemoUser, type Member, type Role } from './demo'
import * as server from './server'
import type { LiveData } from './server'
import { Chart } from './Chart'
import { addDays, num, todayISO, stripAccents } from '../lib/format'

// ---------- Persistance locale (journal non modifiable, équipe, réglages) ----------

interface LogEntry {
  at: string
  who: string
  role: Role
  action: string
  target?: string
}

const load = <T,>(k: string, f: T): T => {
  try {
    return JSON.parse(localStorage.getItem('admin:' + k) ?? '') as T
  } catch {
    return f
  }
}
const save = (k: string, v: unknown) => localStorage.setItem('admin:' + k, JSON.stringify(v))

// Source des chiffres : démonstration, ou vraies données du serveur (voir server.ts)
let demo: Demo = buildDemo()
let days = demo.days
let LIVE: LiveData | null = null
export function setLiveData(d: LiveData) {
  LIVE = d
  demo = { days: d.days, users: d.users, requests: d.requests, members: d.members, opsFor: () => [] }
  days = d.days
}
const IDLE_MS = 30 * 60 * 1000

type Module = 'overview' | 'activity' | 'quality' | 'costs' | 'support' | 'requests' | 'team'
const MODULES: { id: Module; label: string; roles: Role[] }[] = [
  { id: 'overview', label: 'Vue d’ensemble', roles: ['admin', 'support', 'finance', 'produit'] },
  { id: 'activity', label: 'Activité', roles: ['admin', 'support'] },
  { id: 'quality', label: 'Qualité de l’IA', roles: ['admin', 'produit'] },
  { id: 'costs', label: 'Coûts et revenus', roles: ['admin', 'finance'] },
  { id: 'support', label: 'Support', roles: ['admin', 'support'] },
  { id: 'requests', label: 'Demandes de données', roles: ['admin', 'support'] },
  { id: 'team', label: 'Équipe et journal', roles: ['admin'] },
]

const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0)
const usd = (v: number) => `${v.toFixed(v < 1 ? 3 : 2)} $`
const short = (iso: string) => `${Number(iso.slice(8))}/${iso.slice(5, 7)}`
const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ')

function Card({ title, children, right, className }: { title?: string; children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-white p-4', className)}>
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h3 className="font-extrabold">{title}</h3>}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

function Btn({ children, onClick, variant = 'primary', disabled, className }: { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; className?: string }) {
  const v = { primary: 'bg-brand text-white', secondary: 'border border-line bg-white', danger: 'border border-out/40 bg-white text-out' }[variant]
  return (
    <button disabled={disabled} onClick={onClick} className={cx('h-10 rounded-xl px-4 text-sm font-bold disabled:opacity-40', v, className)}>
      {children}
    </button>
  )
}

function Stat({ label, value, prev, good = 'up', fmt = (v: number) => num(v) }: { label: string; value: number; prev: number; good?: 'up' | 'down'; fmt?: (v: number) => string }) {
  const delta = prev ? ((value - prev) / prev) * 100 : 0
  const isGood = good === 'up' ? delta >= 0 : delta <= 0
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular">{fmt(value)}</p>
      <p className={cx('text-sm font-bold', isGood ? 'text-in' : 'text-out')}>
        {delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(1)} % <span className="font-normal text-muted">vs semaine précédente</span>
      </p>
    </div>
  )
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">{title}</h3>
          <button onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

const inputCls = 'h-10 w-full rounded-xl border border-line bg-white px-3 outline-none focus:border-brand'

// ---------- Connexion ----------

function Login({ members, onLogin }: { members: Member[]; onLogin: (m: Member) => void }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [err, setErr] = useState('')
  const member = members.find((m) => m.email === email.trim().toLowerCase())
  return (
    <div className="grid min-h-full place-items-center bg-[#111814] p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6">
        <p className="text-2xl font-extrabold">
          <span className="text-brand">mon</span> laen <span className="text-base font-bold text-muted">· administration</span>
        </p>
        {!code ? (
          <>
            <label className="mt-6 block text-sm font-bold">E-mail de l’équipe</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} className={cx(inputCls, 'mt-1')} placeholder="prenom@monlaen.ci" />
            {err && <p className="mt-2 text-sm text-out">{err}</p>}
            <Btn
              className="mt-4 w-full"
              onClick={() => {
                if (!member || !member.active) return setErr('Adresse inconnue ou compte désactivé.')
                setErr('')
                setCode(String(Math.floor(100000 + Math.random() * 900000)))
              }}
            >
              Recevoir un code
            </Btn>
            <div className="mt-6 rounded-xl bg-bg p-3 text-xs text-muted">
              Démonstration : comptes {members.filter((m) => m.active).map((m) => (
                <button key={m.id} className="mr-1 font-bold text-brand underline" onClick={() => setEmail(m.email)}>
                  {m.email}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <p className="mt-6 text-sm">Code envoyé à {email}.</p>
            <p className="mt-2 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">Démonstration sans serveur : le code est <b>{code}</b>.</p>
            <input value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 6))} className={cx(inputCls, 'mt-3 text-center text-xl tracking-[0.4em]')} placeholder="••••••" />
            {err && <p className="mt-2 text-sm text-out">{err}</p>}
            <Btn className="mt-4 w-full" onClick={() => (typed === code ? onLogin(member!) : setErr('Code incorrect.'))}>
              Se connecter
            </Btn>
          </>
        )}
      </div>
    </div>
  )
}

// ---------- Application ----------

export default function AdminApp({ onSignOut }: { onSignOut?: () => void }) {
  const [members, setMembersRaw] = useState<Member[]>(() => (LIVE ? LIVE.members : load('members', demo.members)))
  const [me, setMeRaw] = useState<Member | null>(() => (LIVE ? LIVE.me : load<Member | null>('session', null)))
  const [mod, setMod] = useState<Module>('overview')
  const [log, setLog] = useState<LogEntry[]>(() => (LIVE ? LIVE.log : load('log', [])))
  const [requests, setRequestsRaw] = useState<DataRequest[]>(() => (LIVE ? LIVE.requests : load('requests', demo.requests)))
  // en mode réel : les changements sont enregistrés sur le serveur (qui tient aussi le journal)
  const setMe = (m: Member | null) => {
    if (LIVE && !m) {
      void server.signOutAdmin().then(() => onSignOut?.())
      return
    }
    setMeRaw(m)
  }
  const setMembers = (next: Member[]) => {
    if (LIVE) next.filter((m) => JSON.stringify(m) !== JSON.stringify(members.find((x) => x.id === m.id))).forEach((m) => void server.saveMember(m).catch((e) => alert('Échec : ' + e.message)))
    setMembersRaw(next)
  }
  const setRequests = (next: DataRequest[]) => {
    if (LIVE) next.filter((r) => r.status !== requests.find((x) => x.id === r.id)?.status).forEach((r) => void server.setRequest(r.id, r.status).catch((e) => alert('Échec : ' + e.message)))
    setRequestsRaw(next)
  }
  const [threshold, setThreshold] = useState<number>(() => load('threshold', 0.6))
  const [qualityMin] = useState(85)
  const [menu, setMenu] = useState(false)

  useEffect(() => { if (!LIVE) save('members', members) }, [members])
  useEffect(() => { if (!LIVE) save('requests', requests) }, [requests])
  useEffect(() => save('threshold', threshold), [threshold])
  useEffect(() => { if (!LIVE) save('session', me) }, [me])

  const record = (action: string, target?: string) => {
    if (!me) return
    const e: LogEntry = { at: new Date().toISOString(), who: me.name, role: me.role, action, target }
    if (LIVE) {
      // ces actions sont déjà journalisées par le serveur
      if (!/^(Consultation|Identité vérifiée|Export des données envoyé|Suppression|Rôle changé|Membre|Invitation)/.test(action)) void server.logAction(action, target)
      setLog((l) => [e, ...l])
      return
    }
    setLog((l) => {
      const n = [e, ...l]
      save('log', n)
      return n
    })
  }

  // déconnexion après 30 minutes d'inactivité
  useEffect(() => {
    if (!me) return
    let t = window.setTimeout(() => setMe(null), IDLE_MS)
    const reset = () => {
      clearTimeout(t)
      t = window.setTimeout(() => setMe(null), IDLE_MS)
    }
    const evs = ['mousemove', 'keydown', 'touchstart', 'click']
    evs.forEach((e) => window.addEventListener(e, reset))
    return () => {
      clearTimeout(t)
      evs.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [me])

  const last = days[days.length - 1]
  const qualityToday = pct(last.validatedNoCorrection, last.validatedAI)
  const costToday = last.costTranscription + last.costUnderstanding + last.costAdvisor
  const alerts = [
    ...(last.validatedAI > 0 && qualityToday < qualityMin ? [{ text: `Qualité de l’IA sous ${qualityMin} % aujourd’hui (${qualityToday.toFixed(1)} %)`, mod: 'quality' as Module }] : []),
    ...days.slice(-7, -1).filter((d) => d.validatedAI > 0 && pct(d.validatedNoCorrection, d.validatedAI) < qualityMin).map((d) => ({ text: `Qualité de l’IA sous ${qualityMin} % le ${short(d.date)} (${pct(d.validatedNoCorrection, d.validatedAI).toFixed(1)} %)`, mod: 'quality' as Module })),
    ...(costToday > threshold ? [{ text: `Coût de l’IA du jour (${usd(costToday)}) au-dessus du seuil (${usd(threshold)})`, mod: 'costs' as Module }] : []),
  ]

  if (!me)
    return (
      <Login
        members={members}
        onLogin={(m) => {
          setMe(m)
          setMod('overview')
          const e: LogEntry = { at: new Date().toISOString(), who: m.name, role: m.role, action: 'Connexion' }
          const n = [e, ...log]
          setLog(n)
          save('log', n)
        }}
      />
    )

  const allowed = MODULES.filter((m) => m.roles.includes(me.role))
  const visibleAlerts = alerts.filter((a) => allowed.some((m) => m.id === a.mod))

  return (
    <div className="flex min-h-full bg-bg">
      <aside className={cx('fixed inset-y-0 left-0 z-40 w-64 shrink-0 flex-col bg-[#111814] p-4 text-white md:static md:flex', menu ? 'flex' : 'hidden')}>
        <p className="text-xl font-extrabold">
          <span className="text-[#2ecc71]">mon</span> laen
        </p>
        <p className="text-xs text-white/60">Administration</p>
        <nav className="mt-6 space-y-1">
          {allowed.map((m) => (
            <button key={m.id} onClick={() => { setMod(m.id); setMenu(false) }} className={cx('block w-full rounded-xl px-3 py-2.5 text-left text-sm font-bold', mod === m.id ? 'bg-white text-ink' : 'text-white/80 hover:bg-white/10')}>
              {m.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/15 pt-4 text-sm">
          <p className="font-bold">{me.name}</p>
          <p className="text-white/60">{ROLE_LABEL[me.role]}</p>
          <button
            className="mt-2 text-white/80 underline"
            onClick={() => {
              record('Déconnexion')
              setMe(null)
            }}
          >
            Se déconnecter
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <header className="flex items-center gap-3 border-b border-line bg-white px-4 py-3 md:px-8">
          <button className="md:hidden" onClick={() => setMenu(!menu)} aria-label="Menu">☰</button>
          <h1 className="text-xl font-extrabold">{MODULES.find((m) => m.id === mod)?.label}</h1>
          {LIVE ? <span className="ml-auto rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">Données réelles</span> : <span className="ml-auto rounded-full bg-warn-soft px-3 py-1 text-xs font-bold text-warn">Données de démonstration</span>}
        </header>
        {visibleAlerts.length > 0 && (
          <div className="bg-out px-4 py-2 text-sm font-bold text-white md:px-8">
            {visibleAlerts.slice(0, 2).map((a, i) => (
              <button key={i} className="mr-4 underline" onClick={() => setMod(a.mod)}>
                ⚠ {a.text}
              </button>
            ))}
          </div>
        )}
        <div className="space-y-4 p-4 md:p-8">
          {mod === 'overview' && <Overview me={me} />}
          {mod === 'activity' && <Activity />}
          {mod === 'quality' && <Quality min={qualityMin} />}
          {mod === 'costs' && <Costs threshold={threshold} setThreshold={me.role === 'admin' ? (v) => { setThreshold(v); record(`Seuil d’alerte du coût IA fixé à ${usd(v)}`) } : undefined} />}
          {mod === 'support' && <Support me={me} record={record} log={log} />}
          {mod === 'requests' && <Requests me={me} requests={requests} setRequests={setRequests} record={record} />}
          {mod === 'team' && <Team me={me} members={members} setMembers={setMembers} log={log} record={record} />}
        </div>
      </main>
    </div>
  )

}

  // ---------- Modules ----------

function sum<K extends keyof (typeof days)[number]>(list: typeof days, k: K) {
    return list.reduce((a, d) => a + (d[k] as number), 0)
  }

  function Overview({ me }: { me: Member }) {
    const w = days.slice(-7)
    const pw = days.slice(-14, -7)
    const y = days[days.length - 2]
    const py = days[days.length - 9]
    const show = (r: Role[]) => r.includes(me.role)
    return (
      <>
        <p className="text-muted">Chiffres d’hier et des 7 derniers jours, comparés à la semaine précédente.</p>
        {show(['admin', 'support']) && (
          <>
            <h2 className="font-extrabold">Hier ({short(y.date)})</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Inscriptions" value={y.signups} prev={py.signups} />
              <Stat label="Utilisateurs actifs" value={y.actives} prev={py.actives} />
              <Stat label="Opérations saisies" value={y.opsText + y.opsVoice + y.opsManual} prev={py.opsText + py.opsVoice + py.opsManual} />
              {show(['admin']) && <Stat label="Coût de l’IA" value={y.costTranscription + y.costUnderstanding + y.costAdvisor} prev={py.costTranscription + py.costUnderstanding + py.costAdvisor} good="down" fmt={usd} />}
            </div>
          </>
        )}
        <h2 className="font-extrabold">7 derniers jours</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {show(['admin', 'support']) && <Stat label="Inscriptions" value={sum(w, 'signups')} prev={sum(pw, 'signups')} />}
          {show(['admin', 'support']) && <Stat label="Opérations saisies" value={sum(w, 'opsText') + sum(w, 'opsVoice') + sum(w, 'opsManual')} prev={sum(pw, 'opsText') + sum(pw, 'opsVoice') + sum(pw, 'opsManual')} />}
          {show(['admin', 'produit']) && <Stat label="Validées sans correction" value={pct(sum(w, 'validatedNoCorrection'), sum(w, 'validatedAI'))} prev={pct(sum(pw, 'validatedNoCorrection'), sum(pw, 'validatedAI'))} fmt={(v) => v.toFixed(1) + ' %'} />}
          {show(['admin', 'finance']) && <Stat label="Coût de l’IA" value={sum(w, 'costTranscription') + sum(w, 'costUnderstanding') + sum(w, 'costAdvisor')} prev={sum(pw, 'costTranscription') + sum(pw, 'costUnderstanding') + sum(pw, 'costAdvisor')} good="down" fmt={usd} />}
        </div>
      </>
    )
  }

  function Activity() {
    const d30 = days.slice(-30)
    const users = demo.users
    const cohorts = useMemo(() => {
      const out: { week: string; n: number; d7: number; d30: number; d60: number }[] = []
      for (let k = 11; k >= 1; k--) {
        const from = addDays(todayISO(), -k * 7)
        const to = addDays(from, 6)
        const c = users.filter((u) => u.signup >= from && u.signup <= to)
        const alive = (dd: number) => {
          const elig = c.filter((u) => addDays(u.signup, dd) <= todayISO())
          if (!elig.length) return NaN
          return pct(elig.filter((u) => u.lastSeen >= addDays(u.signup, dd)).length, elig.length)
        }
        out.push({ week: short(from), n: c.length, d7: alive(7), d30: alive(30), d60: alive(60) })
      }
      return out
    }, [users])
    const share = (f: (u: DemoUser) => boolean) => Math.round(pct(users.filter(f).length, users.length))
    return (
      <>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Inscriptions par jour (30 j)">
            <Chart type="bar" data={d30.map((d) => ({ label: short(d.date), value: d.signups }))} />
          </Card>
          <Card title="Utilisateurs actifs par jour (30 j)">
            <Chart data={d30.map((d) => ({ label: short(d.date), value: d.actives }))} />
          </Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Opérations par écrit">
            <Chart type="bar" height={120} data={d30.map((d) => ({ label: short(d.date), value: d.opsText }))} />
          </Card>
          <Card title="Opérations à la voix">
            <Chart type="bar" height={120} data={d30.map((d) => ({ label: short(d.date), value: d.opsVoice }))} />
          </Card>
          <Card title="Opérations au formulaire">
            <Chart type="bar" height={120} data={d30.map((d) => ({ label: short(d.date), value: d.opsManual }))} />
          </Card>
        </div>
        <Card title="Rétention par cohorte d’inscription (semaine)">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted">
                <tr>
                  <th className="py-2">Semaine du</th>
                  <th>Inscrits</th>
                  <th>Actifs J7</th>
                  <th>Actifs J30</th>
                  <th>Actifs J60</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {cohorts.map((c) => (
                  <tr key={c.week}>
                    <td className="py-2 font-bold">{c.week}</td>
                    <td>{c.n}</td>
                    {[c.d7, c.d30, c.d60].map((v, i) => (
                      <td key={i}>
                        {isNaN(v) ? <span className="text-muted">—</span> : <span className="rounded-md px-2 py-0.5 font-bold" style={{ background: `rgba(17,105,74,${0.08 + v / 140})`, color: v > 55 ? '#fff' : '#141a17' }}>{v.toFixed(0)} %</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted">Actif au jour 7 / 30 : inscrit qui valide au moins une opération entre le 7e et le 13e jour / entre le 30e et le 36e jour.</p>
        </Card>
        <div className="grid gap-4 md:grid-cols-3">
          <Card title="Connexion">
            <Bar label="Téléphone" v={share((u) => u.channel === 'téléphone')} />
            <Bar label="E-mail" v={share((u) => u.channel === 'e-mail')} />
          </Card>
          <Card title="Espaces par utilisateur">
            {[1, 2, 3].map((n) => (
              <Bar key={n} label={`${n} espace${n > 1 ? 's' : ''}`} v={share((u) => u.spaces.length === n)} />
            ))}
          </Card>
          <Card title="Appareil">
            <Bar label="Android" v={share((u) => u.device === 'Android')} />
            <Bar label="iPhone" v={share((u) => u.device === 'iPhone')} />
          </Card>
        </div>
      </>
    )
  }

  function Quality({ min }: { min: number }) {
    const d30 = days.slice(-30)
    const w = days.slice(-7)
    const corr = [
      ['Espace', sum(w, 'corrSpace')],
      ['Catégorie', sum(w, 'corrCategory')],
      ['Montant', sum(w, 'corrAmount')],
      ['Sens', sum(w, 'corrKind')],
    ] as const
    const totalCorr = corr.reduce((a, c) => a + c[1], 0)
    return (
      <>
        <Card title="Opérations validées sans correction (30 j)" right={<span className="text-sm text-muted">Alerte sous {min} %</span>}>
          <Chart min={70} format={(v) => v.toFixed(0) + ' %'} threshold={min} thresholdLabel={`seuil ${min} %`} data={d30.map((d) => ({ label: short(d.date), value: pct(d.validatedNoCorrection, d.validatedAI) }))} />
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Par mode de saisie (7 j)">
            <Bar label="Écrit" v={Math.round(pct(sum(w, 'noCorrText'), sum(w, 'opsText')))} />
            <Bar label="Voix" v={Math.round(pct(sum(w, 'noCorrVoice'), sum(w, 'opsVoice')))} />
          </Card>
          <Card title="Champ corrigé (7 j)">
            {corr.map(([k, v]) => (
              <Bar key={k} label={k} v={Math.round(pct(v, totalCorr))} suffix={`${num(v)} corrections`} />
            ))}
            <p className="mt-2 text-xs text-muted">L’espace est le champ le plus corrigé : penser à enrichir les surnoms proposés à l’inscription.</p>
          </Card>
        </div>
        <Card title="Phrases mal comprises (V2)">
          <p className="text-sm text-muted">Arrive en V2 : liste anonymisée (noms et numéros retirés, montants arrondis), issue seulement des clients qui ont accepté l’accord « Aider à améliorer Mon Laen ».</p>
        </Card>
      </>
    )
  }

  function Costs({ threshold, setThreshold }: { threshold: number; setThreshold?: (v: number) => void }) {
    const d30 = days.slice(-30)
    const month = days.filter((d) => d.date.slice(0, 7) === todayISO().slice(0, 7))
    const total = (d: (typeof days)[number]) => d.costTranscription + d.costUnderstanding + d.costAdvisor
    const monthCost = month.reduce((a, d) => a + total(d), 0)
    const monthActives = Math.round(Math.max(...month.map((d) => d.actives)) * 1.6)
    const [t, setT] = useState(String(threshold))
    const smsMonth = month.reduce((a, d) => a + d.smsCount, 0)
    return (
      <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card title="Coût IA du mois"><p className="text-2xl font-extrabold">{usd(monthCost)}</p><p className="text-sm text-muted">≈ {num(monthCost * 600)} FCFA</p></Card>
          <Card title="Par utilisateur actif"><p className="text-2xl font-extrabold">{usd(monthCost / monthActives)}</p><p className="text-sm text-muted">{monthActives} actifs ce mois (estimation)</p></Card>
          <Card title="SMS de connexion"><p className="text-2xl font-extrabold">{num(smsMonth)}</p><p className="text-sm text-muted">ce mois · coût selon le fournisseur SMS</p></Card>
          <Card title="Abonnements (V2)"><p className="text-sm text-muted">Pro et Business, revenu net après commission Google Play : arrive avec l’offre Pro.</p></Card>
        </div>
        <Card title="Coût total de l’IA par jour (30 j)" right={<span className="text-sm text-muted">seuil d’alerte : {usd(threshold)}</span>}>
          <Chart type="bar" format={usd} threshold={threshold} thresholdLabel="seuil" data={d30.map((d) => ({ label: short(d.date), value: total(d) }))} />
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Répartition du mois">
            {[
              ['Transcription', month.reduce((a, d) => a + d.costTranscription, 0)],
              ['Compréhension', month.reduce((a, d) => a + d.costUnderstanding, 0)],
              ['Conseiller', month.reduce((a, d) => a + d.costAdvisor, 0)],
            ].map(([k, v]) => (
              <Bar key={k as string} label={k as string} v={Math.round(pct(v as number, monthCost))} suffix={usd(v as number)} />
            ))}
          </Card>
          <Card title="Seuil d’alerte quotidien">
            {setThreshold ? (
              <div className="flex gap-2">
                <input value={t} onChange={(e) => setT(e.target.value)} className={inputCls} inputMode="decimal" />
                <Btn onClick={() => Number(t) > 0 && setThreshold(Number(t))}>Enregistrer</Btn>
              </div>
            ) : (
              <p className="text-sm text-muted">Seul l’administrateur peut modifier le seuil.</p>
            )}
            <p className="mt-2 text-xs text-muted">Alerte envoyée par e-mail et WhatsApp à l’administrateur (à brancher côté serveur).</p>
          </Card>
        </div>
      </>
    )
  }

  function Support({ me, record, log }: { me: Member; record: (a: string, t?: string) => void; log: LogEntry[] }) {
    const [q, setQ] = useState('')
    const [user, setUser] = useState<DemoUser | null>(null)
    const [showHistory, setShowHistory] = useState(false)
    const [reasonOpen, setReasonOpen] = useState(false)
    const [reason, setReason] = useState('')
    const [confirm, setConfirm] = useState<string | null>(null)
    const [fSpace, setFSpace] = useState('')
    const [fKind, setFKind] = useState('')
    const [fFrom, setFFrom] = useState('')
    const canHistory = me.role === 'admin' || me.role === 'support'
    const nq = stripAccents(q.toLowerCase()).replace(/\s/g, '')
    const results = nq.length >= 3 ? demo.users.filter((u) => stripAccents(((u.phone ?? '') + (u.email ?? '')).toLowerCase()).replace(/\s/g, '').includes(nq)) : []
    const [liveOps, setLiveOps] = useState<DemoOp[]>([])
    const ops = useMemo(() => (LIVE ? liveOps : user ? demo.opsFor(user) : []), [user, liveOps])
    const filtered = ops.filter((o) => (!fSpace || o.space === fSpace) && (!fKind || o.kind === fKind) && (!fFrom || o.date >= fFrom))
    const consultations = user ? log.filter((l) => l.target === user.id && l.action.startsWith('Consultation')) : []
    const csv = () => {
      const lines = ['Date;Espace;Sens;Montant;Moyen;Catégorie;Description', ...filtered.map((o) => [o.date, o.space, o.kind, o.amount, o.payment, o.category, o.description].join(';'))]
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }))
      a.download = `historique_${user!.id}.csv`
      a.click()
      record('Export CSV de l’historique', user!.id)
    }
    return (
      <>
        <Card title="Rechercher un compte">
          <input value={q} onChange={(e) => { setQ(e.target.value); setUser(null); setShowHistory(false) }} className={inputCls} placeholder="Numéro de téléphone ou e-mail (ex. 07 12, aicha)" />
          {results.length > 0 && !user && (
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {results.slice(0, 8).map((u) => (
                <li key={u.id}>
                  <button className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-bg" onClick={() => { setUser(u); record('Ouverture de la fiche du compte', u.id) }}>
                    <span className="font-bold">{u.name}</span>
                    <span className="text-muted">{u.phone ?? u.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {nq.length >= 3 && !results.length && <p className="mt-2 text-sm text-muted">Aucun compte trouvé.</p>}
        </Card>
        {user && (
          <Card title={`Fiche du compte · ${user.name}`} right={<span className={cx('rounded-full px-2 py-0.5 text-xs font-bold', user.status === 'actif' ? 'bg-brand-soft text-brand' : 'bg-out-soft text-out')}>{user.status}</span>}>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
              {[
                ['Contact', user.phone ?? user.email],
                ['Inscription', user.signup],
                ['Dernière connexion', user.lastSeen],
                ['Espaces', `${user.spaces.length} (${user.spaces.join(', ')})`],
                ['Offre', user.plan],
                ['Version de l’app', `${user.appVersion} · ${user.device}`],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              {canHistory && <Btn onClick={() => (showHistory ? setShowHistory(false) : setReasonOpen(true))}>{showHistory ? 'Masquer l’historique' : 'Voir l’historique des transactions'}</Btn>}
              {(!LIVE || user.email) && <Btn variant="secondary" onClick={() => setConfirm('Renvoyer le code de connexion')}>Renvoyer le code</Btn>}
              {!LIVE && user.status === 'bloqué' && <Btn variant="secondary" onClick={() => setConfirm('Débloquer le compte')}>Débloquer</Btn>}
              {!LIVE && <Btn variant="danger" onClick={() => setConfirm('Déconnecter tous les appareils')}>Déconnecter tous les appareils</Btn>}
            </div>
            {consultations.length > 0 && <p className="mt-3 text-xs text-muted">Consultations de l’historique (visibles par le client) : {consultations.map((c) => `${c.who} le ${new Date(c.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`).join(' · ')}</p>}
          </Card>
        )}
        {user && showHistory && (
          <Card title={`Historique des transactions · lecture seule · ${filtered.length} opérations`} right={<Btn variant="secondary" onClick={csv}>Export CSV</Btn>}>
            <div className="mb-3 flex flex-wrap gap-2">
              <select value={fSpace} onChange={(e) => setFSpace(e.target.value)} className="h-9 rounded-lg border border-line px-2 text-sm">
                <option value="">Tous les espaces</option>
                {[...new Set(ops.map((o) => o.space))].map((s) => <option key={s}>{s}</option>)}
              </select>
              <select value={fKind} onChange={(e) => setFKind(e.target.value)} className="h-9 rounded-lg border border-line px-2 text-sm">
                <option value="">Tous les types</option>
                <option>Entrée</option>
                <option>Sortie</option>
                <option>Transfert</option>
              </select>
              <label className="flex items-center gap-1 text-sm text-muted">Depuis <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} className="h-9 rounded-lg border border-line px-2" /></label>
            </div>
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white text-left text-muted">
                  <tr><th className="py-2">Date</th><th>Espace</th><th>Sens</th><th className="pr-4 text-right">Montant</th><th>Moyen</th><th>Catégorie</th><th>Description</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filtered.map((o) => (
                    <tr key={o.id}>
                      <td className="py-1.5 whitespace-nowrap">{o.date}</td>
                      <td>{o.space}</td>
                      <td>{o.kind}</td>
                      <td className={cx('pr-4 text-right font-bold tabular', o.kind === 'Entrée' ? 'text-in' : o.kind === 'Sortie' ? 'text-out' : '')}>{num(o.amount)} F</td>
                      <td>{o.payment}</td>
                      <td>{o.category}</td>
                      <td>{o.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
        {reasonOpen && user && (
          <Modal title="Motif de la consultation" onClose={() => setReasonOpen(false)}>
            <p className="text-sm text-muted">La consultation sera inscrite au journal et visible par le client dans « Mes données ». Lecture seule.</p>
            <select value={reason} onChange={(e) => setReason(e.target.value)} className={cx(inputCls, 'mt-3')}>
              <option value="">Choisir un motif…</option>
              <option>Après un appel du client au support</option>
              <option>Après un message WhatsApp du client</option>
              <option>Demande d’export ou de suppression</option>
            </select>
            <Btn className="mt-4 w-full" disabled={!reason} onClick={async () => {
              if (LIVE) {
                try {
                  setLiveOps(await server.userOps(user.id, reason))
                } catch (e) {
                  alert('Accès refusé : ' + (e as Error).message)
                  return
                }
              }
              record(`Consultation de l’historique · ${reason}`, user.id); setShowHistory(true); setReasonOpen(false); setReason('')
            }}>
              Ouvrir l’historique
            </Btn>
          </Modal>
        )}
        {confirm && user && (
          <Modal title={confirm + ' ?'} onClose={() => setConfirm(null)}>
            <p className="text-sm">Compte : <b>{user.name}</b> ({user.phone ?? user.email})</p>
            <div className="mt-4 flex justify-end gap-2">
              <Btn variant="secondary" onClick={() => setConfirm(null)}>Annuler</Btn>
              <Btn onClick={() => {
                record(confirm, user.id)
                if (LIVE && confirm === 'Renvoyer le code de connexion' && user.email) void server.resendCode(user.email)
                if (confirm === 'Débloquer le compte') { user.status = 'actif'; setUser({ ...user }) }
                setConfirm(null)
              }}>Confirmer</Btn>
            </div>
          </Modal>
        )}
      </>
    )
  }

  function Requests({ me, requests, setRequests, record }: { me: Member; requests: DataRequest[]; setRequests: (r: DataRequest[]) => void; record: (a: string, t?: string) => void }) {
    const upd = (id: string, status: DataRequest['status'], action: string) => {
      setRequests(requests.map((r) => (r.id === id ? { ...r, status } : r)))
      record(action, requests.find((r) => r.id === id)?.userId)
    }
    return (
      <Card title="Demandes d’export et de suppression">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr><th className="py-2">Client</th><th>Type</th><th>Demandée le</th><th>Date limite</th><th>Statut</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {requests.map((r) => {
                const u = demo.users.find((x) => x.id === r.userId) ?? ({ name: 'Compte supprimé', email: r.userId } as DemoUser)
                const late = r.status !== 'terminée' && r.deadline <= addDays(todayISO(), 7)
                return (
                  <tr key={r.id}>
                    <td className="py-2"><b>{u.name}</b><br /><span className="text-muted">{u.phone ?? u.email}</span></td>
                    <td className="capitalize">{r.type}</td>
                    <td>{r.requested}</td>
                    <td className={cx(late && 'font-bold text-out')}>{r.deadline}</td>
                    <td>{r.status}</td>
                    <td className="space-x-2 text-right whitespace-nowrap">
                      {r.status === 'à traiter' && <Btn variant="secondary" onClick={() => upd(r.id, 'identité vérifiée', `Identité vérifiée (${r.type})`)}>Vérifier l’identité</Btn>}
                      {r.status === 'identité vérifiée' && r.type === 'export' && <Btn onClick={() => upd(r.id, 'terminée', 'Export des données envoyé')}>Envoyer l’export</Btn>}
                      {r.status === 'identité vérifiée' && r.type === 'suppression' && <Btn onClick={() => upd(r.id, 'en attente du manager', 'Suppression préparée, envoyée au manager')}>Préparer la suppression</Btn>}
                      {r.status === 'en attente du manager' && (me.role === 'admin' ? <Btn variant="danger" onClick={() => upd(r.id, 'terminée', 'Suppression des données validée')}>Valider la suppression</Btn> : <span className="text-xs text-muted">Validation du manager principal</span>)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">Délai légal à confirmer avec l’ARTCI (30 jours retenus par défaut). Seul le manager principal peut valider une suppression.</p>
      </Card>
    )
  }

  function Team({ me, members, setMembers, log, record }: { me: Member; members: Member[]; setMembers: (m: Member[]) => void; log: LogEntry[]; record: (a: string, t?: string) => void }) {
    const [email, setEmail] = useState('')
    const [name, setName] = useState('')
    const [role, setRole] = useState<Role>('support')
    return (
      <>
        <Card title="Membres de l’équipe">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line">
              {members.map((m) => (
                <tr key={m.id} className={cx(!m.active && 'opacity-50')}>
                  <td className="py-2 font-bold">{m.name}</td>
                  <td className="text-muted">{m.email}</td>
                  <td>
                    <select value={m.role} disabled={m.id === me.id} onChange={(e) => { setMembers(members.map((x) => (x.id === m.id ? { ...x, role: e.target.value as Role } : x))); record(`Rôle changé en ${ROLE_LABEL[e.target.value as Role]}`, m.email) }} className="h-8 rounded-lg border border-line px-2">
                      {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                  </td>
                  <td className="text-right">
                    {m.id !== me!.id && (
                      <Btn variant={m.active ? 'danger' : 'secondary'} onClick={() => { setMembers(members.map((x) => (x.id === m.id ? { ...x, active: !x.active } : x))); record(m.active ? 'Membre désactivé' : 'Membre réactivé', m.email) }}>
                        {m.active ? 'Désactiver' : 'Réactiver'}
                      </Btn>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_1.4fr_1fr_auto]">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Prénom" />
            <input value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="e-mail" />
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} className={inputCls}>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
            <Btn disabled={!name.trim() || !/@/.test(email)} onClick={() => { setMembers([...members, { id: 'm' + Date.now(), name: name.trim(), email: email.trim().toLowerCase(), role, active: true }]); record(`Invitation envoyée (${ROLE_LABEL[role]})`, email.trim()); setName(''); setEmail('') }}>Inviter</Btn>
          </div>
        </Card>
        <Card title="Journal des actions" right={<span className="text-xs text-muted">Non modifiable · conservé au moins un an</span>}>
          {!log.length && <p className="text-sm text-muted">Aucune action.</p>}
          <ul className="max-h-[460px] divide-y divide-line overflow-auto text-sm">
            {log.map((l, i) => (
              <li key={i} className="flex flex-wrap gap-x-3 py-2">
                <span className="w-36 shrink-0 text-muted">{new Date(l.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' })}</span>
                <span className="font-bold">{l.who}</span>
                <span className="text-muted">({ROLE_LABEL[l.role]})</span>
                <span>{l.action}</span>
                {l.target && <span className="text-muted">· {l.target}</span>}
              </li>
            ))}
          </ul>
        </Card>
      </>
    )
  }

function Bar({ label, v, suffix }: { label: string; v: number; suffix?: string }) {
  return (
    <div className="mb-2">
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="font-bold">
          {v} %{suffix && <span className="font-normal text-muted"> · {suffix}</span>}
        </span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-bg">
        <div className="h-2 rounded-full bg-brand" style={{ width: `${v}%` }} />
      </div>
    </div>
  )
}
