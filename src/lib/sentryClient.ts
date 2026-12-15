// Named imports only, so the bundler can tree-shake the SDK (replay, feedback, tracing stay out).
// Loaded through a dynamic import from errorReporting.ts.
export { init, captureException, captureMessage, setUser } from '@sentry/react'
