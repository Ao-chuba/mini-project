import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  AlertCircle,
  Flame,
  RefreshCw,
  Scale,
  Trash2,
  Utensils,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { activitiesApi, dashboardApi, mealsApi } from '../api/client'

export default function DashboardPage({ onNavigate, theme = 'dark' }) {
  const [range, setRange] = useState('day')
  const [dashboard, setDashboard] = useState(null)
  const [meals, setMeals] = useState([])
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const isDark = theme === 'dark'
  const gridStroke = isDark ? '#262626' : '#e2e8f0'
  const axisTickColor = isDark ? '#a1a1aa' : '#475569'
  const tooltipStyle = isDark
    ? {
        backgroundColor: '#0a0a0a',
        border: '1px solid #262626',
        borderRadius: '0.75rem',
        color: '#f4f4f5',
        fontSize: '12px',
      }
    : {
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '0.75rem',
        color: '#0f172a',
        fontSize: '12px',
      }

  const loadData = useCallback(async (selectedRange) => {
    setLoading(true)
    setError('')
    try {
      const dash = await dashboardApi.get(selectedRange)
      const [mealList, activityList] = await Promise.all([
        mealsApi.list({ start_date: dash.start_date, end_date: dash.end_date, limit: 50 }),
        activitiesApi.list({ start_date: dash.start_date, end_date: dash.end_date, limit: 50 }),
      ])
      setDashboard(dash)
      setMeals(mealList)
      setActivities(activityList)
    } catch (err) {
      setError(err.message || 'Failed to load dashboard data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData(range)
  }, [range, loadData])

  const handleDeleteMeal = async (id) => {
    try {
      await mealsApi.remove(id)
      loadData(range)
    } catch (err) {
      setError(err.message || 'Failed to delete meal.')
    }
  }

  const handleDeleteActivity = async (id) => {
    try {
      await activitiesApi.remove(id)
      loadData(range)
    } catch (err) {
      setError(err.message || 'Failed to delete activity.')
    }
  }

  const totals = dashboard?.totals
  const macroChartData = totals
    ? [
        { name: 'Protein (g)', grams: totals.protein_g },
        { name: 'Carbs (g)', grams: totals.carbs_g },
        { name: 'Fat (g)', grams: totals.fat_g },
      ]
    : []

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800 dark:bg-neutral-900">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Energy Balance Dashboard
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {dashboard
              ? `${dashboard.start_date} to ${dashboard.end_date} · ${dashboard.notice}`
              : 'Daily and weekly dietary intake and expenditure estimates.'}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-medium dark:border dark:border-neutral-800 dark:bg-neutral-950">
            <button
              type="button"
              onClick={() => setRange('day')}
              className={`min-h-[34px] rounded-md px-3.5 py-1.5 transition ${
                range === 'day'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-emerald-500 dark:text-neutral-950 dark:font-semibold'
                  : 'text-slate-600 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              Day
            </button>
            <button
              type="button"
              onClick={() => setRange('week')}
              className={`min-h-[34px] rounded-md px-3.5 py-1.5 transition ${
                range === 'week'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-emerald-500 dark:text-neutral-950 dark:font-semibold'
                  : 'text-slate-600 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              Week
            </button>
          </div>
          <button
            type="button"
            onClick={() => loadData(range)}
            aria-label="Refresh dashboard"
            className="min-h-[36px] rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-950 dark:text-orange-400 dark:hover:border-orange-500/40 dark:hover:bg-neutral-800"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => loadData(range)}
            className="rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-zinc-400">
          Loading dashboard...
        </div>
      ) : dashboard && totals ? (
        <>
          {!dashboard.profile_complete && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between dark:border-orange-500/30 dark:bg-orange-950/30 dark:text-orange-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-orange-400" />
                <span>
                  Complete your profile (age, sex, height, weight) to calculate estimated BMR,
                  expenditure, and energy balance.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="min-h-[36px] shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 dark:bg-orange-500 dark:text-neutral-950 dark:hover:bg-orange-400"
              >
                Complete profile
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-zinc-400">
                <span>Est. Intake</span>
                <Utensils className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-emerald-400">
                {totals.intake_kcal.toLocaleString()} kcal
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {dashboard.calorie_goal && range === 'day'
                  ? `Goal: ${dashboard.calorie_goal} kcal`
                  : `${totals.meal_count} meal(s) logged`}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-zinc-400">
                <span>Est. Expenditure</span>
                <Flame className="h-4 w-4 text-orange-500 dark:text-orange-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-orange-400">
                {totals.total_expenditure_kcal !== null
                  ? `${totals.total_expenditure_kcal.toLocaleString()} kcal`
                  : 'Profile needed'}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {totals.resting_expenditure_kcal !== null
                  ? `Rest ${totals.resting_expenditure_kcal} + Activity ${totals.activity_kcal}`
                  : `Activity burn: ${totals.activity_kcal} kcal`}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-zinc-400">
                <span>Est. Energy Balance</span>
                <Scale className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                {totals.energy_balance_kcal !== null
                  ? `${totals.energy_balance_kcal > 0 ? '+' : ''}${totals.energy_balance_kcal.toLocaleString()} kcal`
                  : '—'}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Intake − expenditure (estimate)
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-zinc-400">
                <span>Est. Macros</span>
                <Activity className="h-4 w-4 text-orange-500 dark:text-orange-400" />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center text-xs">
                <div className="rounded-lg bg-slate-50 p-1.5 dark:bg-neutral-950 dark:border dark:border-neutral-800">
                  <div className="text-slate-500 dark:text-zinc-400">Protein</div>
                  <div className="font-bold text-slate-900 dark:text-emerald-400">
                    {totals.protein_g}g
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-1.5 dark:bg-neutral-950 dark:border dark:border-neutral-800">
                  <div className="text-slate-500 dark:text-zinc-400">Carbs</div>
                  <div className="font-bold text-slate-900 dark:text-orange-400">
                    {totals.carbs_g}g
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-1.5 dark:bg-neutral-950 dark:border dark:border-neutral-800">
                  <div className="text-slate-500 dark:text-zinc-400">Fat</div>
                  <div className="font-bold text-slate-900 dark:text-zinc-100">{totals.fat_g}g</div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-8 dark:border-neutral-800 dark:bg-neutral-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Estimated Intake vs Expenditure ({range === 'day' ? 'Today' : 'Last 7 Days'})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Values are approximations based on food tables, BMR × 1.2, and MET estimates.
              </p>
              <div className="mt-4 h-60 w-full sm:h-64">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={dashboard.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: axisTickColor }} />
                    <YAxis tick={{ fontSize: 11, fill: axisTickColor }} width={44} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="intake_kcal"
                      name="Est. Intake (kcal)"
                      fill="#10b981"
                      radius={[4, 4, 0, 0]}
                    />
                    {dashboard.profile_complete && (
                      <Bar
                        dataKey="expenditure_kcal"
                        name="Est. Expenditure (kcal)"
                        fill="#f97316"
                        radius={[4, 4, 0, 0]}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-4 dark:border-neutral-800 dark:bg-neutral-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Estimated Macronutrients
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Total grams across selected period.
              </p>
              <div className="mt-4 h-60 w-full sm:h-64">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={macroChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: axisTickColor }} />
                    <YAxis tick={{ fontSize: 11, fill: axisTickColor }} width={40} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="grams" name="Est. Grams" fill="#f97316" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Meals in Range
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('meals')}
                  className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  + Log meal
                </button>
              </div>
              {meals.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-neutral-800 dark:text-zinc-400">
                  No meals logged in this period.
                </p>
              ) : (
                <ul className="space-y-2">
                  {meals.map((meal) => (
                    <li
                      key={meal.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-900 dark:text-zinc-100">
                          {meal.food_name}
                        </div>
                        <div className="text-slate-500 dark:text-zinc-400">
                          {meal.grams} g · Est. {meal.kcal} kcal ·{' '}
                          {new Date(meal.eaten_at).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteMeal(meal.id)}
                        aria-label={`Delete ${meal.food_name}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-zinc-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Activities in Range
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('activities')}
                  className="text-xs font-medium text-orange-600 hover:underline dark:text-orange-400"
                >
                  + Log activity
                </button>
              </div>
              {activities.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-neutral-800 dark:text-zinc-400">
                  No activities logged in this period.
                </p>
              ) : (
                <ul className="space-y-2">
                  {activities.map((act) => (
                    <li
                      key={act.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-950/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium capitalize text-slate-900 dark:text-zinc-100">
                          {act.type.replaceAll('_', ' ')}
                        </div>
                        <div className="text-slate-500 dark:text-zinc-400">
                          {act.minutes} min · MET {act.met} · Est. {act.kcal} kcal ·{' '}
                          {new Date(act.done_at).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteActivity(act.id)}
                        aria-label={`Delete ${act.type}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-zinc-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  )
}
