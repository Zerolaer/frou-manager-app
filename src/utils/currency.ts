// Exchange rates to EUR. Fresh rates come from a public API once a day; until they arrive (or
// when the API is down) the last rates we saw are used, and only on a first ever visit the
// rough built-in ones. Nothing here may block a data load for long.
import { toCivilDate } from '@/lib/dateUtils'
import { logger } from '@/lib/monitoring'

export type CurrencyCode = 'EUR' | 'USD' | 'GEL'
export type ExchangeRates = Record<CurrencyCode, number>

/** Rough rates for a first visit with no network and nothing stored. */
export const FALLBACK_RATES: ExchangeRates = {
  EUR: 1,
  USD: 0.85, // 1 USD ≈ 0.85 EUR
  GEL: 0.35, // 1 GEL ≈ 0.35 EUR
}

const RATES_URL = 'https://api.exchangerate-api.com/v4/latest/EUR'
const STORAGE_KEY = 'exchangeRates'
export const RATES_FETCH_TIMEOUT_MS = 5000
/** After a failed fetch, don't try again (and make callers wait again) for this long. */
export const RATES_RETRY_AFTER_MS = 10 * 60 * 1000

type StoredRates = { rates: ExchangeRates; date: string }

function isRate(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
}

function isRates(v: unknown): v is ExchangeRates {
  const r = v as Partial<ExchangeRates> | null
  return !!r && isRate(r.EUR) && isRate(r.USD) && isRate(r.GEL)
}

/** Turns the API's "1 EUR = x CUR" payload into "1 CUR = y EUR", or null when it's unusable. */
export function parseRatesResponse(data: unknown): ExchangeRates | null {
  const rates = (data as { rates?: Record<string, unknown> } | null)?.rates
  if (!rates || !isRate(rates.USD) || !isRate(rates.GEL)) return null
  return { EUR: 1, USD: 1 / rates.USD, GEL: 1 / rates.GEL }
}

function readStored(): StoredRates | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredRates>
    if (!isRates(parsed.rates) || typeof parsed.date !== 'string') return null
    return { rates: parsed.rates, date: parsed.date }
  } catch {
    return null
  }
}

function writeStored(value: StoredRates) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the in-memory rates still work for this visit.
  }
}

const initialStored = readStored()
/** Rates every conversion uses right now: never empty, so nothing is ever counted 1:1. */
let activeRates: ExchangeRates = initialStored?.rates ?? FALLBACK_RATES
/** Day the active rates were fetched, or null when they are older or built in. */
let freshDate: string | null = initialStored?.date ?? null
let lastFailureAt = 0
let inflight: Promise<boolean> | null = null

function timeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms)
  }
  if (typeof AbortController === 'undefined') return undefined
  const ctl = new AbortController()
  setTimeout(() => ctl.abort(), ms)
  return ctl.signal
}

function sameRates(a: ExchangeRates, b: ExchangeRates): boolean {
  return a.EUR === b.EUR && a.USD === b.USD && a.GEL === b.GEL
}

/** The rates conversions use right now (stored or built-in until today's arrive). */
export function getExchangeRates(): ExchangeRates {
  return activeRates
}

/**
 * Makes sure today's rates are loaded. Resolves to true when the active rates changed, so a
 * screen that already rendered totals knows to recompute them. Never rejects, never waits longer
 * than the fetch timeout, and concurrent callers share one request.
 */
export function initializeExchangeRates(): Promise<boolean> {
  const today = toCivilDate()
  if (freshDate === today) return Promise.resolve(false)
  if (Date.now() - lastFailureAt < RATES_RETRY_AFTER_MS) return Promise.resolve(false)
  if (inflight) return inflight

  inflight = (async () => {
    try {
      const response = await fetch(RATES_URL, { signal: timeoutSignal(RATES_FETCH_TIMEOUT_MS) })
      if (!response.ok) throw new Error(`Exchange rates request failed: ${response.status}`)
      const next = parseRatesResponse(await response.json())
      if (!next) throw new Error('Exchange rates response is missing USD or GEL')
      const changed = !sameRates(activeRates, next)
      activeRates = next
      freshDate = today
      writeStored({ rates: next, date: today })
      return changed
    } catch (error) {
      // Keep using the last known rates; don't make every screen wait on a dead API again.
      lastFailureAt = Date.now()
      logger.warn('Exchange rates unavailable, using last known rates', { error })
      return false
    } finally {
      inflight = null
    }
  })()
  return inflight
}

/** Same as initializeExchangeRates, returning the rates in use afterwards. */
export async function fetchExchangeRates(): Promise<ExchangeRates> {
  await initializeExchangeRates()
  return activeRates
}

export function convertToEUR(amount: number, fromCurrency: CurrencyCode): number {
  if (fromCurrency === 'EUR') return amount
  const rate = activeRates[fromCurrency] ?? FALLBACK_RATES[fromCurrency]
  return rate ? amount * rate : amount
}

export function convertFromEUR(amount: number, toCurrency: CurrencyCode): number {
  if (toCurrency === 'EUR') return amount
  const rate = activeRates[toCurrency] ?? FALLBACK_RATES[toCurrency]
  return rate ? amount / rate : amount
}

/** Test hook: forget fetched state and start over from storage. */
export function __resetExchangeRatesForTests(): void {
  const stored = readStored()
  activeRates = stored?.rates ?? FALLBACK_RATES
  freshDate = stored?.date ?? null
  lastFailureAt = 0
  inflight = null
}
