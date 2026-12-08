import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Camera, CheckCircle2, Search, Trash2, Utensils } from 'lucide-react'
import { foodsApi, mealsApi } from '../api/client'

function computeEstimate(food, grams) {
  const g = Number(grams)
  if (!food || !Number.isFinite(g) || g <= 0) return null
  const factor = g / 100
  return {
    kcal: Math.round(food.kcal * factor * 10) / 10,
    protein_g: Math.round(food.protein_g * factor * 10) / 10,
    carbs_g: Math.round(food.carbs_g * factor * 10) / 10,
    fat_g: Math.round(food.fat_g * factor * 10) / 10,
  }
}

export default function MealsPage() {
  const [query, setQuery] = useState('')
  const [foods, setFoods] = useState([])
  const [searching, setSearching] = useState(false)
  const [selectedFood, setSelectedFood] = useState(null)
  const [grams, setGrams] = useState('')
  const [meals, setMeals] = useState([])
  const [loadingMeals, setLoadingMeals] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  // Photo recognition state
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const [recognizing, setRecognizing] = useState(false)
  const [recognitionResult, setRecognitionResult] = useState(null)
  const [recognitionError, setRecognitionError] = useState('')

  const loadMeals = async () => {
    setLoadingMeals(true)
    try {
      const data = await mealsApi.list({ limit: 50 })
      setMeals(data)
    } catch (err) {
      setError(err.message || 'Failed to load logged meals.')
    } finally {
      setLoadingMeals(false)
    }
  }

  useEffect(() => {
    loadMeals()
  }, [])

  useEffect(() => {
    return () => {
      if (photoPreview) {
        URL.revokeObjectURL(photoPreview)
      }
    }
  }, [photoPreview])

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const data = await foodsApi.search(query, 25)
        if (!cancelled) {
          setFoods(data)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Food search failed.')
        }
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query])

  const handleSelectFood = (food) => {
    setSelectedFood(food)
    setGrams(String(food.default_serving_g))
    setError('')
    setStatus('')
  }

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0]
    setRecognitionError('')
    setRecognitionResult(null)
    if (!file) {
      setPhotoFile(null)
      setPhotoPreview('')
      return
    }
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) {
      setRecognitionError('Unsupported image type. Please select a JPEG, PNG, or WebP photo.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setRecognitionError('Image exceeds 5 MB limit.')
      return
    }
    setPhotoFile(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  const handleRecognizePhoto = async () => {
    if (!photoFile) return
    setRecognizing(true)
    setRecognitionError('')
    setRecognitionResult(null)
    try {
      const result = await mealsApi.recognize(photoFile)
      setRecognitionResult(result)
      const firstMatched = result.predictions.find((p) => p.food)
      if (result.is_confident && firstMatched?.food) {
        handleSelectFood(firstMatched.food)
      }
    } catch (err) {
      setRecognitionError(err.message || 'Failed to recognize food photo.')
    } finally {
      setRecognizing(false)
    }
  }

  const handlePickPrediction = (prediction) => {
    if (prediction.food) {
      handleSelectFood(prediction.food)
    } else {
      setQuery(prediction.display_label)
    }
  }

  const estimate = useMemo(() => computeEstimate(selectedFood, grams), [selectedFood, grams])

  const handleLogMeal = async (e) => {
    e.preventDefault()
    if (!selectedFood) return
    const g = Number(grams)
    if (!Number.isFinite(g) || g <= 0) {
      setError('Portion size must be greater than 0 grams.')
      return
    }
    setSubmitting(true)
    setError('')
    setStatus('')
    try {
      const created = await mealsApi.create({
        food_id: selectedFood.id,
        grams: g,
      })
      setMeals((prev) => [created, ...prev])
      setStatus(`Logged ${created.food_name} (${created.grams} g, est. ${created.kcal} kcal).`)
    } catch (err) {
      setError(err.message || 'Failed to log meal.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteMeal = async (mealId) => {
    setError('')
    try {
      await mealsApi.remove(mealId)
      setMeals((prev) => prev.filter((m) => m.id !== mealId))
    } catch (err) {
      setError(err.message || 'Failed to delete meal.')
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="space-y-5 lg:col-span-7">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <Camera className="h-4 w-4 text-emerald-600" />
              Recognize Food from Photo
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Upload one food photo for top-3 predictions (Food-101 model; does not save automatically).
              Use manual search below for Indian dishes or corrections.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoChange}
              aria-label="Upload food photo"
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-emerald-700 hover:file:bg-emerald-100"
            />
            <button
              type="button"
              onClick={handleRecognizePhoto}
              disabled={!photoFile || recognizing}
              className="shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {recognizing ? 'Analyzing...' : 'Analyze photo'}
            </button>
          </div>

          {photoPreview && (
            <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <img
                src={photoPreview}
                alt="Food upload preview"
                className="h-20 w-20 rounded-lg object-cover border border-slate-200"
              />
              <div className="text-xs text-slate-600">
                <div className="font-medium text-slate-800">{photoFile?.name}</div>
                <div>{photoFile ? `${(photoFile.size / 1024).toFixed(1)} KB` : ''}</div>
                <div className="mt-1 text-slate-500">One food per image in core version.</div>
              </div>
            </div>
          )}

          {recognitionError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {recognitionError}
            </div>
          )}

          {recognitionResult && (
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div
                className={`flex items-start gap-2 text-xs font-medium ${
                  recognitionResult.is_confident ? 'text-emerald-800' : 'text-amber-800'
                }`}
              >
                {recognitionResult.is_confident ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <span>
                  {recognitionResult.status === 'not sure' && <strong>Not sure: </strong>}
                  {recognitionResult.message}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {recognitionResult.predictions.map((pred) => {
                  const pct = (pred.confidence * 100).toFixed(1)
                  const isChosen = selectedFood && pred.food?.id === selectedFood.id
                  return (
                    <button
                      key={pred.label}
                      type="button"
                      onClick={() => handlePickPrediction(pred)}
                      className={`rounded-lg border p-2.5 text-left transition ${
                        isChosen
                          ? 'border-emerald-500 bg-emerald-50'
                          : 'border-slate-200 bg-white hover:border-emerald-300'
                      }`}
                    >
                      <div className="truncate text-sm font-medium text-slate-900">
                        {pred.display_label}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">Confidence: {pct}%</div>
                      <div className="mt-1.5 text-[11px] font-medium text-emerald-700">
                        {pred.food ? 'Click to select' : 'Search manually'}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Search &amp; Confirm Food</h2>
            <p className="mt-1 text-sm text-slate-600">
              Search USDA FoodData Central &amp; IFCT-sourced Indian dishes, then confirm portion in grams.
            </p>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search foods (e.g. roti, dal, paneer, pizza, chicken curry)..."
              aria-label="Search foods"
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>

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

          <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
            {searching ? (
              <div className="p-4 text-center text-sm text-slate-500">Searching foods...</div>
            ) : foods.length === 0 ? (
              <div className="p-4 text-center text-sm text-slate-500">
                No matching foods found. Try another keyword.
              </div>
            ) : (
              foods.map((food) => {
                const isSelected = selectedFood?.id === food.id
                return (
                  <button
                    key={food.id}
                    type="button"
                    onClick={() => handleSelectFood(food)}
                    className={`flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-slate-50 ${
                      isSelected ? 'bg-emerald-50/70' : ''
                    }`}
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900">{food.name}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        Source: {food.source} · Default serving: {food.default_serving_g} g
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-xs text-slate-600">
                      <div className="font-semibold text-slate-900">{food.kcal} kcal</div>
                      <div>/ 100 g (est.)</div>
                    </div>
                  </button>
                )
              })
            )}
          </div>

          {selectedFood && (
            <form
              onSubmit={handleLogMeal}
              className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{selectedFood.name}</h3>
                  <p className="text-xs text-slate-600">Source: {selectedFood.source}</p>
                </div>
                <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  Estimated values
                </span>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="meal-grams" className="block text-xs font-medium text-slate-700">
                    Portion (grams)
                  </label>
                  <input
                    id="meal-grams"
                    type="number"
                    min="1"
                    max="5000"
                    step="0.5"
                    required
                    value={grams}
                    onChange={(e) => setGrams(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {submitting ? 'Logging...' : 'Log meal'}
                </button>
              </div>

              {estimate && (
                <div className="grid grid-cols-2 gap-2 pt-1 text-xs sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                    <span className="text-slate-500">Est. Energy</span>
                    <div className="font-semibold text-slate-900">{estimate.kcal} kcal</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                    <span className="text-slate-500">Protein</span>
                    <div className="font-semibold text-slate-900">{estimate.protein_g} g</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                    <span className="text-slate-500">Carbs</span>
                    <div className="font-semibold text-slate-900">{estimate.carbs_g} g</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                    <span className="text-slate-500">Fat</span>
                    <div className="font-semibold text-slate-900">{estimate.fat_g} g</div>
                  </div>
                </div>
              )}
            </form>
          )}
        </section>
      </div>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Utensils className="h-4 w-4 text-emerald-600" />
            Meal Log
          </h2>
          <span className="text-xs text-slate-500">{meals.length} entries (estimates)</span>
        </div>

        {loadingMeals ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading meals...</div>
        ) : meals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No meals logged yet. Upload a photo or search for a food to log your first meal.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {meals.map((meal) => (
              <li
                key={meal.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-900">
                    {meal.food_name}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">
                    {meal.grams} g · Est. {meal.kcal} kcal (P {meal.protein_g}g · C {meal.carbs_g}g · F{' '}
                    {meal.fat_g}g)
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {new Date(meal.eaten_at).toLocaleString()} · {meal.food_source}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteMeal(meal.id)}
                  aria-label={`Delete ${meal.food_name}`}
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
