import { logger } from '@/lib/monitoring'
import React, { Component, ErrorInfo, ReactNode, useState, useEffect, useCallback } from 'react'
import { AccessibleButton } from './AccessibleComponents'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { isChunkLoadError, tryReloadForStaleChunk } from '@/lib/staleChunkReload'
import { isDevelopment } from '../lib/env'

interface PageErrorBoundaryState {
  hasError: boolean
  error?: Error
  errorInfo?: ErrorInfo
  retryCount: number
}

interface PageErrorBoundaryProps {
  children: ReactNode
  /** Used in logs only; the fallback text is translated. */
  pageName: string
  fallback?: ReactNode
  onError?: (error: Error, errorInfo: ErrorInfo) => void
  maxRetries?: number
  /** When this changes (e.g. the route), a shown error is cleared and children render again. */
  resetKey?: unknown
}

/** Translated fallback for a crashed page; never blanks the whole app. */
function PageErrorFallback({
  error,
  onRetry,
}: {
  error?: Error
  onRetry: () => void
}) {
  const { t } = useSafeTranslation()
  const chunkError = isChunkLoadError(error)
  return (
    <div className="min-h-[50vh] flex items-center justify-center p-4" role="alert">
      <div className="max-w-md w-full bg-white rounded-xl shadow-lg p-6">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-red-600">
            {chunkError ? t('errorBoundary.updateTitle') : t('errorBoundary.title')}
          </h2>
          <p className="text-sm text-gray-600">
            {chunkError ? t('errorBoundary.updateText') : t('errorBoundary.text')}
          </p>
        </div>

        {isDevelopment() && error && (
          <details className="mb-4">
            <summary className="cursor-pointer text-sm text-gray-600 hover:text-gray-800">
              {t('errorBoundary.details')}
            </summary>
            <pre className="mt-2 p-3 bg-gray-100 rounded text-xs overflow-auto">
              {error.message}
              {error.stack && `\n\n${error.stack}`}
            </pre>
          </details>
        )}

        <div className="flex gap-2">
          {!chunkError && (
            <AccessibleButton variant="primary" size="sm" onClick={onRetry} ariaLabel={t('errorBoundary.retry')}>
              {t('errorBoundary.retry')}
            </AccessibleButton>
          )}
          <AccessibleButton
            variant={chunkError ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => window.location.reload()}
            ariaLabel={t('errorBoundary.reload')}
          >
            {t('errorBoundary.reload')}
          </AccessibleButton>
        </div>
      </div>
    </div>
  )
}

export class PageErrorBoundary extends Component<PageErrorBoundaryProps, PageErrorBoundaryState> {
  private retryTimeoutId: ReturnType<typeof setTimeout> | null = null

  constructor(props: PageErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, retryCount: 0 }
  }

  static getDerivedStateFromError(error: Error): Partial<PageErrorBoundaryState> {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    const { pageName, onError, maxRetries = 0 } = this.props
    const { retryCount } = this.state

    // A lazy chunk of an older build is gone after a deploy: reload once to get the new one
    if (isChunkLoadError(error) && tryReloadForStaleChunk()) return

    logger.error(`Error in ${pageName}:`, { error, errorInfo })
    onError?.(error, errorInfo)

    // Auto-retry logic
    if (retryCount < maxRetries) {
      this.retryTimeoutId = setTimeout(() => {
        this.setState(prevState => ({
          hasError: false,
          error: undefined,
          errorInfo: undefined,
          retryCount: prevState.retryCount + 1
        }))
      }, Math.pow(2, retryCount) * 1000) // Exponential backoff
    }
  }

  componentDidUpdate(prevProps: PageErrorBoundaryProps) {
    if (this.state.hasError && !Object.is(prevProps.resetKey, this.props.resetKey)) {
      this.handleReset()
    }
  }

  componentWillUnmount() {
    if (this.retryTimeoutId) {
      clearTimeout(this.retryTimeoutId)
    }
  }

  handleRetry = () => {
    this.setState({
      hasError: false,
      error: undefined,
      errorInfo: undefined,
      retryCount: this.state.retryCount + 1
    })
  }

  handleReset = () => {
    this.setState({
      hasError: false,
      error: undefined,
      errorInfo: undefined,
      retryCount: 0
    })
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback
      return <PageErrorFallback error={this.state.error} onRetry={this.handleRetry} />
    }

    return this.props.children
  }
}

