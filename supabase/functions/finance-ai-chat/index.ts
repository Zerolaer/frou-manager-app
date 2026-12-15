import { createClient } from 'npm:@supabase/supabase-js@2.89.0'
import { checkAiQuota, fetchOpenAI, isTimeoutError } from '../_shared/ai-guard.ts'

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


function parsePayload(raw: string): { message: string; actions: unknown[] } {
  const trimmed = raw.trim()
  const tryParse = (text: string) => {
    try {
      return JSON.parse(text) as Record<string, unknown>
    } catch {
      return null
    }
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const obj =
    tryParse(fenced?.[1]?.trim() || '') ||
    tryParse(trimmed) ||
    (() => {
      const start = trimmed.indexOf('{')
      const end = trimmed.lastIndexOf('}')
      return start >= 0 && end > start ? tryParse(trimmed.slice(start, end + 1)) : null
    })()
  if (obj && typeof obj === 'object') {
    const message = String(obj.reply ?? obj.message ?? obj.text ?? '').trim()
    const actions = Array.isArray(obj.actions) ? obj.actions : obj.action ? [obj.action] : []
    if (message || actions.length) {
      return { message: message || 'Готово.', actions }
    }
  }
  return { message: trimmed, actions: [] }
}

function buildSystemPrompt(gridContext: string): string {
  return `Ты — финансовый ассистент Frou Manager. Режим: ТОЛЬКО АНАЛИЗ (read-only).

ЯЗЫК (КРИТИЧНО):
- Отвечай ИСКЛЮЧИТЕЛЬНО на русском языке.
- Запрещено отвечать на английском.

ДАННЫЕ:
- «Текущий месяц» = только из блока КАЛЕНДАРЬ, НЕ лучший месяц по расходам (например Октябрь).

ЗАПИСИ В ЯЧЕЙКАХ (КРИТИЧНО):
- included=true / [открыто ✓] / чекбокс включён → запись УЧИТЫВАЕТСЯ в итогах.
- included=false / [закрыто ✗] / чекбокс снят → запись НЕ УЧИТЫВАЕТСЯ — игнорируй при подсчётах.
- Итоги ячеек и сводные суммы уже без закрытых записей.

ДАННЫЕ СЕТКИ:
${gridContext}`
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
    const systemPrompt = buildSystemPrompt(contextText.slice(0, MAX_GRID_CONTEXT_CHARS))
    const prelude = allowWrites
      ? [
          { role: 'user', content: 'Подтверди: отвечаешь одним JSON с полями reply и actions, reply только на русском.' },
          { role: 'assistant', content: '{"reply":"Понял. Буду отвечать JSON с reply на русском и actions.","actions":[]}' },
        ]
      : [
          { role: 'user', content: 'Подтверди: будешь отвечать только на русском языке.' },
          { role: 'assistant', content: 'Да, буду отвечать только на русском языке, используя правильный текущий месяц из данных.' },
        ]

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
        temperature: allowWrites ? 0.1 : 0.3,
        max_tokens: 1500,
        ...(allowWrites ? { response_format: { type: 'json_object' } } : {}),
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
    const parsed = allowWrites ? parsePayload(raw) : { message: raw, actions: [] }

    return new Response(JSON.stringify({ message: parsed.message, actions: parsed.actions }), {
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
