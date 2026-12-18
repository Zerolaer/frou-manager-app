// The parser and validator live in one module shared with the Edge Function and the dev API.
export type { FinanceAIAction, FinanceAIParsed } from '../../../../supabase/functions/_shared/finance-ai-core'
export {
  FINANCE_AI_LIMITS,
  parseFinanceAIPayload,
  sanitizeFinanceAIAction,
  sanitizeFinanceAIActions,
} from '../../../../supabase/functions/_shared/finance-ai-core'
