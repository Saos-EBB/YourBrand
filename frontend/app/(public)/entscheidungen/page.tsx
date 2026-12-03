'use client'

import dynamic from 'next/dynamic'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { useModuleEnabled } from '@/components/TenantProvider'
import { useTranslation } from '@/lib/i18n'

// Begruendung und Widerspruch (DSA Art. 17/20). Oeffentliche Route, weil Gesperrte keine
// App-Seiten oeffnen koennen: Zugang mit Login-Token oder dem Widerspruchs-Schluessel.
// Ohne SSR: Token liegen nur im Browser.
const DecisionsPanel = dynamic(() => import('@/components/safeguard/DecisionsPanel').then((m) => m.DecisionsPanel), { ssr: false })

function Content() {
  const router = useRouter()
  const { t } = useTranslation()
  const enabled = useModuleEnabled('safeguard')
  const highlight = useSearchParams().get('fall') ?? undefined
  return (
    <main className="min-h-screen bg-background pb-8">
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
        <button onClick={() => router.back()} className="min-h-[44px] text-sm text-on-surface-variant transition-colors hover:text-on-surface">
          ← {t.safeguardDecisions.back}
        </button>
        {enabled ? <DecisionsPanel highlightId={highlight} /> : <p className="text-sm text-on-surface">{t.safeguardDecisions.unavailable}</p>}
      </div>
    </main>
  )
}

export default function DecisionsPage() {
  return (
    <Suspense>
      <Content />
    </Suspense>
  )
}
