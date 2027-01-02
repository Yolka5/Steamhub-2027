import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './styles/tokens.css'
import './styles/controls.css'
import './styles/app.css'
import './styles/calc.css'
import './styles/tools.css'
import './styles/motion.css'
import './styles/mfg.css'
import './styles/proto.css'
import './styles/workshop-map.css'
import './styles/guide.css'
import './styles/cal.css'
import './styles/tasks.css'
import './styles/steamlab.css'
import './styles/pit.css'
import './styles/electronics.css'
import './styles/tv.css'
import './styles/nest.css'
import './styles/lang.css'
import './lab/lab.css'
import { LabRouter } from './lab/LabRouter'
import { LabPanel } from './lab/LabPanel'
import { initLab } from './lab/effects'
import { SPRING } from './lab/state'
import App from './App'
import { Crash } from './components/Crash'
import { AuthProvider } from './lib/auth'
import { NotificationsProvider } from './lib/notifications'
import { StoreProvider } from './lib/store'
import { initPointerGlow } from './lib/motion'
import { preloadKatex } from './lib/katex'
import { registerServiceWorker } from './lib/pwa'
import { AppStatus } from './components/AppStatus'
import { watchTall } from './lib/usePhone'
import { loadLang, savedLang } from './lib/i18n'
import { LanguageRoot } from './components/LanguageRoot'

watchTall()
initPointerGlow()
preloadKatex()
registerServiceWorker()
document.documentElement.style.setProperty('--lab-spring', SPRING)
initLab()
// Paper is white: from dark mode it came out as pale grey ink.
let screenTheme: string | undefined
window.addEventListener('beforeprint', () => {
  screenTheme = document.documentElement.dataset.theme
  document.documentElement.dataset.theme = 'light'
})
window.addEventListener('afterprint', () => {
  if (screenTheme) document.documentElement.dataset.theme = screenTheme
  else delete document.documentElement.dataset.theme
})

const start = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <LabRouter>
        <AuthProvider>
          <StoreProvider>
            <NotificationsProvider>
              <LanguageRoot>
                <Crash at="Steamhub">
                  <App />
                </Crash>
                <AppStatus />
              </LanguageRoot>
              {/* Compare with today's animations: only on test copies, never on the team's site. */}
              {!/steamhub1577\.com$|^steamhub2027\.vercel\.app$/.test(location.hostname) && <LabPanel />}
            </NotificationsProvider>
          </StoreProvider>
        </AuthProvider>
      </LabRouter>
    </StrictMode>,
  )

// The saved language is there before the first page, so nothing flips over. With no signal and no saved
// copy of its texts, the app opens in English.
const lang = savedLang()
if (lang === 'en') start()
else
  loadLang(lang)
    .then((use) => use())
    .catch(() => {})
    .then(start)
