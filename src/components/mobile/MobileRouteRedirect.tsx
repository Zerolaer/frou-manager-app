import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { isMobileUI, isNativeApp } from '@/platform/nativeApp'
import { useMobileDetection } from '@/hooks/useMobileDetection'

/** Native shell: only /tasks and /finance, exactly as before. */
const NATIVE_ALLOWED = new Set(['/tasks', '/finance'])

/** Mobile web keeps every URL; only paths with no screen at all go home. */
const WEB_ROUTES = /^\/($|finance$|tasks$|notes$|canvas(\/[^/]+)?$|worklinks$|settings$|invoice$|habits$|storybook$)/

export default function MobileRouteRedirect() {
  const { isMobile } = useMobileDetection()
  const location = useLocation()
  const navigate = useNavigate()
  const useMobileRoutes = isMobile || isMobileUI()

  useEffect(() => {
    if (!useMobileRoutes) return
    const path = location.pathname.replace(/\/$/, '') || '/'
    if (path === '/login' || path.startsWith('/signup') || path.startsWith('/forgot-password') || path.startsWith('/reset-password')) {
      return
    }
    if (isNativeApp()) {
      if (!NATIVE_ALLOWED.has(path)) navigate('/tasks', { replace: true })
      return
    }
    if (!WEB_ROUTES.test(path)) navigate('/', { replace: true })
  }, [useMobileRoutes, location.pathname, navigate])

  return null
}
