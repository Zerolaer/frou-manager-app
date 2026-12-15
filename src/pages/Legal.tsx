import React, { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { FrovoLogo } from '@/components/auth/AuthLayout'
import { getLegalDoc, LEGAL_UPDATED_AT, type LegalDocId } from '@/features/legal/content'

/** Public page (no sign-in): Privacy Policy or Terms of Use. */
export default function Legal({ doc }: { doc: LegalDocId }) {
  const { t, i18n } = useSafeTranslation()
  const content = getLegalDoc(doc, i18n.language)
  const other: LegalDocId = doc === 'privacy' ? 'terms' : 'privacy'

  useEffect(() => {
    const previousTitle = document.title
    document.title = `${content.title} · Frovo`
    window.scrollTo(0, 0)
    return () => {
      document.title = previousTitle
    }
  }, [content.title])

  return (
    <div className="min-h-screen w-full overflow-y-auto bg-white">
      <div className="mx-auto max-w-2xl px-5 py-8 sm:py-12">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Link to="/" aria-label="Frovo">
            <FrovoLogo />
          </Link>
          <Link to="/login" className="text-sm text-gray-600 hover:text-gray-900 hover:underline">
            {t('legal.back') || 'Back'}
          </Link>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">{content.title}</h1>
        <p className="mt-2 text-sm text-gray-500">
          {(t('legal.updated') || 'Last updated')}: {LEGAL_UPDATED_AT}
        </p>
        <p className="mt-6 text-base leading-relaxed text-gray-700">{content.intro}</p>

        {content.sections.map((section) => (
          <section key={section.heading} className="mt-8">
            <h2 className="text-lg font-semibold text-gray-900">{section.heading}</h2>
            {section.paragraphs.map((p, i) => (
              <p key={i} className="mt-3 text-sm leading-relaxed text-gray-700 sm:text-base">
                {p}
              </p>
            ))}
          </section>
        ))}

        <div className="mt-12 border-t border-gray-200 pt-6 text-sm">
          <Link to={`/${other}`} className="text-gray-900 hover:underline">
            {getLegalDoc(other, i18n.language).title}
          </Link>
        </div>
      </div>
    </div>
  )
}
