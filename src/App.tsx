import { useEffect, useState } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { AppProvider, useApp } from './lib/store'
import { Layout } from './components/Layout'
import { FlowOverlay } from './components/Flow'
import Onboarding from './screens/Onboarding'
import Home from './screens/Home'
import History from './screens/History'
import Cash from './screens/Cash'
import Reports from './screens/Reports'
import Advisor, { Pro } from './screens/Advisor'
import Notifications, { useNotifications } from './screens/Notifications'
import Reminders from './screens/Reminders'
import Settings, { Lock, MyData, SpacesSettings } from './screens/Settings'
import { markNotified, wasNotified } from './lib/ops'
import { Logo } from './components/ui'

/** Envoie le bilan du soir et les rappels en notification système (si autorisé) */
function NotificationPump() {
  const notifs = useNotifications()
  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'granted') return
    ;(async () => {
      for (const n of notifs) {
        if (n.type === 'pending' || (await wasNotified(n.id))) continue
        await markNotified(n.id)
        const reg = await navigator.serviceWorker?.getRegistration()
        const opts = { body: n.body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: n.id }
        if (reg) reg.showNotification(n.type === 'evening' ? 'Bilan du soir' : n.title, { ...opts, body: n.type === 'evening' ? `${n.title} ${n.body}` : n.body })
        else new Notification(n.title, opts)
      }
    })()
  }, [notifs])
  return null
}

function Shell() {
  const { ready, profile, settings, toast, openComposer } = useApp()
  const [unlocked, setUnlocked] = useState(false)
  // raccourci de l'icône de l'app : « Nouvelle opération »
  useEffect(() => {
    if (ready && profile && window.location.hash.includes('noter=1')) {
      window.location.hash = '#/'
      openComposer()
    }
  }, [ready, profile]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!ready)
    return (
      <div className="grid h-full place-items-center">
        <Logo size="lg" />
      </div>
    )
  if (!profile) return <Onboarding />
  if (settings.pinHash && !unlocked) return <Lock onUnlock={() => setUnlocked(true)} />
  return (
    <>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="historique" element={<History />} />
          <Route path="rapports" element={<Reports />} />
          <Route path="caisse" element={<Cash />} />
        </Route>
        <Route element={<Layout withInput={false} />}>
          <Route path="conseils" element={<Advisor />} />
        </Route>
        <Route path="pro" element={<Pro />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="rappels" element={<Reminders />} />
        <Route path="reglages" element={<Settings />} />
        <Route path="reglages/donnees" element={<MyData />} />
        <Route path="reglages/espaces" element={<SpacesSettings />} />
        <Route path="*" element={<Home />} />
      </Routes>
      <FlowOverlay />
      <NotificationPump />
      {toast && <div className="animate-up fixed bottom-36 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm font-bold text-white shadow-lg">{toast}</div>}
    </>
  )
}

export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <Shell />
      </HashRouter>
    </AppProvider>
  )
}
