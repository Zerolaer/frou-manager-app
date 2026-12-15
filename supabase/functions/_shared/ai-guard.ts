// Shared cost guards for the OpenAI-backed Edge Functions.
//
// 1. Burst limit: in-memory, per isolate. Cheap first line, but resets when the isolate is recycled.
// 2. Daily quota: durable, in Postgres (public.ai_consume_quota, migration 20261215120000_ai_usage_quota.sql).
//    Per user per day, plus a global ceiling per day so a signup wave or a script cannot burn the key.
// 3. Timeout on the OpenAI request so a stuck upstream does not hang the function.
//
// Secrets (all optional): AI_USER_DAILY_LIMIT (default 50), AI_GLOBAL_DAILY_LIMIT (default 5000),
// OPENAI_TIMEOUT_MS (default 45000). Also set a hard monthly budget in the OpenAI project settings.

// deno-lint-ignore no-explicit-any
type SupabaseLike = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }> }

export type AiFeature = 'finance_chat' | 'canvas_layout'

const burstBuckets = new Map<string, number[]>()

function envInt(name: string, fallback: number): number {
  const raw = Deno.env.get(name)
  const n = raw ? Number.parseInt(raw, 10) : NaN
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

function consumeBurst(key: string, maxPerWindow: number, windowMs: number): boolean {
  const now = Date.now()
  const recent = (burstBuckets.get(key) ?? []).filter((t) => now - t < windowMs)
  if (recent.length >= maxPerWindow) {
    burstBuckets.set(key, recent)
    return false
  }
  recent.push(now)
  burstBuckets.set(key, recent)
  // Keep the map from growing without bound in long-lived isolates.
  if (burstBuckets.size > 5000) {
    for (const [k, v] of burstBuckets) {
      if (!v.some((t) => now - t < windowMs)) burstBuckets.delete(k)
    }
  }
  return true
}

export type QuotaResult = { ok: true } | { ok: false; status: number; error: string; code: string }

/**
 * Must be called with a Supabase client authenticated as the end user (their JWT),
 * so auth.uid() inside the RPC is that user.
 */
export async function checkAiQuota(supabase: SupabaseLike, userId: string, feature: AiFeature): Promise<QuotaResult> {
  if (!consumeBurst(`${feature}:${userId}`, 10, 60_000)) {
    return { ok: false, status: 429, code: 'burst_limit', error: 'Too many AI requests. Please wait a minute.' }
  }

  const { data, error } = await supabase.rpc('ai_consume_quota', {
    p_feature: feature,
    p_user_daily_limit: envInt('AI_USER_DAILY_LIMIT', 50),
    p_global_daily_limit: envInt('AI_GLOBAL_DAILY_LIMIT', 5000),
  })

  if (error) {
    // Fail closed: without the quota table we cannot bound spend.
    console.error('ai_consume_quota failed:', error.message ?? error)
    return { ok: false, status: 503, code: 'quota_unavailable', error: 'AI is temporarily unavailable.' }
  }
  if (data === 'user_limit') {
    return { ok: false, status: 429, code: 'daily_limit', error: 'Daily AI limit reached. Try again tomorrow.' }
  }
  if (data === 'global_limit') {
    console.error(`ai global daily limit reached for ${feature}`)
    return { ok: false, status: 503, code: 'global_limit', error: 'AI is temporarily unavailable.' }
  }
  if (data !== 'ok') {
    return { ok: false, status: 401, code: 'unauthenticated', error: 'Unauthorized' }
  }
  return { ok: true }
}

/** fetch() to OpenAI with a hard timeout. Throws on timeout (caught by the handler's catch). */
export function fetchOpenAI(body: unknown, apiKey: string): Promise<Response> {
  return fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(envInt('OPENAI_TIMEOUT_MS', 45_000)),
  })
}

export function isTimeoutError(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')
}
