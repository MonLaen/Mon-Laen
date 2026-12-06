import { useMemo, useState } from 'react'
import { useApp } from '../lib/store'
import { byCategory, byPayment, totals } from '../lib/ops'
import { PAYMENT_LABELS, monthLabel, money, monthKey, todayISO } from '../lib/format'
import { categoryIcon } from '../lib/categories'
import { Button, Card, cx, inputCls, Money, SpaceChips } from '../components/ui'
import { IDownload } from '../components/icons'

function lastMonths(n: number) {
  const out: string[] = []
  const d = new Date()
  d.setDate(1)
  for (let i = 0; i < n; i++) {
    out.push(monthKey(todayISO(d)))
    d.setMonth(d.getMonth() - 1)
  }
  return out
}

export default function Reports() {
  const { ops, spaces, filter, hidden, profile, showToast } = useApp()
  const months = lastMonths(12)
  const [month, setMonth] = useState(months[0])
  const [exSpace, setExSpace] = useState<string>(filter === 'all' ? spaces[0]?.id ?? 'all' : filter)
  const [exMonth, setExMonth] = useState(months[0])
  const [format, setFormat] = useState<'pdf' | 'csv'>('pdf')
  const from = `${month}-01`
  const to = `${month}-31`
  const spaceId = filter === 'all' ? null : filter
  const perSpace = useMemo(() => spaces.map((s) => ({ s, t: totals(ops, s.id, from, to) })), [ops, spaces, from, to])
  const max = Math.max(1, ...perSpace.map((x) => Math.abs(x.t.result)))
  const cats = useMemo(() => byCategory(ops, spaceId, 'out', from, to), [ops, spaceId, from, to])
  const catsIn = useMemo(() => byCategory(ops, spaceId, 'in', from, to), [ops, spaceId, from, to])
  const pays = useMemo(() => byPayment(ops, spaceId, from, to), [ops, spaceId, from, to])
  const catTotal = cats.reduce((a, c) => a + c[1], 0)
  const payTotal = pays.reduce((a, c) => a + c[1], 0)

  const build = async () => {
    const { exportCSV, exportPDF } = await import('../lib/export')
    const sid = exSpace === 'all' ? null : exSpace
    const name = spaces.find((s) => s.id === sid)?.name ?? 'Tout'
    const filename = `MonLaen_${name}_${exMonth}.${format === 'pdf' ? 'pdf' : 'csv'}`
    const blob = format === 'pdf' ? exportPDF(ops, spaces, sid, exMonth, profile?.name ?? '') : exportCSV(ops, spaces, sid, exMonth)
    const t = totals(ops, sid, `${exMonth}-01`, `${exMonth}-31`)
    const summary = `Relevé Mon Laen · ${name} · ${monthLabel(exMonth)}\nEntrées : ${money(t.in)}\nSorties : ${money(t.out)}\nRésultat : ${money(t.result, { sign: true })}`
    return { blob, filename, summary }
  }

  return (
    <div className="px-4 pt-4 pb-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">Rapports</h1>
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="h-10 rounded-xl border border-line bg-white px-2 text-sm font-bold">
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      </div>

      <Card className="mt-4 p-4">
        <p className="mb-3 font-extrabold">Résultat par espace · {monthLabel(month).split(' ')[0].toLowerCase()}</p>
        <div className="space-y-3">
          {perSpace.map(({ s, t }) => (
            <div key={s.id}>
              <div className="flex justify-between text-[15px]">
                <span>{s.name}</span>
                <Money value={t.result} sign className={cx('font-extrabold', t.result >= 0 ? 'text-in' : 'text-out')} />
              </div>
              <div className="mt-1 h-2 rounded-full bg-bg">
                <div className={cx('h-2 rounded-full', t.result >= 0 ? 'bg-in' : 'bg-out')} style={{ width: `${(Math.abs(t.result) / max) * 100}%` }} />
              </div>
              {(t.ownerOut > 0 || t.ownerIn > 0) && (
                <p className="mt-1 text-xs text-muted">
                  {t.ownerOut > 0 && <>Retraits du propriétaire : {hidden ? '•••' : money(t.ownerOut)} </>}
                  {t.ownerIn > 0 && <>· {s.type === 'perso' ? 'Reçu des entreprises' : 'Apports du propriétaire'} : {hidden ? '•••' : money(t.ownerIn)}</>}
                </p>
              )}
            </div>
          ))}
        </div>
      </Card>

      <div className="mt-5">
        <SpaceChips />
      </div>
      <div className="mt-3 grid gap-3">
        <Card className="p-4">
          <p className="mb-3 font-extrabold">Dépenses par catégorie</p>
          {!cats.length && <p className="text-sm text-muted">Aucune dépense ce mois.</p>}
          {cats.map(([c, v]) => (
            <div key={c} className="mb-2">
              <div className="flex justify-between text-sm">
                <span>
                  {categoryIcon(c)} {c}
                </span>
                <span className="font-bold">
                  <Money value={v} /> <span className="text-muted">· {Math.round((v / catTotal) * 100)} %</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-bg">
                <div className="h-1.5 rounded-full bg-out/70" style={{ width: `${(v / catTotal) * 100}%` }} />
              </div>
            </div>
          ))}
        </Card>
        {catsIn.length > 0 && (
          <Card className="p-4">
            <p className="mb-3 font-extrabold">Entrées par catégorie</p>
            {catsIn.map(([c, v]) => (
              <div key={c} className="flex justify-between py-1 text-sm">
                <span>
                  {categoryIcon(c)} {c}
                </span>
                <Money value={v} className="font-bold text-in" />
              </div>
            ))}
          </Card>
        )}
        <Card className="p-4">
          <p className="mb-3 font-extrabold">Par moyen de paiement</p>
          {!pays.length && <p className="text-sm text-muted">Rien ce mois.</p>}
          {pays.map(([p, v]) => (
            <div key={p} className="flex justify-between py-1 text-sm">
              <span>{PAYMENT_LABELS[p]}</span>
              <span className="font-bold">
                <Money value={v} /> <span className="text-muted">· {Math.round((v / payTotal) * 100)} %</span>
              </span>
            </div>
          ))}
        </Card>
      </div>

      <Card className="mt-5 p-4">
        <p className="mb-3 font-extrabold">Exporter un relevé</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">
            <span className="mb-1 block text-muted">Espace</span>
            <select value={exSpace} onChange={(e) => setExSpace(e.target.value)} className={inputCls}>
              {spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="all">Tous les espaces</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted">Période</span>
            <select value={exMonth} onChange={(e) => setExMonth(e.target.value)} className={inputCls}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button variant={format === 'pdf' ? 'primary' : 'secondary'} onClick={() => setFormat('pdf')}>
            PDF
          </Button>
          <Button variant={format === 'csv' ? 'primary' : 'secondary'} onClick={() => setFormat('csv')}>
            Excel
          </Button>
        </div>
        <p className="mt-3 text-sm text-muted">Utile pour un dossier de crédit ou votre comptable.</p>
      </Card>
      <div className="mt-4 space-y-3">
        <Button
          className="flex w-full items-center justify-center gap-2"
          onClick={async () => {
            const { blob, filename } = await build()
            const { downloadBlob } = await import('../lib/export')
            downloadBlob(blob, filename)
            showToast('Relevé téléchargé')
          }}
        >
          <IDownload width={20} /> Télécharger
        </Button>
        <Button
          variant="secondary"
          className="w-full"
          onClick={async () => {
            const { blob, filename, summary } = await build()
            const { shareFile } = await import('../lib/export')
            await shareFile(blob, filename, summary)
          }}
        >
          Partager sur WhatsApp
        </Button>
      </div>
    </div>
  )
}
