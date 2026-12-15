import { FunctionsHttpError } from '@supabase/supabase-js'

/**
 * supabase.functions.invoke() reports any non-2xx as a generic
 * "Edge Function returned a non-2xx status code". The useful part (status + JSON body
 * from our functions: { error, code }) lives on error.context, a fetch Response.
 */
export async function describeAiInvokeError(error: unknown, unavailableText: string): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response | undefined
    const status = res?.status
    let code: string | undefined
    try {
      const body = (await res?.clone().json()) as { code?: unknown } | undefined
      code = typeof body?.code === 'string' ? body.code : undefined
    } catch {
      // body was not JSON
    }
    if (code === 'daily_limit') return 'Дневной лимит запросов к AI исчерпан. Попробуйте завтра.'
    if (code === 'burst_limit' || status === 429) return 'Слишком много запросов к AI. Подождите минуту и попробуйте снова.'
    if (status === 504) return 'AI отвечал слишком долго. Попробуйте ещё раз.'
    if (status === 401) return 'Сессия истекла. Войдите в аккаунт заново.'
    return unavailableText
  }
  const message = error instanceof Error ? error.message : ''
  if (!message || /failed to send a request|unexpected end of json/i.test(message)) return unavailableText
  return message
}
