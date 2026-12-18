import React from 'react'
import { Link } from 'react-router-dom'
import { useSafeTranslation } from '@/utils/safeTranslation'

const linkClass = 'text-gray-900 underline underline-offset-2 hover:text-black'

function TermsAndPrivacyLinks() {
  const { t } = useSafeTranslation()
  return (
    <>
      <Link to="/terms" target="_blank" rel="noopener" className={linkClass}>
        {t('legal.termsLink') || 'Terms of Use'}
      </Link>{' '}
      {t('legal.and') || 'and'}{' '}
      <Link to="/privacy" target="_blank" rel="noopener" className={linkClass}>
        {t('legal.privacyLink') || 'Privacy Policy'}
      </Link>
    </>
  )
}

/** Required checkbox on sign-up (covers email sign-up and Google/Apple sign-up). */
export function LegalConsentCheckbox({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const { t } = useSafeTranslation()
  return (
    <label className="mb-4 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-gray-600 sm:text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        required
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-gray-300 accent-black"
        aria-describedby="legal-consent-text"
      />
      <span id="legal-consent-text">
        {t('legal.iAccept') || 'I accept the'} <TermsAndPrivacyLinks />
      </span>
    </label>
  )
}

/** Notice on screens where continuing (e.g. first Google/Apple sign-in) creates an account. */
export function LegalNotice() {
  const { t } = useSafeTranslation()
  return (
    <p className="mt-4 text-center text-xs leading-relaxed text-gray-500">
      {t('legal.byContinuing') || 'By continuing, you accept the'} <TermsAndPrivacyLinks />.
    </p>
  )
}
