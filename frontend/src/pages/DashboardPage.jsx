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

export default function DashboardPage({ onNavigate }) {
  const [range, setRange] = useState('day')
  const [dashboard, setDashboard] = useState(null)
  const [meals, setMeals] = useState([])
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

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
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Energy Balance Dashboard</h2>
          <p className="text-xs text-slate-500">
            {dashboard
              ? `${dashboard.start_date} to ${dashboard.end_date} · ${dashboard.notice}`
              : 'Daily and weekly dietary intake and expenditure estimates.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setRange('day')}
              className={`rounded-md px-3 py-1.5 transition ${
                range === 'day' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Day
            </button>
            <button
              type="button"
              onClick={() => setRange('week')}
              className={`rounded-md px-3 py-1.5 transition ${
                range === 'week' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Week
            </button>
          </div>
          <button
            type="button"
            onClick={() => loadData(range)}
            aria-label="Refresh dashboard"
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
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
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading dashboard...
        </div>
      ) : dashboard && totals ? (
        <>
          {!dashboard.profile_complete && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Complete your profile (age, sex, height, weight) to calculate estimated BMR,
                  expenditure, and energy balance.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
              >
                Complete profile
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Est. Intake</span>
                <Utensils className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {totals.intake_kcal.toLocaleString()} kcal
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {dashboard.calorie_goal && range === 'day'
                  ? `Goal: ${dashboard.calorie_goal} kcal`
                  : `${totals.meal_count} meal(s) logged`}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Est. Expenditure</span>
                <Flame className="h-4 w-4 text-orange-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {totals.total_expenditure_kcal !== null
                  ? `${totals.total_expenditure_kcal.toLocaleString()} kcal`
                  : 'Profile needed'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {totals.resting_expenditure_kcal !== null
                  ? `Rest ${totals.resting_expenditure_kcal} + Activity ${totals.activity_kcal}`
                  : `Activity burn: ${totals.activity_kcal} kcal`}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Est. Energy Balance</span>
                <Scale className="h-4 w-4 text-sky-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {totals.energy_balance_kcal !== null
                  ? `${totals.energy_balance_kcal > 0 ? '+' : ''}${totals.energy_balance_kcal.toLocaleString()} kcal`
                  : '—'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Intake − expenditure (estimate)
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Est. Macros</span>
                <Activity className="h-4 w-4 text-violet-600" />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1 text-center text-xs">
                <div className="rounded-lg bg-slate-50 p-1.5">
                  <div className="text-slate-500">Protein</div>
                  <div className="font-bold text-slate-900">{totals.protein_g}g</div>
                </div>
                <div className="rounded-lg bg-slate-50 p-1.5">
                  <div className="text-slate-500">Carbs</div>
                  <div className="font-bold text-slate-900">{totals.carbs_g}g</div>
                </div>
                <div className="rounded-lg bg-slate-50 p-1.5">
                  <div className="text-slate-500">Fat</div>
                  <div className="font-bold text-slate-900">{totals.fat_g}g</div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-8">
              <h3 className="text-sm font-semibold text-slate-900">
                Estimated Intake vs Expenditure ({range === 'day' ? 'Today' : 'Last 7 Days'})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Values are approximations based on food tables, BMR × 1.2, and MET estimates.
              </p>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={dashboard.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="intake_kcal" name="Est. Intake (kcal)" fill="#10b981" radius={[4, 4, 0, 0]} />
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

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4">
              <h3 className="text-sm font-semibold text-slate-900">Estimated Macronutrients</h3>
              <p className="mt-0.5 text-xs text-slate-500">Total grams across selected period.</p>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={macroChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="grams" name="Est. Grams" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Meals in Range</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('meals')}
                  className="text-xs font-medium text-emerald-700 hover:underline"
                >
                  + Log meal
                </button>
              </div>
              {meals.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                  No meals logged in this period.
                </p>
              ) : (
                <ul className="space-y-2">
                  {meals.map((meal) => (
                    <li
                      key={meal.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-900">{meal.food_name}</div>
                        <div className="text-slate-500">
                          {meal.grams} g · Est. {meal.kcal} kcal ·{' '}
                          {new Date(meal.eaten_at).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteMeal(meal.id)}
                        aria-label={`Delete ${meal.food_name}`}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Activities in Range</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('activities')}
                  className="text-xs font-medium text-emerald-700 hover:underline"
                >
                  + Log activity
                </button>
              </div>
              {activities.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                  No activities logged in this period.
                </p>
              ) : (
                <ul className="space-y-2">
                  {activities.map((act) => (
                    <li
                      key={act.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium capitalize text-slate-900">
                          {act.type.replaceAll('_', ' ')}
                        </div>
                        <div className="text-slate-500">
                          {act.minutes} min · MET {act.met} · Est. {act.kcal} kcal ·{' '}
                          {new Date(act.done_at).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteActivity(act.id)}
                        aria-label={`Delete ${act.type}`}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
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
