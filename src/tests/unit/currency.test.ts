import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  __resetExchangeRatesForTests,
  convertToEUR,
  FALLBACK_RATES,
  getExchangeRates,
  initializeExchangeRates,
  parseRatesResponse,
} from '@/utils/currency'

const okResponse = (rates: Record<string, number>) =>
  ({ ok: true, status: 200, json: async () => ({ rates }) }) as Response

describe('currency', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetExchangeRatesForTests()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('never converts 1:1 before rates load: uses built-in rates on a first visit', () => {
    expect(convertToEUR(100, 'USD')).toBeCloseTo(100 * FALLBACK_RATES.USD)
    expect(convertToEUR(100, 'GEL')).toBeCloseTo(100 * FALLBACK_RATES.GEL)
    expect(convertToEUR(100, 'EUR')).toBe(100)
  })

  it('uses the last stored rates, even from an earlier day, until fresh ones arrive', () => {
    localStorage.setItem('exchangeRates', JSON.stringify({ rates: { EUR: 1, USD: 0.9, GEL: 0.3 }, date: '2020-01-01' }))
    __resetExchangeRatesForTests()
    expect(convertToEUR(10, 'USD')).toBeCloseTo(9)
  })

  it('parses the API payload and rejects unusable ones', () => {
    expect(parseRatesResponse({ rates: { USD: 2, GEL: 4 } })).toEqual({ EUR: 1, USD: 0.5, GEL: 0.25 })
    expect(parseRatesResponse({ rates: { USD: 0, GEL: 4 } })).toBeNull()
    expect(parseRatesResponse({})).toBeNull()
    expect(parseRatesResponse(null)).toBeNull()
  })

  it('loads fresh rates with a timeout signal, reports the change and caches them', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.signal).toBeDefined()
      return okResponse({ USD: 2, GEL: 4 })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(initializeExchangeRates()).resolves.toBe(true)
    expect(getExchangeRates()).toEqual({ EUR: 1, USD: 0.5, GEL: 0.25 })
    expect(JSON.parse(localStorage.getItem('exchangeRates')!).rates.USD).toBe(0.5)
    // Same day: no second request
    await expect(initializeExchangeRates()).resolves.toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('shares one request between concurrent callers', async () => {
    const fetchMock = vi.fn(async () => okResponse({ USD: 2, GEL: 4 }))
    vi.stubGlobal('fetch', fetchMock)
    await Promise.all([initializeExchangeRates(), initializeExchangeRates(), initializeExchangeRates()])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('on failure keeps the last rates, never rejects, and backs off instead of refetching', async () => {
    const fetchMock = vi.fn(async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError')
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(initializeExchangeRates()).resolves.toBe(false)
    expect(getExchangeRates()).toEqual(FALLBACK_RATES)
    await expect(initializeExchangeRates()).resolves.toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
