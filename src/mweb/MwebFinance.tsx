import { useState } from 'react'
import {
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  ReceiptText,
  Trash2,
} from 'lucide-react'
import ActionSheet, { type SheetAction } from './ActionSheet'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { buildChildrenMap, canAddSubcategory, computeDescendantSums, orderCategories } from '@/features/finance/utils'
import type { Cat } from '@/types/shared'

export type MoneyKind = 'income' | 'expense'

type Props = {
  loading: boolean
  year: number
  onYear: (year: number) => void
  month: number
  onMonth: (month: number) => void
  monthNames: string[]
  income: Cat[]
  expense: Cat[]
  collapsed: Record<string, boolean>
  onToggleCollapse: (id: string) => void
  totalIncome: number[]
  totalExpense: number[]
  balance: number[]
  fmt: (value: number) => string
  pickOpen: boolean
  onPickClose: () => void
  onBreakdown: (month: number) => void
  onOpenCell: (cat: Cat, type: MoneyKind, month: number) => void
  onAddCategory: (type: MoneyKind) => void
  onAddSub: (cat: Cat, type: MoneyKind) => void
  onRename: (cat: Cat, type: MoneyKind) => void
  onDelete: (cat: Cat, type: MoneyKind) => void
  onCopy: (cat: Cat, month: number) => void
  canPaste: boolean
  onPaste: (cat: Cat, type: MoneyKind, month: number) => void
}

type Target = { cat: Cat; type: MoneyKind }

