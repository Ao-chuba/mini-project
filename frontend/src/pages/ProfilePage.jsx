import { useEffect, useState } from 'react'
import { profileApi } from '../api/client'

export default function ProfilePage({ profile, onProfileUpdated, onAccountDeleted }) {
  const [form, setForm] = useState({
    age: '',
    sex: 'male',
    height_cm: '',
    weight_kg: '',
    calorie_goal: '2000',
  })
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (profile) {
      setForm({
        age: profile.age ?? '',
        sex: profile.sex || 'male',
        height_cm: profile.height_cm ?? '',
        weight_kg: profile.weight_kg ?? '',
        calorie_goal: profile.calorie_goal ?? '2000',
      })
    }
  }, [profile])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setStatus('')
    setSaving(true)
    try {
      const updated = await profileApi.update({
        age: Number(form.age),
        sex: form.sex,
        height_cm: Number(form.height_cm),
        weight_kg: Number(form.weight_kg),
        calorie_goal: Number(form.calorie_goal),
      })
      onProfileUpdated(updated)
      setStatus('Profile saved.')
    } catch (err) {
      setError(err.message || 'Could not save profile.')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (!window.confirm('Delete your account and all saved logs? This cannot be undone.')) {
      return
    }
    try {
      await profileApi.deleteAccount()
      onAccountDeleted()
    } catch (err) {
      setError(err.message || 'Failed to delete account.')
    }
  }

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <h2 className="text-lg font-semibold text-slate-900">Your Profile</h2>
      <p className="mt-1 text-sm text-slate-600">
        Used to estimate resting metabolic rate (Mifflin-St Jeor) and activity calorie burn.
      </p>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {status && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {status}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="age" className="block text-sm font-medium text-slate-700">
            Age (years)
          </label>
          <input
            id="age"
            type="number"
            min={10}
            max={120}
            required
            value={form.age}
            onChange={(e) => setForm((f) => ({ ...f, age: e.target.value }))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label htmlFor="sex" className="block text-sm font-medium text-slate-700">
            Sex (for BMR formula)
          </label>
          <select
            id="sex"
            value={form.sex}
            onChange={(e) => setForm((f) => ({ ...f, sex: e.target.value }))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </div>

        <div>
          <label htmlFor="height_cm" className="block text-sm font-medium text-slate-700">
            Height (cm)
          </label>
          <input
            id="height_cm"
            type="number"
            step="0.1"
            min={51}
            max={260}
            required
            value={form.height_cm}
            onChange={(e) => setForm((f) => ({ ...f, height_cm: e.target.value }))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label htmlFor="weight_kg" className="block text-sm font-medium text-slate-700">
            Weight (kg)
          </label>
          <input
            id="weight_kg"
            type="number"
            step="0.1"
            min={21}
            max={400}
            required
            value={form.weight_kg}
            onChange={(e) => setForm((f) => ({ ...f, weight_kg: e.target.value }))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="calorie_goal" className="block text-sm font-medium text-slate-700">
            Daily intake goal (estimated kcal)
          </label>
          <input
            id="calorie_goal"
            type="number"
            min={500}
            max={10000}
            required
            value={form.calorie_goal}
            onChange={(e) => setForm((f) => ({ ...f, calorie_goal: e.target.value }))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 sm:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save profile'}
          </button>

          <button
            type="button"
            onClick={handleDeleteAccount}
            className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            Delete account
          </button>
        </div>
      </form>
    </div>
  )
}
