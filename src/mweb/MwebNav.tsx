import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  CheckSquare,
  FileText,
  Home,
  Languages,
  LayoutDashboard,
  Link2,
  LogOut,
  MoreHorizontal,
  Settings,
  Wallet,
} from 'lucide-react'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { useSupabaseAuth } from '@/hooks/useSupabaseAuth'
import { signOutAndClear } from '@/lib/signOutAndClear'
import ActionSheet from './ActionSheet'
import { setMwebTheme, useMwebTheme, type MwebTheme } from './useMobileWeb'

const THEMES: { id: MwebTheme; key: string }[] = [
  { id: 'system', key: 'mweb.themeSystem' },
  { id: 'light', key: 'mweb.themeLight' },
  { id: 'dark', key: 'mweb.themeDark' },
]

export default function MwebNav() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { t, i18n } = useSafeTranslation()
  const { signOut, email } = useSupabaseAuth()
  const theme = useMwebTheme()
  const [moreOpen, setMoreOpen] = useState(false)

  const tabs = [
    { to: '/', label: t('nav.home'), icon: Home },
    { to: '/tasks', label: t('nav.tasks'), icon: CheckSquare },
    { to: '/finance', label: t('nav.finance'), icon: Wallet },
  ]
  const moreLinks = [
    { to: '/notes', label: t('nav.notes'), icon: FileText },
    { to: '/canvas', label: t('nav.canvas'), icon: LayoutDashboard },
    { to: '/worklinks', label: t('nav.worklinks'), icon: Link2 },
    { to: '/settings', label: t('mweb.settings'), icon: Settings },
  ]
  const inMore = moreLinks.some((link) => pathname === link.to || pathname.startsWith(`${link.to}/`))
  const russian = Boolean(i18n?.language?.startsWith('ru'))

  return (
    <>
      <nav id="main-navigation" className="mweb-nav" aria-label={t('aria.mainNavigation')}>
        {tabs.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className="mweb-nav__item" aria-current={pathname === to ? 'page' : undefined}>
            <Icon aria-hidden />
            <span>{label}</span>
          </Link>
        ))}
        <button
          type="button"
          className="mweb-nav__item"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          aria-current={inMore ? 'page' : undefined}
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal aria-hidden />
          <span>{t('mweb.more')}</span>
        </button>
      </nav>

      <ActionSheet open={moreOpen} title={t('mweb.more')} onClose={() => setMoreOpen(false)}>
        {moreLinks.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className={`mobile-action-sheet__item ${pathname.startsWith(to) ? 'mweb-sheet__item--active' : ''}`}
            onClick={() => setMoreOpen(false)}
          >
            <Icon className="w-5 h-5" aria-hidden />
            <span className="mweb-sheet__label">{label}</span>
          </Link>
        ))}
        <div className="mweb-sheet__divider" />
        <div className="mweb-sheet__row">
          <span>{t('mweb.theme')}</span>
          <div className="mweb-segment" role="radiogroup" aria-label={t('mweb.theme')}>
            {THEMES.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={theme === option.id}
                className={theme === option.id ? 'is-active' : ''}
                onClick={() => setMwebTheme(option.id)}
              >
                {t(option.key)}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="mobile-action-sheet__item"
          onClick={() => {
            const next = russian ? 'en' : 'ru'
            localStorage.setItem('frovo_language', next)
            void i18n.changeLanguage(next)
          }}
        >
          <Languages className="w-5 h-5" aria-hidden />
          <span className="mweb-sheet__label">{t('mweb.language')}</span>
          <span className="mweb-sheet__value">{russian ? 'Русский' : 'English'}</span>
        </button>
        <button
          type="button"
          className="mobile-action-sheet__item is-destructive"
          onClick={async () => {
            setMoreOpen(false)
            await signOutAndClear(signOut)
            navigate('/login', { replace: true })
          }}
        >
          <LogOut className="w-5 h-5" aria-hidden />
          <span className="mweb-sheet__label">{t('mweb.signOut')}</span>
          <span className="mweb-sheet__value">{email}</span>
        </button>
      </ActionSheet>
    </>
  )
}
