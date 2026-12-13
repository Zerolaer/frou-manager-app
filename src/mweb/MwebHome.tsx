import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useSafeTranslation } from '@/utils/safeTranslation'
import TasksTodayWidget from '@/components/dashboard/widgets/TasksTodayWidget'
import TasksStatsWidget from '@/components/dashboard/widgets/TasksStatsWidget'
import ProductivityWidget from '@/components/dashboard/widgets/ProductivityWidget'
import PrioritiesWidget from '@/components/dashboard/widgets/PrioritiesWidget'
import PlannedExpensesWidget from '@/components/dashboard/widgets/PlannedExpensesWidget'
import BudgetWidget from '@/components/dashboard/widgets/BudgetWidget'

/** Phone overview: the desktop widgets in one column, each group linking to where you act. */
export default function MwebHome() {
  const { t } = useSafeTranslation()
  const [selectedWeek, setSelectedWeek] = useState<Date>(new Date())

  // Same event the desktop dashboard listens to; the header owns the week selector.
  useEffect(() => {
    const onWeek = (event: Event) => setSelectedWeek((event as CustomEvent<Date>).detail)
    window.addEventListener('subheader-week-change', onWeek)
    return () => window.removeEventListener('subheader-week-change', onWeek)
  }, [])

  const section = (title: string, to: string, linkLabel: string) => (
    <div className="mweb-section">
      <h2>{title}</h2>
      <Link to={to} className="mweb-section__link">
        {linkLabel}
        <ChevronRight aria-hidden />
      </Link>
    </div>
  )

  return (
    <div className="mweb-page mweb-home">
      {section(t('mweb.home.today'), '/tasks', t('mweb.home.allTasks'))}
      <div className="mweb-card">
        <TasksTodayWidget />
      </div>

      <div className="mweb-section">
        <h2>{t('mweb.home.week')}</h2>
      </div>
      <div className="mweb-home__pair">
        <div className="mweb-card">
          <TasksStatsWidget type="total" selectedWeek={selectedWeek} />
        </div>
        <div className="mweb-card">
          <TasksStatsWidget type="completed" selectedWeek={selectedWeek} />
        </div>
      </div>
      <div className="mweb-card">
        <ProductivityWidget selectedWeek={selectedWeek} />
      </div>
      <div className="mweb-card">
        <PrioritiesWidget />
      </div>

      {section(t('mweb.home.money'), '/finance', t('mweb.home.openFinance'))}
      <div className="mweb-card">
        <PlannedExpensesWidget />
      </div>
      <div className="mweb-card">
        <BudgetWidget />
      </div>
    </div>
  )
}
