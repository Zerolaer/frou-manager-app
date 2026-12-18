import { useSyncExternalStore } from 'react'
import { X } from 'lucide-react'
import { dismissNotice, getNotices, subscribeNotices } from '@/lib/notify'
import { useSafeTranslation } from '@/utils/safeTranslation'

export default function Toaster() {
  const notices = useSyncExternalStore(subscribeNotices, getNotices, getNotices)
  const { t } = useSafeTranslation()
  if (notices.length === 0) return null
  return (
    <div
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[10000] flex flex-col gap-2 w-[min(92vw,420px)] pointer-events-none"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {notices.map((n) => (
        <div
          key={n.id}
          role={n.kind === 'error' ? 'alert' : 'status'}
          className={
            'pointer-events-auto flex items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-lg ' +
            (n.kind === 'error' ? 'bg-red-600 text-white' : 'bg-gray-900 text-white')
          }
        >
          <span className="flex-1">{n.message}</span>
          <button
            type="button"
            onClick={() => dismissNotice(n.id)}
            aria-label={t('actions.close')}
            className="shrink-0 opacity-80 hover:opacity-100"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  )
}
