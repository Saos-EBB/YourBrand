'use client'

import { useState } from 'react'
import { ShieldAlert, X } from 'lucide-react'
import { useTranslation } from '@/lib/i18n'

// Schutzhinweis ueber dem Chat (safeguard Teil E). Erscheint nur im Browser der
// geschuetzten Person; "Melden" oeffnet den normalen Meldedialog mit der Nachricht.
export function SafeguardNudge({ category, onReport, onDismiss }: {
  category: string
  onReport: () => void
  onDismiss: () => void
}) {
  const { t } = useTranslation()
  const n = t.safeguardNudge
  const [helpOpen, setHelpOpen] = useState(false)
  const text = category === 'grooming' ? n.grooming : category === 'plattformwechsel' ? n.platformSwitch : n.other

  return (
    <div role="alert" className="mx-4 my-2 rounded-2xl border border-amber-400 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950 dark:text-amber-50">
      <div className="flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
        <div className="flex-1 space-y-2">
          <p className="font-semibold">{n.title}</p>
          <p className="text-sm">{text}</p>
          {helpOpen && <p className="text-sm">{n.helpText}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button onClick={onReport} className="min-h-[44px] px-4 rounded-full bg-amber-900 text-amber-50 text-sm font-semibold dark:bg-amber-100 dark:text-amber-950">
              {n.report}
            </button>
            <button onClick={() => setHelpOpen((v) => !v)} aria-expanded={helpOpen} className="min-h-[44px] px-4 rounded-full border border-current text-sm font-semibold">
              {n.help}
            </button>
          </div>
        </div>
        <button onClick={onDismiss} aria-label={n.dismiss} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
