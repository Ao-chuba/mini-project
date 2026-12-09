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
  const [itemCount, setItemCount] = useState('1')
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

  const handleSelectFood = (food, count = 1) => {
    const safeCount = Number.isInteger(count) && count > 0 ? count : 1
    setSelectedFood(food)
    setItemCount(String(safeCount))
    setGrams(String(food.default_serving_g * safeCount))
    setError('')
    setStatus('')
  }

  const handleItemCountChange = (value) => {
    setItemCount(value)
    const count = Number(value)
    if (selectedFood && Number.isInteger(count) && count > 0) {
      setGrams(String(selectedFood.default_serving_g * count))
    }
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
      const topPrediction = result.predictions[0]
      if (result.is_confident && topPrediction?.food) {
        handleSelectFood(topPrediction.food, result.item_count)
      }
    } catch (err) {
      setRecognitionError(err.message || 'Failed to recognize food photo.')
    } finally {
      setRecognizing(false)
    }
  }

  const handlePickPrediction = (prediction) => {
    if (prediction.food) {
      const count =
        prediction.label === recognitionResult?.predictions[0]?.label
          ? recognitionResult.item_count
          : 1
      handleSelectFood(prediction.food, count)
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
    <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
      <div className="min-w-0 space-y-4 sm:space-y-5 xl:col-span-7">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
              <Camera className="h-4 w-4 text-orange-500 dark:text-orange-400" />
              Recognize Food from Photo
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Upload one food photo for top predictions (Food-101 with a zero-shot CLIP fallback;
              does not save automatically). The NuNet paper uses RGB plus depth; this scanner
              receives RGB only, so weight and calorie values use catalog serving estimates. Use
              manual search below for Indian dishes or corrections.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoChange}
              aria-label="Upload food photo"
              className="block w-full text-sm text-slate-600 file:mr-3 file:min-h-[38px] file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-emerald-700 hover:file:bg-emerald-100 dark:text-zinc-300 dark:file:bg-emerald-500/15 dark:file:text-emerald-400 dark:hover:file:bg-emerald-500/25"
            />
            <button
              type="button"
              onClick={handleRecognizePhoto}
              disabled={!photoFile || recognizing}
              className="min-h-[42px] shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-orange-500 dark:text-neutral-950 dark:hover:bg-orange-400"
            >
              {recognizing ? 'Analyzing...' : 'Analyze photo'}
            </button>
          </div>

          {photoPreview && (
            <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-neutral-800 dark:bg-neutral-950">
              <img
                src={photoPreview}
                alt="Food upload preview"
                className="h-20 w-20 rounded-lg border border-slate-200 object-cover dark:border-neutral-800"
              />
              <div className="min-w-0 text-xs text-slate-600 dark:text-zinc-400">
                <div className="truncate font-medium text-slate-800 dark:text-zinc-100">
                  {photoFile?.name}
                </div>
                <div>{photoFile ? `${(photoFile.size / 1024).toFixed(1)} KB` : ''}</div>
                <div className="mt-1 text-slate-500 dark:text-zinc-500">
                  Count separate visible items; overlapping food may be counted as one.
                </div>
              </div>
            </div>
          )}

          {recognitionError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
              {recognitionError}
            </div>
          )}

          {recognitionResult && (
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-950">
              <div
                className={`flex items-start gap-2 text-xs font-medium ${
                  recognitionResult.is_confident
                    ? 'text-emerald-800 dark:text-emerald-400'
                    : 'text-amber-800 dark:text-orange-300'
                }`}
              >
                {recognitionResult.is_confident ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-orange-400" />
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
                  const scoreLabel =
                    recognitionResult.model_id === 'openai/clip-vit-base-patch32'
                      ? 'Catalog match'
                      : 'Confidence'
                  return (
                    <button
                      key={pred.label}
                      type="button"
                      onClick={() => handlePickPrediction(pred)}
                      className={`rounded-lg border p-2.5 text-left transition ${
                        isChosen
                          ? 'border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/40'
                          : 'border-slate-200 bg-white hover:border-emerald-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-orange-500/50'
                      }`}
                    >
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-white">
                        {pred.display_label}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                        {scoreLabel}: {pct}%
                      </div>
                      <div className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        {pred.food ? 'Tap to select' : 'Search manually'}
                      </div>
                    </button>
                  )
                })}
              </div>
              {recognitionResult.item_count && (
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  {recognitionResult.count_source === 'vision'
                    ? `Visual estimate: ${recognitionResult.item_count} item${recognitionResult.item_count === 1 ? '' : 's'} detected.`
                    : 'No reliable item count was detected; using one serving.'}{' '}
                  Estimated portion: {recognitionResult.estimated_grams} g ·{' '}
                  {recognitionResult.estimated_kcal} kcal. Overlapping items may be miscounted;
                  adjust count or grams below.
                </p>
              )}
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Search &amp; Confirm Food
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Search USDA FoodData Central &amp; IFCT-sourced Indian dishes, then confirm portion in grams.
            </p>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400 sm:top-2.5 dark:text-zinc-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search foods (e.g. roti, dal, paneer, pizza, chicken curry)..."
              aria-label="Search foods"
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 sm:py-2 sm:text-sm dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-emerald-500 dark:focus:ring-emerald-500/20"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          {status && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300">
              {status}
            </div>
          )}

          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
            {searching ? (
              <div className="p-4 text-center text-sm text-slate-500 dark:text-zinc-400">
                Searching foods...
              </div>
            ) : foods.length === 0 ? (
              <div className="p-4 text-center text-sm text-slate-500 dark:text-zinc-400">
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
                    className={`flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-neutral-900 ${
                      isSelected ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                        {food.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                        Source: {food.source} · Default: {food.default_serving_g} g
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-xs text-slate-600 dark:text-zinc-400">
                      <div className="font-semibold text-slate-900 dark:text-emerald-400">
                        {food.kcal} kcal
                      </div>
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
              className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-500/40 dark:bg-emerald-950/20"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {selectedFood.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    Source: {selectedFood.source}
                  </p>
                </div>
                <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-orange-500/30 dark:bg-neutral-950 dark:text-orange-300">
                  Estimated values
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[0.75fr_1fr_auto] sm:items-end">
                <div>
                  <label
                    htmlFor="meal-count"
                    className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                  >
                    Items / servings
                  </label>
                  <input
                    id="meal-count"
                    type="number"
                    min="1"
                    max="50"
                    step="1"
                    required
                    value={itemCount}
                    onChange={(e) => handleItemCountChange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:py-2 sm:text-sm dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="meal-grams"
                    className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                  >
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
                    aria-describedby="meal-portion-help"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:py-2 sm:text-sm dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-neutral-950 dark:hover:bg-emerald-400"
                >
                  {submitting ? 'Logging...' : 'Log meal'}
                </button>
              </div>
              <p id="meal-portion-help" className="text-xs text-slate-500 dark:text-zinc-400">
                Weight uses the catalog serving size per item; adjust it to match your portion.
              </p>

              {estimate && (
                <div className="grid grid-cols-2 gap-2 pt-1 text-xs sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-neutral-800 dark:bg-neutral-950">
                    <span className="text-slate-500 dark:text-zinc-400">Est. Energy</span>
                    <div className="font-semibold text-slate-900 dark:text-emerald-400">
                      {estimate.kcal} kcal
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-neutral-800 dark:bg-neutral-950">
                    <span className="text-slate-500 dark:text-zinc-400">Protein</span>
                    <div className="font-semibold text-slate-900 dark:text-zinc-100">
                      {estimate.protein_g} g
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-neutral-800 dark:bg-neutral-950">
                    <span className="text-slate-500 dark:text-zinc-400">Carbs</span>
                    <div className="font-semibold text-slate-900 dark:text-orange-400">
                      {estimate.carbs_g} g
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-neutral-800 dark:bg-neutral-950">
                    <span className="text-slate-500 dark:text-zinc-400">Fat</span>
                    <div className="font-semibold text-slate-900 dark:text-zinc-100">
                      {estimate.fat_g} g
                    </div>
                  </div>
                </div>
              )}
            </form>
          )}
        </section>
      </div>

      <section className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 xl:col-span-5 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
            <Utensils className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Meal Log
          </h2>
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            {meals.length} entries (estimates)
          </span>
        </div>

        {loadingMeals ? (
          <div className="py-8 text-center text-sm text-slate-500 dark:text-zinc-400">
            Loading meals...
          </div>
        ) : meals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-neutral-800 dark:text-zinc-400">
            No meals logged yet. Upload a photo or search for a food to log your first meal.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {meals.map((meal) => (
              <li
                key={meal.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-neutral-800 dark:bg-neutral-950/60"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">
                    {meal.food_name}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                    {meal.grams} g · Est. {meal.kcal} kcal (P {meal.protein_g}g · C {meal.carbs_g}g · F{' '}
                    {meal.fat_g}g)
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">
                    {new Date(meal.eaten_at).toLocaleString()} · {meal.food_source}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteMeal(meal.id)}
                  aria-label={`Delete ${meal.food_name}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-zinc-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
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
