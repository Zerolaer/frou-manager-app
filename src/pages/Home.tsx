import { Navigate } from 'react-router-dom'
import HomeDashboard from '@/components/dashboard/HomeDashboard'
import { useMobileDetection } from '@/hooks/useMobileDetection'
import MwebHome from '@/mweb/MwebHome'
import { useMobileWeb } from '@/mweb/useMobileWeb'

export default function HomePage() {
  const { isMobile } = useMobileDetection()
  const mobileWeb = useMobileWeb()

  if (mobileWeb) return <MwebHome />

  // The native shell has no home screen and keeps its redirect.
  if (isMobile) {
    return <Navigate to="/tasks" replace />
  }

  return <HomeDashboard />
}
