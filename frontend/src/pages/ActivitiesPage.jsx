import { useEffect, useMemo, useState } from 'react'
import { Activity as ActivityIcon, AlertCircle, Trash2 } from 'lucide-react'
import { activitiesApi } from '../api/client'

export default function ActivitiesPage({ profile, onGoToProfile }) {
  const [types, setTypes] = useState([])
  const [selectedType, setSelectedType] = useState('walking')
  const [met, setMet] = useState('3.5')
  const [minutes, setMinutes] = useState('30')
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    let cancelled = false
    Promise.all([activitiesApi.types(), activitiesApi.list({ limit: 50 })])
      .then(([typeList, activityList]) => {
        if (!cancelled) {
          setTypes(typeList)
          if (typeList.length > 0) {
            setSelectedType(typeList[0].type)
            setMet(String(typeList[0].met))
          }
          setActivities(activityList)
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Failed to load activities.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const selectedMeta = useMemo(
    () => types.find((item) => item.type === selectedType) || null,
    [types, selectedType],
  )

  const handleTypeChange = (nextType) => {
    setSelectedType(nextType)
    const found = types.find((item) => item.type === nextType)
    if (found) {
      setMet(String(found.met))
    }
  }

  const estimatedKcal = useMemo(() => {
    const kg = Number(profile?.weight_kg)
    const m = Number(minutes)
    const metVal = Number(met)
    if (!Number.isFinite(kg) || kg <= 0 || !Number.isFinite(m) || m <= 0 || !Number.isFinite(metVal) || metVal < 1) {
      return null
    }
    return Math.round(((metVal - 1) * 3.5 * kg) / 200 * m * 10) / 10
  }, [profile?.weight_kg, minutes, met])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setStatus('')
    const mins = Number(minutes)
    const metVal = Number(met)
    if (!Number.isFinite(mins) || mins <= 0) {
      setError('Duration must be greater than 0 minutes.')
      return
    }
    setSubmitting(true)
    try {
      const created = await activitiesApi.create({
        type: selectedType,
        minutes: mins,
        met: Number.isFinite(metVal) ? metVal : undefined,
      })
      setActivities((prev) => [created, ...prev])
      setStatus(
        `Logged ${created.type.replaceAll('_', ' ')} (${created.minutes} min, est. ${created.kcal} kcal).`,
      )
    } catch (err) {
      setError(err.message || 'Failed to log activity.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id) => {
    setError('')
    try {
      await activitiesApi.remove(id)
      setActivities((prev) => prev.filter((item) => item.id !== id))
    } catch (err) {
      setError(err.message || 'Failed to delete activity.')
    }
  }

  const missingProfileWeight = !profile?.weight_kg

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Log Physical Activity</h2>
          <p className="mt-1 text-sm text-slate-600">
            Estimated net energy burned using Compendium MET values: (MET − 1) × 3.5 × weight(kg) / 200 × min.
          </p>
        </div>

        {missingProfileWeight && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>Please save your weight and profile details first to calculate activity calories.</span>
            </div>
            <button
              type="button"
              onClick={onGoToProfile}
              className="shrink-0 rounded-md bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700"
            >
              Go to Profile
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}
        {status && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {status}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="activity-type" className="block text-sm font-medium text-slate-700">
              Activity
            </label>
            <select
              id="activity-type"
              value={selectedType}
              onChange={(e) => handleTypeChange(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {types.map((item) => (
                <option key={item.type} value={item.type}>
                  {item.label} (MET {item.met})
                </option>
              ))}
            </select>
            {selectedMeta && (
              <p className="mt-1 text-xs text-slate-500">
                {selectedMeta.description} · Source: {selectedMeta.source}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="activity-minutes" className="block text-sm font-medium text-slate-700">
                Duration (minutes)
              </label>
              <input
                id="activity-minutes"
                type="number"
                min="1"
                max="1440"
                step="1"
                required
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="activity-met" className="block text-sm font-medium text-slate-700">
                MET (editable estimate)
              </label>
              <input
                id="activity-met"
                type="number"
                min="1"
                max="25"
                step="0.1"
                required
                value={met}
                onChange={(e) => setMet(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {estimatedKcal !== null && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5 text-sm text-emerald-900">
              Estimated extra energy burned: <strong>{estimatedKcal} kcal</strong>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || missingProfileWeight}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 sm:w-auto"
          >
            {submitting ? 'Logging...' : 'Log activity'}
          </button>
        </form>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <ActivityIcon className="h-4 w-4 text-emerald-600" />
            Activity Log
          </h2>
          <span className="text-xs text-slate-500">{activities.length} entries (estimates)</span>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading activities...</div>
        ) : activities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No activities logged yet.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {activities.map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium capitalize text-slate-900">
                    {item.type.replaceAll('_', ' ')}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">
                    {item.minutes} min · MET {item.met} · Est. {item.kcal} kcal burned
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {new Date(item.done_at).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  aria-label={`Delete ${item.type}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
