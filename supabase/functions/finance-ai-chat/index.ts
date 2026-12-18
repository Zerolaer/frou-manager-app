import { createClient } from 'npm:@supabase/supabase-js@2.89.0'
import { checkAiQuota, fetchOpenAI, isTimeoutError } from '../_shared/ai-guard.ts'
import { buildFinanceChatSystemPrompt, financeChatPrelude, parseFinanceAIPayload } from '../_shared/finance-ai-core.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type ChatMessage = { role: 'user' | 'assistant'; content: string }

type RequestBody = {
  messages: ChatMessage[]
  snapshot: Record<string, unknown>
  gridContext?: string
  locale?: string
  allowWrites?: boolean
  activeMonthIndex?: number
}

const MAX_MESSAGES = 20
const MAX_CONTENT_CHARS = 4000
// ~500 chars per category (two summary lines + leaf catalog line): room for ~80 categories.
const MAX_GRID_CONTEXT_CHARS = 40_000

function sanitizeMessages(input: unknown): ChatMessage[] {
  if (!Array.isArray(input)) return []
  const out: ChatMessage[] = []
  for (const item of input) {
    if (!item || typeof item !== 'object') continue
    const role = (item as { role?: string }).role
    const content = (item as { content?: unknown }).content
    if (role !== 'user' && role !== 'assistant') continue
    if (typeof content !== 'string' || !content.trim()) continue
    out.push({ role, content: content.slice(0, MAX_CONTENT_CHARS) })
    if (out.length >= MAX_MESSAGES) break
  }
  return out
}


Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const openaiKey = Deno.env.get('OPENAI_API_KEY')

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (!openaiKey) {
      return new Response(
        JSON.stringify({ error: 'AI is not configured on the server.' }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const body = (await req.json()) as RequestBody
    const messages = sanitizeMessages(body.messages)
    const { snapshot, gridContext, allowWrites = false } = body

    if (!messages.length || !snapshot) {
      return new Response(JSON.stringify({ error: 'Invalid request body' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const quotaClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const quota = await checkAiQuota(quotaClient, user.id, 'finance_chat')
    if (!quota.ok) {
      return new Response(JSON.stringify({ error: quota.error, code: quota.code }), {
        status: quota.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const contextText = typeof gridContext === 'string' && gridContext ? gridContext : JSON.stringify(snapshot)
    const snapshotInfo = snapshot as { year?: unknown; temporal?: { reference_month_index?: unknown; calendar_month_index?: unknown } }
    const year = typeof snapshotInfo.year === 'number' ? snapshotInfo.year : new Date().getUTCFullYear()
    const monthCandidates = [body.activeMonthIndex, snapshotInfo.temporal?.reference_month_index, snapshotInfo.temporal?.calendar_month_index]
    const activeMonthIndex =
      (monthCandidates.find((m) => typeof m === 'number' && m >= 0 && m <= 11) as number | undefined) ?? new Date().getUTCMonth()
    const systemPrompt = buildFinanceChatSystemPrompt({
      gridContext: contextText.slice(0, MAX_GRID_CONTEXT_CHARS),
      allowWrites: allowWrites === true,
      year,
      activeMonthIndex,
    })
    const prelude = financeChatPrelude(allowWrites === true)

    const openaiMessages = [
      { role: 'system', content: systemPrompt },
      ...prelude,
      ...messages,
    ]

    const model = Deno.env.get('OPENAI_MODEL') || 'gpt-4o-mini'

    const openaiRes = await fetchOpenAI(
      {
        model,
        messages: openaiMessages,
        temperature: allowWrites === true ? 0.1 : 0.3,
        max_tokens: 1500,
        ...(allowWrites === true ? { response_format: { type: 'json_object' } } : {}),
      },
      openaiKey
    )

    if (!openaiRes.ok) {
      const errText = await openaiRes.text()
      console.error('OpenAI error:', errText)
      return new Response(
        JSON.stringify({ error: `OpenAI API error: ${openaiRes.status}` }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const openaiData = await openaiRes.json()
    const raw = openaiData.choices?.[0]?.message?.content ?? ''
    // Actions are only proposals: they are validated here and the client applies them after the user confirms.
    const parsed = allowWrites === true ? parseFinanceAIPayload(raw) : { reply: raw, actions: [] }

    return new Response(JSON.stringify({ message: parsed.reply, actions: parsed.actions }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    console.error('finance-ai-chat error:', err)
    const timedOut = isTimeoutError(err)
    return new Response(
      JSON.stringify({ error: timedOut ? 'AI took too long to respond. Please try again.' : 'Internal error' }),
      { status: timedOut ? 504 : 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
