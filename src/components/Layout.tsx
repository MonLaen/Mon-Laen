import { NavLink, Outlet } from 'react-router-dom'
import { useApp } from '../lib/store'
import { IBulb, IChart, IHome, IList, IRegister, IWifiOff } from './icons'
import { cx } from './ui'
import { InputBar } from './Flow'
import { useSyncStatus } from '../lib/sync'

const TABS = [
  { to: '/', label: 'Accueil', icon: IHome },
  { to: '/historique', label: 'Historique', icon: IList },
  { to: '/conseils', label: 'Conseils', icon: IBulb },
  { to: '/rapports', label: 'Rapports', icon: IChart },
  { to: '/caisse', label: 'Caisse', icon: IRegister },
]

export function Layout({ withInput = true }: { withInput?: boolean }) {
  const { online } = useApp()
  const sync = useSyncStatus()
  return (
    <div className="mx-auto flex h-full max-w-md flex-col bg-bg">
      {!online && (
        <div className="flex items-center justify-center gap-2 bg-ink px-3 py-1.5 text-xs font-bold text-white">
          <IWifiOff width={14} /> Hors connexion{sync.pending ? ` · ${sync.pending} opération(s) en attente d’envoi` : ' · tout continue de fonctionner'}
        </div>
      )}
      <main className="flex-1 overflow-y-auto">
        <Outlet />
      </main>
      {withInput && (
        <div className="border-t border-line bg-bg px-4 py-2">
          <InputBar />
        </div>
      )}
      <nav className="safe-bottom grid grid-cols-5 border-t border-line bg-white">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold', isActive ? 'text-brand' : 'text-muted')}>
            <t.icon width={22} height={22} />
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