/**
 * Wraps the routed page: a crash shows the fallback inside the app shell (header and navigation
 * keep working) and is cleared when the user navigates to another path.
 */
export const RouteErrorBoundary: React.FC<{ pathname: string; children: ReactNode }> = ({ pathname, children }) => (
  <PageErrorBoundary pageName={`route ${pathname}`} resetKey={pathname}>
    {children}
  </PageErrorBoundary>
)

// Async Error Boundary for handling async errors
interface AsyncErrorBoundaryProps {
  children: ReactNode
  fallback?: ReactNode
  onError?: (error: Error) => void
}

export const AsyncErrorBoundary: React.FC<AsyncErrorBoundaryProps> = ({
  children,
  fallback,
  onError
}) => {
  const [hasError, setHasError] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    const handleAsyncError = (event: ErrorEvent) => {
      setHasError(true)
      setError(event.error)
      onError?.(event.error)
    }

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      setHasError(true)
      setError(event.reason)
      onError?.(event.reason)
    }

    window.addEventListener('error', handleAsyncError)
    window.addEventListener('unhandledrejection', handleUnhandledRejection)

    return () => {
      window.removeEventListener('error', handleAsyncError)
      window.removeEventListener('unhandledrejection', handleUnhandledRejection)
    }
  }, [onError])

  if (hasError && error) {
    if (fallback) {
      return <>{fallback}</>
    }

    return (
      <div className="p-4 border border-red-200 bg-red-50 rounded-lg">
        <div className="flex items-center gap-2">
          <div className="text-red-500">⚠️</div>
          <div>
            <h3 className="text-sm font-medium text-red-800">Ошибка загрузки</h3>
            <p className="text-xs text-red-600">{error.message}</p>
          </div>
        </div>
      </div>
    )
  }

  return <>{children}</>
}

// Feature Error Boundary for specific features
interface FeatureErrorBoundaryProps {
  featureName: string
  children: ReactNode
  fallback?: ReactNode
  onError?: (error: Error) => void
}

export const FeatureErrorBoundary: React.FC<FeatureErrorBoundaryProps> = ({
  featureName,
  children,
  fallback,
  onError
}) => {
  const [hasError, setHasError] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const handleError = useCallback((error: Error) => {
    setHasError(true)
    setError(error)
    onError?.(error)
  }, [onError])

  useEffect(() => {
    if (hasError) {
      // Auto-recover after 5 seconds
      const timeout = setTimeout(() => {
        setHasError(false)
        setError(null)
      }, 5000)

      return () => clearTimeout(timeout)
    }
  }, [hasError])

  if (hasError && error) {
    if (fallback) {
      return <>{fallback}</>
    }

    return (
      <div className="p-3 border border-orange-200 bg-orange-50 rounded-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="text-orange-500">⚠️</div>
            <div>
              <h4 className="text-sm font-medium text-orange-800">
                Ошибка в {featureName}
              </h4>
              <p className="text-xs text-orange-600">
                Функция временно недоступна
              </p>
            </div>
          </div>
          <AccessibleButton
            variant="ghost"
            size="sm"
            onClick={() => {
              setHasError(false)
              setError(null)
            }}
            ariaLabel="Попробовать снова"
          >
            ↻
          </AccessibleButton>
        </div>
      </div>
    )
  }

  return <>{children}</>
}

// App-level error boundary
export const AppErrorBoundary: React.FC<{ children: ReactNode }> = ({ children }) => {
  return (
    <PageErrorBoundary
      pageName="App"
      maxRetries={0}
      onError={(error, errorInfo) => {
        logger.error('App error:', { error, errorInfo })
      }}
    >
      {children}
    </PageErrorBoundary>
  )
}
