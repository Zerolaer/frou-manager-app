import { useCallback, useMemo, useContext as useContextHook } from 'react'
import { I18nContext } from 'react-i18next'

const fallbackTranslator = {
  t: (key: string, _opts?: any) => key,
  ready: true,
  i18n: null as any
}

// Safe translation hook that handles missing provider / not-ready i18n
export function useSafeTranslation() {
  // Without an I18nextProvider the context is undefined and the fallback below returns keys.
  const ctx = useContextHook(I18nContext)

  // Use fallback if context is null or undefined
  const safeCtx: any = ctx || fallbackTranslator
  
  // Keep the translator reference stable: `.bind()` per render would change `t`
  // every render and re-trigger every effect/callback that depends on it.
  const ctxT = safeCtx?.t
  const i18nInstance = safeCtx?.i18n
  const tFn = useMemo(
    () =>
      ctxT ||
      (i18nInstance?.t ? i18nInstance.t.bind(i18nInstance) : fallbackTranslator.t),
    [ctxT, i18nInstance, i18nInstance?.language]
  )
  const readyFlag =
    typeof safeCtx?.ready === 'boolean'
      ? safeCtx.ready
      : safeCtx?.i18n?.isInitialized !== false
  
  const safeT = useCallback((key: string, options?: any): string => {
    if (!readyFlag) {
      return key // Return key if i18n not ready
    }
    
    try {
      const result = tFn(key, options)
      // If result is an object or undefined, return the key
      if (typeof result !== 'string') {
        // If result is an object, try to convert it to string
        if (result && typeof result === 'object') {
          try {
            return String(result)
          } catch {
            return key
          }
        }
        return key
      }
      return result
    } catch (error) {
      console.warn(`Translation error for key "${key}":`, String(error))
      return key
    }
  }, [tFn, readyFlag])
  
  return { t: safeT, ready: readyFlag, i18n: safeCtx?.i18n }
}

// Utility function for safe translation outside of React components
export function safeTranslate(t: any, key: string, options?: any): string {
  try {
    const result = t(key, options)
    if (typeof result !== 'string') {
      return key
    }
    return result
  } catch (error) {
    console.warn(`Translation error for key "${key}":`, String(error))
    return key
  }
}
