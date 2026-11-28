import { redirect } from 'next/navigation'
import SetupForm from './SetupForm'

const backendInternalUrl = process.env.BACKEND_INTERNAL_URL ?? 'http://localhost:3000'

// Setup-Status serverseitig prüfen: ist der Owner schon angelegt, gibt es hier keine Seite mehr (Weiterleitung
// auf /login schon vor dem HTML, nicht erst im Browser). Fehler beim Abruf: Formular zeigen, das Backend lehnt ohnehin ab.
export const dynamic = 'force-dynamic'

export default async function SetupPage() {
  let complete = false
  try {
    const res = await fetch(`${backendInternalUrl}/api/v1/setup/status`, { cache: 'no-store' })
    if (res.ok) complete = Boolean((await res.json()).setupComplete)
  } catch {
    /* Backend nicht erreichbar: Formular zeigen */
  }
  if (complete) redirect('/login')
  return <SetupForm />
}
