import React, { useState, useEffect, Fragment, Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom'
import { I18nextProvider } from 'react-i18next'
import './styles.css'
import i18n from './lib/i18n'
import App from './App'
import { supabase } from './lib/supabaseClient'
import { consumeAuthRedirectFromUrl, isSessionFresh } from './lib/authFlow'
import { HABITS_FEATURE_ENABLED } from './lib/featureFlags'
import AppLoader from './components/AppLoader'
import { registerServiceWorker } from './components/OfflineSupport'
import { routeImports, prefetchDuringAuthBootstrap } from './lib/routePrefetch'
import { isMobileUI, isNativeApp } from './platform/nativeApp'
import { initCapacitorNative } from './platform/capacitorInit'
import { setupNativeApp } from './lib/nativeAppLifecycle'
import NativeSplashGate from './components/NativeSplashGate'
import { AuthProvider } from './hooks/useSupabaseAuth'
import { AppErrorBoundary } from './components/ErrorBoundaries'
import { installStaleChunkReload } from './lib/staleChunkReload'
import { initErrorReporting } from './lib/errorReporting'

// Default landing route — eager to avoid a second full-screen loader after auth.
import Home from './pages/Home'

const Login = lazy(routeImports.login)
const Signup = lazy(routeImports.signup)
const ForgotPassword = lazy(routeImports.forgotPassword)
const ResetPassword = lazy(routeImports.resetPassword)
const OAuthConsent = lazy(routeImports.oauthConsent)
const InviteAccept = lazy(() => import('./pages/InviteAccept'))
const Legal = lazy(() => import('./pages/Legal'))
const Finance = lazy(routeImports.finance)
const Tasks = lazy(routeImports.tasks)
const Notes = lazy(routeImports.notes)
const Canvas = lazy(routeImports.canvas)
const Worklinks = lazy(routeImports.worklinks)
// PARKED (intentional): Habits stays lazy-loaded so the chunk is not treated as dead.
// Hidden from nav; `/habits` redirects home while HABITS_FEATURE_ENABLED is false.
const Habits = lazy(routeImports.habits)
const Settings = lazy(routeImports.settings)
const Storybook = lazy(routeImports.storybook)
const NotFound = lazy(() => import('./pages/NotFound'))

const withAuthSuspense = (node: React.ReactNode) => (
  <Suspense fallback={<AppLoader />}>{node}</Suspense>
)

const Protected = ({children}: {children: React.ReactNode}) => {
  const [loading, setLoading] = useState(true);
  const [authed, setAuthed] = useState(false);
  useEffect(() => {
    if (import.meta.env.DEV) {
      console.log('Checking session…')
    }

    prefetchDuringAuthBootstrap(isMobileUI())

    let cancelled = false
    let finishedInitial = false
    const slowWarnMs = isNativeApp() ? 25_000 : import.meta.env.DEV ? 8_000 : 12_000
    const settleAuth = (isAuthed: boolean) => {
      if (cancelled) return
      finishedInitial = true
      window.clearTimeout(expireFallback)
      setAuthed(isAuthed)
      setLoading(false)
    }

    // Expired local session: wait for refresh, then SIGNED_OUT or TOKEN_REFRESHED.
    const expireFallback = window.setTimeout(() => {
      if (cancelled || finishedInitial) return
      settleAuth(false)
    }, slowWarnMs)

    const { data: sub } = supabase.auth.onAuthStateChange((event, sess) => {
      if (cancelled) return
      if (import.meta.env.DEV) {
        console.log('Auth state:', event, { hasSession: !!sess })
      }

      if (event === 'SIGNED_OUT') {
        settleAuth(false)
        return
      }

      if (event === 'SIGNED_IN') {
        settleAuth(!!sess)
        return
      }

      if (event === 'TOKEN_REFRESHED') {
        if (!sess) return
        settleAuth(true)
        return
      }

      if (event === 'INITIAL_SESSION') {
        if (isSessionFresh(sess)) {
          settleAuth(true)
          return
        }
        if (!sess) {
          settleAuth(false)
        }
      }
    })
    return () => {
      cancelled = true
      window.clearTimeout(expireFallback)
      sub.subscription.unsubscribe()
    }
  }, []);
  if (loading) return <AppLoader />;
  return authed ? <Fragment>{children}</Fragment> : <Navigate to="/login" replace />;
}

const router = createBrowserRouter([
  {
    path: '/login',
    element: withAuthSuspense(<Login />),
  },
  {
    path: '/signup',
    element: withAuthSuspense(<Signup />),
  },
  {
    path: '/forgot-password',
    element: withAuthSuspense(<ForgotPassword />),
  },
  {
    path: '/reset-password',
    element: withAuthSuspense(<ResetPassword />),
  },
  {
    // Supabase OAuth 2.1 consent for MCP clients (ChatGPT, Claude); handles its own sign-in redirect.
    path: '/oauth/consent',
    element: withAuthSuspense(<OAuthConsent />),
  },
  {
    // Project invite link; works signed out and offers sign-in / sign-up first.
    path: '/invite',
    element: withAuthSuspense(<InviteAccept />),
  },
  // Public legal pages (linked from sign-up/login, App Store and OAuth provider settings).
  {
    path: '/privacy',
    element: withAuthSuspense(<Legal doc="privacy" />),
  },
  {
    path: '/terms',
    element: withAuthSuspense(<Legal doc="terms" />),
  },
  {
    path: '/',
    element: (
      <Protected>
        <App />
      </Protected>
    ),
    children: [
      {
        index: true,
        element: <Home />,
      },
      {
        path: 'finance',
        element: <Finance />,
      },
      {
        path: 'tasks',
        element: <Tasks />,
      },
      {
        path: 'notes',
        element: <Notes />,
      },
      {
        path: 'canvas',
        element: <Canvas />,
      },
      {
        path: 'canvas/:projectId',
        element: <Canvas />,
      },
      {
        path: 'worklinks',
        element: <Worklinks />,
      },
      {
        path: 'invoice',
        element: <Navigate to="/" replace />,
      },
      {
        // PARKED (intentional): do not delete this route or the Habits page/module.
        // Restore by setting HABITS_FEATURE_ENABLED = true in src/lib/featureFlags.ts.
        path: 'habits',
        element: HABITS_FEATURE_ENABLED ? <Habits /> : <Navigate to="/" replace />,
      },
      {
        path: 'settings',
        element: <Settings />,
      },
      ...(import.meta.env.DEV
        ? [
            {
              path: 'storybook',
              element: <Storybook />,
            },
          ]
        : []),
      {
        path: '*',
        element: <NotFound />,
      },
    ],
  },
])

installStaleChunkReload()
void initCapacitorNative()
void setupNativeApp()
registerServiceWorker()

function renderApp() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <I18nextProvider i18n={i18n}>
      <AuthProvider>
        <AppErrorBoundary>
          <NativeSplashGate />
          <RouterProvider router={router} />
        </AppErrorBoundary>
      </AuthProvider>
    </I18nextProvider>
  )
}

// Apply (or reject) sign-in tokens in the URL before any route decides the user is signed out.
void consumeAuthRedirectFromUrl()
  .catch(() => {})
  .finally(renderApp)

// Error reporting (no-op without VITE_SENTRY_DSN). Loaded after first paint; earlier errors are buffered.
window.setTimeout(() => void initErrorReporting(), 1500)
