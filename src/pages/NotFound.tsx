import { Link } from 'react-router-dom'
import { useSafeTranslation } from '@/utils/safeTranslation'

export default function NotFound() {
  const { t } = useSafeTranslation()
  return (
    <div className="min-h-[50vh] flex items-center justify-center p-6">
      <div className="max-w-md text-center">
        <p className="text-5xl font-semibold text-gray-300 mb-3">404</p>
        <h1 className="text-lg font-semibold text-gray-900 mb-2">{t('notFound.title')}</h1>
        <p className="text-sm text-gray-600 mb-6">{t('notFound.text')}</p>
        <Link
          to="/"
          className="inline-flex items-center rounded-xl bg-black px-5 py-2.5 text-sm text-white hover:bg-gray-800"
        >
          {t('notFound.home')}
        </Link>
      </div>
    </div>
  )
}
