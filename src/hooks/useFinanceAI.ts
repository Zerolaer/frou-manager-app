import { useCallback, useRef, useState } from 'react'
import { sendFinanceAIChat } from '@/features/finance/ai/client'
import { applyFinanceAIActions, parseFinanceAIPayload, planFinanceAIActions } from '@/features/finance/ai/actions'
import { sanitizeFinanceAIActions } from '@/features/finance/ai/parse'
import { fetchFinanceSnapshotForAI } from '@/features/finance/snapshot'
import type { FinanceChatMessage, FinanceAIProposal, FinanceSnapshot } from '@/features/finance/ai/types'
import type { Cat } from '@/types/shared'

function newMessageId(): string {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

type UseFinanceAIOptions = {
  allowWrites?: boolean
  activeMonthIndex?: number
  userId?: string | null
  onDataChanged?: () => void
}

export function useFinanceAI(
  year: number,
  income: Cat[],
  expense: Cat[],
  options: UseFinanceAIOptions = {}
) {
  const [messages, setMessages] = useState<FinanceChatMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const snapshotRef = useRef<FinanceSnapshot | null>(null)
  const optionsRef = useRef(options)
  optionsRef.current = options

  const ensureSnapshot = useCallback(async (): Promise<FinanceSnapshot> => {
    const snapshot = await fetchFinanceSnapshotForAI(year, {
      includeCells: true,
      income,
      expense,
    })
    snapshotRef.current = snapshot
    return snapshot
  }, [year, income, expense])

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || loading) return

      const userMsg: FinanceChatMessage = {
        id: newMessageId(),
        role: 'user',
        content: trimmed,
        created_at: new Date().toISOString(),
      }

      setMessages((prev) => [...prev, userMsg])
      setLoading(true)
      setError(null)

      try {
        const snapshot = await ensureSnapshot()
        const history = [...messages, userMsg].map((m) => ({
          role: m.role,
          content: m.content,
        }))
        const { allowWrites, activeMonthIndex, userId, onDataChanged } = optionsRef.current

        const response = await sendFinanceAIChat({
          messages: history,
          snapshot,
          locale: 'ru',
          allowWrites,
          activeMonthIndex,
        })

        if (response.error) {
          setError(response.error)
          return
        }

        const parsed = parseFinanceAIPayload(response.message)
        const actions = response.actions?.length ? sanitizeFinanceAIActions(response.actions) : parsed.actions
        const looksLikeJson = /^\s*\{/.test(response.message) || response.message.includes('```json')
        let reply = looksLikeJson ? parsed.reply : response.message || parsed.reply
        let proposal: FinanceAIProposal | undefined

        // The model only proposes changes. Nothing is written until the user presses Apply.
        if (allowWrites && actions.length && userId) {
          const plan = planFinanceAIActions({
            snapshot,
            actions,
            activeMonthIndex: activeMonthIndex ?? snapshot.temporal.calendar_month_index,
          })
          if (plan.errors.length) reply = `${reply}\n\n${plan.errors.join('\n')}`
          if (plan.items.length) {
            proposal = {
              actions: plan.items.map((item) => item.action),
              preview: plan.items.map((item) => item.label),
              status: 'pending',
            }
          }
        }

        const assistantMsg: FinanceChatMessage = {
          id: newMessageId(),
          role: 'assistant',
          content: reply,
          created_at: new Date().toISOString(),
          ...(proposal ? { proposal } : {}),
        }
        setMessages((prev) => [...prev, assistantMsg])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error')
      } finally {
        setLoading(false)
      }
    },
    [loading, messages, ensureSnapshot, year]
  )

  const updateProposal = useCallback((messageId: string, patch: Partial<FinanceAIProposal>) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId && m.proposal ? { ...m, proposal: { ...m.proposal, ...patch } } : m))
    )
  }, [])

  const confirmProposal = useCallback(
    async (messageId: string) => {
      const message = messages.find((m) => m.id === messageId)
      const proposal = message?.proposal
      const { activeMonthIndex, userId, onDataChanged } = optionsRef.current
      if (!proposal || proposal.status !== 'pending' || !userId) return
      updateProposal(messageId, { status: 'applying' })
      try {
        // Fresh totals: the grid may have changed since the proposal was shown.
        const snapshot = await ensureSnapshot()
        const result = await applyFinanceAIActions({
          userId,
          year,
          activeMonthIndex: activeMonthIndex ?? snapshot.temporal.calendar_month_index,
          snapshot,
          actions: proposal.actions,
        })
        snapshotRef.current = null
        if (result.applied.length) onDataChanged?.()
        updateProposal(messageId, { status: 'applied', result: [...result.applied, ...result.errors] })
      } catch (err) {
        updateProposal(messageId, { status: 'pending' })
        setError(err instanceof Error ? err.message : 'Unknown error')
      }
    },
    [messages, ensureSnapshot, updateProposal, year]
  )

  const cancelProposal = useCallback(
    (messageId: string) => updateProposal(messageId, { status: 'cancelled' }),
    [updateProposal]
  )

  const clearChat = useCallback(() => {
    setMessages([])
    setError(null)
    snapshotRef.current = null
  }, [])

  return {
    messages,
    loading,
    error,
    sendMessage,
    clearChat,
    ensureSnapshot,
    confirmProposal,
    cancelProposal,
  }
}
