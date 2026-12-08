import { Info } from 'lucide-react'

export default function DisclaimerBanner() {
  return (
    <div
      role="note"
      className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-orange-500/30 dark:bg-orange-950/30 dark:text-orange-200"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-orange-400" />
      <p>
        <strong>Estimates only — not medical advice.</strong> Nutrition values, portion estimates,
        and MET-based activity energy calculations are approximations for educational and personal
        tracking use only.
      </p>
    </div>
  )
}
