import React, { useCallback, useRef, useState } from 'react'
import { format } from 'date-fns'
import TaskAddModal from '@/components/TaskAddModal'
import ModernTaskModal from '@/components/ModernTaskModal'
import { useSupabaseAuth } from '@/hooks/useSupabaseAuth'
import { supabase } from '@/lib/supabaseClient'
import { logger } from '@/lib/monitoring'
import { filterVisibleTaskProjects } from '@/lib/taskProjects'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { useModalConfirm } from '@/utils/modalConfirm'
import { updateCanvasProjectBoard } from '@/features/canvas/api'
import type { CanvasBoardState, CanvasNode } from '@/features/canvas/types'
import type { Project, Todo } from '@/types/shared'

const TASK_SELECT =
  'id,project_id,title,description,date,position,priority,tag,scheduled_time,todos,status,recurring_task_id,parent_task_id'

type TaskDraft = { nodeId: string; title: string; description: string }
type OpenTask = { nodeId: string; task: React.ComponentProps<typeof ModernTaskModal>['task'] }

type Options = {
  projectId: string
  /** Актуальное состояние доски, где у блока nodeId выставлена (или снята) связь */
  boardWithTask: (nodeId: string, taskId: string | null) => CanvasBoardState
  /** Применить связь к доске в UI и поставить в очередь сохранения */
  applyTaskLink: (nodeId: string, taskId: string | null) => void
}

/** Задача из одного блока Canvas: создание, открытие и связь с блоком */
export function useCanvasTaskLink({ projectId, boardWithTask, applyTaskLink }: Options) {
  const { t } = useSafeTranslation()
  const { alert } = useModalConfirm()
  const { userId } = useSupabaseAuth()
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const [opened, setOpened] = useState<OpenTask | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const pendingRef = useRef<Promise<void> | null>(null)

  const openCreate = useCallback(
    (node: CanvasNode) => {
      if (node.taskId) return
      // Заголовок стикера по умолчанию — не содержимое блока
      const own = node.title.trim()
      const title =
        node.kind === 'sticky' && own === t('canvas.stickyDefaultTitle') ? '' : own
      setDraft({
        nodeId: node.id,
        title: title || node.text.trim().split('\n')[0].slice(0, 120),
        description: node.text,
      })
      void supabase
        .from('tasks_projects')
        .select('id,name')
        .order('created_at', { ascending: true })
        .then(({ data }) => {
          setProjects(
            filterVisibleTaskProjects((data as Project[]) || [], t('projects.uncategorized'))
          )
        })
    },
    [t]
  )

  const openTask = useCallback(
    async (node: CanvasNode) => {
      if (!node.taskId) return
      const { data, error } = await supabase
        .from('tasks_items')
        .select(TASK_SELECT)
        .eq('id', node.taskId)
        .maybeSingle()
      if (error) {
        logger.error('canvas open task', error)
        await alert(t('canvas.taskOpenError'), t('common.error'))
        return
      }
      if (!data) {
        // Задачу удалили в другом месте — снимаем мёртвую связь
        applyTaskLink(node.id, null)
        await alert(t('canvas.taskMissing'), t('common.error'))
        return
      }
      setOpened({ nodeId: node.id, task: data as OpenTask['task'] })
    },
    [alert, applyTaskLink, t]
  )

  const saveTask = async (
    nodeId: string,
    fields: {
      title: string
      description: string
      priority: string
      tag: string
      todos: Todo[]
      project_id: string | null
      date: string
      scheduled_time: string | null
    }
  ) => {
    if (!userId) throw new Error('No user')

    const { count, error: countError } = await supabase
      .from('tasks_items')
      .select('id', { count: 'exact', head: true })
      .eq('date', fields.date)
    if (countError) throw countError

    const { data, error } = await supabase
      .from('tasks_items')
      .insert({ ...fields, position: count ?? 0, user_id: userId })
      .select('id')
      .single()
    if (error) throw error
    const taskId = data.id as string

    try {
      await updateCanvasProjectBoard(projectId, boardWithTask(nodeId, taskId))
    } catch (linkError) {
      // Без связи задачу не оставляем: иначе повторная попытка создаст дубль
      const { error: rollbackError } = await supabase
        .from('tasks_items')
        .delete()
        .eq('id', taskId)
      if (!rollbackError) throw linkError
      // Удалить не вышло — сохраняем связь, очередь доски повторит запись
      logger.error('canvas task rollback', rollbackError)
    }
    applyTaskLink(nodeId, taskId)
  }

  const modals = (
    <>
      {draft && (
        <TaskAddModal
          key={draft.nodeId}
          open
          dateLabel=""
          projects={projects}
          initialValues={draft}
          allowRecurring={false}
          onClose={() => {
            if (!pendingRef.current) setDraft(null)
          }}
          onSubmit={(title, description, priority, tag, todos, projId, date, _recurring, time) => {
            // Повторный сабмит получает тот же промис, а не вторую вставку
            pendingRef.current ??= saveTask(draft.nodeId, {
              title: title.trim(),
              description,
              priority,
              tag,
              todos,
              project_id: projId || null,
              date: format(date ?? new Date(), 'yyyy-MM-dd'),
              scheduled_time: time ?? null,
            })
              .catch(async (error) => {
                logger.error('canvas create task', error)
                await alert(t('canvas.taskCreateError'), t('common.error'))
                throw error
              })
              .finally(() => {
                pendingRef.current = null
              })
            return pendingRef.current
          }}
        />
      )}
      {opened && (
        <ModernTaskModal
          key={opened.task?.id}
          open
          position="right"
          task={opened.task}
          onClose={() => setOpened(null)}
          onUpdated={(task) => {
            if (!task) {
              applyTaskLink(opened.nodeId, null)
              setOpened(null)
              return
            }
            setOpened((prev) =>
              prev && prev.task?.id === task.id ? { ...prev, task } : prev
            )
          }}
        />
      )}
    </>
  )

  return { isOpen: !!draft || !!opened, openCreate, openTask, modals }
}