/** Phone view of the yearly grid: one month at a time, same values and handlers as the table. */
export default function MwebFinance(props: Props) {
  const { t } = useSafeTranslation()
  const { year, month, monthNames, fmt, collapsed, loading } = props
  const [menu, setMenu] = useState<Target | null>(null)
  const [byMonth, setByMonth] = useState<Target | null>(null)

  const groups = (['income', 'expense'] as const).map((type) => {
    const list = type === 'income' ? props.income : props.expense
    const children = buildChildrenMap(list)
    const sums = computeDescendantSums(list)
    return {
      type,
      list,
      rows: orderCategories(list),
      children,
      // Parents show the sum of their subcategories, exactly like the desktop grid.
      valuesOf: (cat: Cat) => (children[cat.id] ? sums[cat.id] : cat.values),
      total: (type === 'income' ? props.totalIncome : props.totalExpense)[month],
    }
  })

  const isParent = (target: Target) =>
    !!groups.find((g) => g.type === target.type)?.children[target.cat.id]

  const stepMonth = (delta: number) => {
    const next = month + delta
    if (next < 0) {
      props.onYear(year - 1)
      props.onMonth(11)
    } else if (next > 11) {
      props.onYear(year + 1)
      props.onMonth(0)
    } else {
      props.onMonth(next)
    }
  }

  const menuActions = (): SheetAction[] => {
    if (!menu) return []
    const { cat, type } = menu
    const parent = isParent(menu)
    const value = groups.find((g) => g.type === type)!.valuesOf(cat)[month] ?? 0
    const actions: SheetAction[] = []
    if (!parent) {
      actions.push({ id: 'open', label: t('mweb.finance.open'), icon: <ReceiptText />, onSelect: () => props.onOpenCell(cat, type, month) })
    }
    actions.push({ id: 'year', label: t('mweb.finance.byMonth'), icon: <CalendarRange />, onSelect: () => setByMonth(menu) })
    if (!parent && (value !== 0 || cat.hasDirectEntries)) {
      actions.push({ id: 'copy', label: t('mweb.finance.copy'), icon: <Copy />, onSelect: () => props.onCopy(cat, month) })
    }
    if (!parent && props.canPaste) {
      actions.push({ id: 'paste', label: t('mweb.finance.paste'), icon: <ClipboardPaste />, onSelect: () => props.onPaste(cat, type, month) })
    }
    actions.push({ id: 'rename', label: t('mweb.finance.rename'), icon: <Pencil />, onSelect: () => props.onRename(cat, type) })
    if (canAddSubcategory(cat)) {
      actions.push({ id: 'sub', label: t('mweb.finance.addSub'), icon: <FolderPlus />, onSelect: () => props.onAddSub(cat, type) })
    }
    actions.push({ id: 'delete', label: t('mweb.finance.deleteCategory'), icon: <Trash2 />, destructive: true, onSelect: () => props.onDelete(cat, type) })
    return actions
  }

  // Only leaf categories hold entries.
  const pickActions: SheetAction[] = groups.flatMap((group) =>
    group.rows
      .filter((cat) => !group.children[cat.id])
      .map((cat) => {
        const parent = cat.parent_id ? group.list.find((c) => c.id === cat.parent_id) : undefined
        return {
          id: cat.id,
          label: `${t(`finance.${group.type}`)} · ${parent ? `${parent.name} · ` : ''}${cat.name}`,
          onSelect: () => props.onOpenCell(cat, group.type, month),
        }
      })
  )

  const byMonthValues = byMonth ? groups.find((g) => g.type === byMonth.type)!.valuesOf(byMonth.cat) : []

  return (
    <div className="mweb-page mweb-finance">
      <div className="mweb-weekbar">
        <button type="button" className="mweb-icon-btn" aria-label={t('mweb.finance.previousMonth')} onClick={() => stepMonth(-1)}>
          <ChevronLeft aria-hidden />
        </button>
        <span className="mweb-finance__period">
          <select aria-label={t('mweb.finance.month')} value={month} onChange={(e) => props.onMonth(Number(e.target.value))}>
            {monthNames.map((name, index) => (
              <option key={index} value={index}>
                {name}
              </option>
            ))}
          </select>
          <select aria-label={t('mweb.finance.year')} value={year} onChange={(e) => props.onYear(Number(e.target.value))}>
            {Array.from({ length: 9 }, (_, i) => year - 4 + i).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </span>
        <button type="button" className="mweb-icon-btn" aria-label={t('mweb.finance.nextMonth')} onClick={() => stepMonth(1)}>
          <ChevronRight aria-hidden />
        </button>
      </div>

      {loading ? (
        <div className="mweb-state" role="status">
          {t('mweb.loading')}
        </div>
      ) : (
        <>
          <button type="button" className="mweb-balance" onClick={() => props.onBreakdown(month)}>
            <span>{t('finance.balance')}</span>
            <strong>{fmt(props.balance[month])}</strong>
            <span className="mweb-balance__hint">
              {t('mweb.finance.breakdown')}
              <ChevronRight aria-hidden />
            </span>
          </button>

          {groups.map((group) => (
            <section key={group.type} className="mweb-finance__group">
              <div className="mweb-section">
                <h2>
                  {t(`finance.${group.type}`)} · {fmt(group.total)}
                </h2>
                <button
                  type="button"
                  className="mweb-icon-btn"
                  aria-label={`${t('mweb.finance.addCategory')}: ${t(`finance.${group.type}`)}`}
                  onClick={() => props.onAddCategory(group.type)}
                >
                  <FolderPlus aria-hidden />
                </button>
              </div>

              {group.rows.length === 0 ? (
                <div className="mweb-state">{t('mweb.finance.noCategories')}</div>
              ) : (
                <ul className="mweb-list">
                  {group.rows.map((cat) => {
                    if (cat.parent_id && collapsed[cat.parent_id]) return null
                    const parent = !!group.children[cat.id]
                    return (
                      <li key={cat.id} className={`mweb-row ${cat.parent_id ? 'mweb-row--child' : ''}`}>
                        {parent ? (
                          <button
                            type="button"
                            className="mweb-icon-btn"
                            aria-expanded={!collapsed[cat.id]}
                            aria-label={cat.name}
                            onClick={() => props.onToggleCollapse(cat.id)}
                          >
                            {collapsed[cat.id] ? <ChevronRight aria-hidden /> : <ChevronDown aria-hidden />}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="mweb-row__main"
                          onClick={() => (parent ? props.onToggleCollapse(cat.id) : props.onOpenCell(cat, group.type, month))}
                        >
                          <span className="mweb-row__title">{cat.name}</span>
                          <span className="mweb-row__amount">{fmt(group.valuesOf(cat)[month] ?? 0)}</span>
                        </button>
                        <button
                          type="button"
                          className="mweb-icon-btn"
                          aria-label={t('mweb.finance.categoryActions', { name: cat.name })}
                          onClick={() => setMenu({ cat, type: group.type })}
                        >
                          <MoreHorizontal aria-hidden />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          ))}
        </>
      )}

      <ActionSheet open={!!menu} title={menu ? `${menu.cat.name} · ${monthNames[month]} ${year}` : ''} actions={menuActions()} onClose={() => setMenu(null)} />

      <ActionSheet open={!!byMonth} title={byMonth ? `${byMonth.cat.name} · ${year}` : ''} onClose={() => setByMonth(null)}>
        {monthNames.map((name, index) => (
          <button
            key={index}
            type="button"
            className={`mobile-action-sheet__item ${index === month ? 'mweb-sheet__item--active' : ''}`}
            onClick={() => {
              props.onMonth(index)
              setByMonth(null)
            }}
          >
            <span className="mweb-sheet__label">{name}</span>
            <span className="mweb-row__amount">{fmt(byMonthValues[index] ?? 0)}</span>
          </button>
        ))}
      </ActionSheet>

      <ActionSheet
        open={props.pickOpen}
        title={`${t('mweb.finance.pickCategory')} · ${monthNames[month]} ${year}`}
        actions={pickActions}
        onClose={props.onPickClose}
      >
        {pickActions.length === 0 ? (
          <button
            type="button"
            className="mobile-action-sheet__item"
            onClick={() => {
              props.onPickClose()
              props.onAddCategory('expense')
            }}
          >
            <Plus aria-hidden />
            <span className="mweb-sheet__label">{t('mweb.finance.addCategory')}</span>
          </button>
        ) : null}
      </ActionSheet>
    </div>
  )
}
