import type { TranslationKeys } from '@/lib/i18n'

// Werte "i18n:abschnitt.schluessel" uebersetzt die App selbst (z. B. Gruende der Schutz-Moderation),
// damit die Benachrichtigung in jeder Sprache stimmt. Verbindlich ist die deutsche Fassung.
function resolveRef(value: unknown, t: TranslationKeys): string {
  const s = String(value)
  if (!s.startsWith('i18n:')) return s
  const [section, key] = s.slice(5).split('.')
  const sectionObj = t[section as keyof TranslationKeys] as Record<string, string> | undefined
  const hit = sectionObj && typeof sectionObj === 'object' ? sectionObj[key] : undefined
  if (!hit) return s
  // Gruende mit Praefix "Verstoss gegen die Community-Regeln: ..."
  if (section === 'safeguardReasons' && !key.startsWith('what_') && sectionObj?.prefix) return `${sectionObj.prefix}: ${hit}`
  return hit
}

function interpolate(template: string, vars: Record<string, unknown>, t: TranslationKeys): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => (vars[key] === undefined ? `{${key}}` : resolveRef(vars[key], t)))
}

export interface NotificationForResolver {
  content: string
  content_vars?: Record<string, unknown> | null
}

export function resolveNotificationContent(
  notification: NotificationForResolver,
  t: TranslationKeys,
): string {
  if (notification.content_vars != null) {
    const dotIdx = notification.content.indexOf('.')
    if (dotIdx !== -1) {
      const section = notification.content.slice(0, dotIdx) as keyof TranslationKeys
      const key = notification.content.slice(dotIdx + 1)
      const sectionObj = t[section]
      if (sectionObj && typeof sectionObj === 'object') {
        const template = (sectionObj as Record<string, string>)[key]
        if (template) {
          return interpolate(template, notification.content_vars, t)
        }
      }
    }
  }
  return notification.content
}
