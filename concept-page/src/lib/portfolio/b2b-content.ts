import type { ComponentType, ElementType } from 'react'
import type { UiLang } from '@/lib/store/languageStore'
import {
  Lock, Accessibility, ShieldCheck, MessageCircle, CreditCard,
  SlidersHorizontal, UserCheck, MapPin, Bell, Funnel,
  Swords, Coins, Trophy, Ghost, ChartBar, Ban, Shuffle, Banknote,
  Layers, Zap, Star, Heart, Palette,
  ShoppingBag, StickyNote, HeartHandshake, LayoutDashboard, ShieldAlert, Gauge, Gamepad2, Eye, Terminal, Server, Boxes,
} from 'lucide-react'

export type TierKey = 'core' | 'connect' | 'premium'

export interface FeatureSlide {
  label: string
  longDesc: string
  screenSrc?: string
}

export interface FeatureDef {
  id: string
  icon: ElementType
  videoSrc?: string
  demoHref?: string
  de: { title: string; desc: string; videoLabel: string; slides?: FeatureSlide[] }
  en: { title: string; desc: string; videoLabel: string; slides?: FeatureSlide[] }
  ru: { title: string; desc: string; videoLabel: string; slides?: FeatureSlide[] }
  ja: { title: string; desc: string; videoLabel: string; slides?: FeatureSlide[] }
}

export interface TierContent {
  title: string
  desc: string
  items: string[]
}

export interface TierDef {
  key: TierKey
  icon: ElementType
  light: Record<UiLang, TierContent>
  dark:  Record<UiLang, TierContent>
}

// State the profanity-editing demos (chat, mod) need. Other demos take no props.
export interface DemoRegistryState {
  customWords: string[]
  addWord: (w: string) => void
  removeWord: (w: string) => void
}

export interface DemoDef {
  id: string
  Component: ComponentType<Partial<DemoRegistryState>>
  propsFor?: (state: DemoRegistryState) => Partial<DemoRegistryState>
}

// ─── Light features (21) ──────────────────────────────────────────────────────

export const LIGHT_FEATURES: FeatureDef[] = [
  {
    id: 'gdpr', icon: Lock,
    de: { title: 'DSGVO-konform', desc: 'AES-256-GCM, Pseudonymisierung, Art.15-Export, Consent Logs, Row-Level Security.', videoLabel: 'DSGVO-Infrastruktur', slides: [
      { label: 'Export-Button', longDesc: 'Jeder Nutzer kann seine gespeicherten Daten einmalig alle 30 Tage exportieren. Per Klick wird ein vollständiger Daten-Export aus der Datenbank generiert und als PDF bereitgestellt.' },
      { label: 'PDF', longDesc: 'Das generierte PDF enthält alle personenbezogenen Daten die die Plattform speichert — Profil, Nachrichten, Consent-Logs, Zahlungshistorie. DSGVO Art. 15 konform.' },
      { label: 'Datenbank-Regeln', longDesc: 'Gesundheitsdaten (Art. 9) schreibt die Datenbank nur mit gültiger, nicht widerrufener Einwilligung — ein Trigger prüft das, egal welcher Code schreibt. Ein Widerruf löscht die zugehörigen Daten im selben Update. Row-Level Security lässt nur eigene Zeilen heraus. 30 Tage nach dem Löschen pseudonymisiert ein nächtlicher Job das Konto.' },
    ]},
    en: { title: 'GDPR Compliant', desc: 'AES-256-GCM, pseudonymisation, Art.15 export, consent logs, row-level security.', videoLabel: 'GDPR infrastructure', slides: [
      { label: 'Export Button', longDesc: 'Each user can export their stored data once every 30 days. One click generates a complete data export from the database and provides it as a PDF.' },
      { label: 'PDF', longDesc: 'The generated PDF contains all personal data stored — profile, messages, consent logs, payment history. GDPR Art. 15 compliant.' },
      { label: 'Database rules', longDesc: 'Health data (Art. 9) is only written with valid, unwithdrawn consent — a trigger checks it, whatever code writes. Withdrawing consent deletes the data in the same update. Row-level security only lets a user\'s own rows out. 30 days after deletion a nightly job pseudonymises the account.' },
    ]},
    ru: { title: "Соответствие GDPR", desc: "AES-256-GCM, псевдонимизация, экспорт по ст. 15, журналы согласий, Row-Level Security.", videoLabel: "Инфраструктура GDPR", slides: [
      { label: "Кнопка экспорта", longDesc: "Каждый пользователь может раз в 30 дней экспортировать свои данные. Один клик создаёт полный экспорт из базы и выдаёт его в PDF." },
      { label: "PDF", longDesc: "В созданном PDF есть все хранимые персональные данные: профиль, сообщения, журналы согласий, история платежей. Соответствует ст. 15 GDPR." },
      { label: "Правила в базе", longDesc: "Данные о здоровье (ст. 9) база записывает только при действующем, не отозванном согласии: это проверяет триггер, какой бы код ни писал. Отзыв согласия удаляет данные в том же обновлении. Row-Level Security выпускает только собственные строки. Через 30 дней после удаления ночная задача псевдонимизирует аккаунт." },
    ]},
    ja: { title: "GDPR準拠", desc: "AES-256-GCM、仮名化、第15条エクスポート、同意ログ、行レベルセキュリティ。", videoLabel: "GDPR基盤", slides: [
      { label: "エクスポートボタン", longDesc: "各ユーザーは30日に1回、保存データをエクスポートできます。ワンクリックでデータベースから完全なエクスポートを生成し、PDFで提供します。" },
      { label: "PDF", longDesc: "生成されるPDFには、プロフィール、メッセージ、同意ログ、支払い履歴など保存中の個人データがすべて含まれます。GDPR第15条に準拠。" },
      { label: "データベースのルール", longDesc: "健康データ(第9条)は、有効で撤回されていない同意がある場合にのみ書き込まれます。どのコードが書いても、トリガーが確認します。同意の撤回は同じ更新でデータを削除します。行レベルセキュリティにより自分の行しか取り出せません。削除から30日後、夜間ジョブがアカウントを仮名化します。" },
    ]},
  },
  {
    id: 'a11y', icon: Accessibility,
    demoHref: '/demo/a11y',
    de: { title: 'Barrierefrei by Design', desc: 'WCAG-orientiert: Einfache Sprache, Hoher Kontrast, variable Schriftgrößen.', videoLabel: 'Barrierefreiheit' },
    en: { title: 'Accessible by Design', desc: 'WCAG-oriented: easy language, high contrast, font sizes.', videoLabel: 'Accessibility' },
    ru: { title: "Доступность с самого начала", desc: "С ориентацией на WCAG: простой язык, высокий контраст, размеры шрифта.", videoLabel: "Доступность" },
    ja: { title: "設計からアクセシブル", desc: "WCAG準拠を目指し、やさしい言葉、高コントラスト、文字サイズに対応。", videoLabel: "アクセシビリティ" },
  },
  {
    id: 'vuln', icon: ShieldCheck,
    de: { title: 'Schutz vulnerabler Nutzer', desc: 'vulnerable_flag + enhanced_protection — automatisch aus der Suche ausgeblendet.', videoLabel: 'Vulnerablen-Schutz', slides: [
      { label: 'Schutz', longDesc: 'Vulnerable Nutzer werden automatisch aus der öffentlichen Suche ausgeblendet. Kein Button, kein UI — der Schutz greift direkt auf Datenbankebene. Bewusst ohne sichtbare Interaktion, um Stigmatisierung zu vermeiden.' },
    ]},
    en: { title: 'Vulnerable User Protection', desc: 'vulnerable_flag + enhanced_protection, auto-hidden from search.', videoLabel: 'Vulnerable protection', slides: [
      { label: 'Protection', longDesc: 'Vulnerable users are automatically hidden from public search. No button, no UI — protection applies directly at database level. Intentionally without visible interaction to avoid stigmatisation.' },
    ]},
    ru: { title: "Защита уязвимых пользователей", desc: "vulnerable_flag + enhanced_protection, автоматическое скрытие из поиска.", videoLabel: "Защита уязвимых", slides: [
      { label: "Защита", longDesc: "Уязвимые пользователи автоматически скрыты из публичного поиска. Без кнопки и интерфейса: защита действует прямо на уровне базы. Видимого взаимодействия намеренно нет, чтобы избежать стигмы." },
    ]},
    ja: { title: "脆弱なユーザーの保護", desc: "vulnerable_flag + enhanced_protection、検索から自動で非表示。", videoLabel: "脆弱なユーザーの保護", slides: [
      { label: "保護", longDesc: "脆弱なユーザーは公開検索から自動で非表示になります。ボタンもUIもなく、保護はデータベースレベルで直接働きます。偏見を避けるため、あえて目に見える操作をなくしています。" },
    ]},
  },
  {
    id: 'chat', icon: MessageCircle,
    demoHref: '/demo/chat',
    de: { title: 'Echtzeit-Chat', desc: 'WebSocket, Kontaktanfragen, vollständiger Nachrichtenverlauf.', videoLabel: 'Echtzeit-Chat' },
    en: { title: 'Real-time Chat', desc: 'WebSocket, contact requests, full message history.', videoLabel: 'Real-time chat' },
    ru: { title: "Чат в реальном времени", desc: "WebSocket, запросы на контакт, полная история сообщений.", videoLabel: "Чат в реальном времени" },
    ja: { title: "リアルタイムチャット", desc: "WebSocket、連絡リクエスト、全メッセージ履歴。", videoLabel: "リアルタイムチャット" },
  },
  {
    id: 'pay', icon: CreditCard,
    de: { title: 'Stripe-Abos', desc: 'Embedded Checkout, Abo monatlich/jährlich/lifetime, Webhooks idempotent.', videoLabel: 'Stripe-Integration', slides: [
      { label: 'Pläne', longDesc: 'Nutzer wählen in der App zwischen Monats-, Jahres- und Lifetime-Abo. Premium lässt sich zusätzlich über einen Code aus dem Shop freischalten.' },
      { label: 'Checkout', longDesc: 'Bezahlt wird im Stripe Embedded Checkout, ohne die Seite zu verlassen — Kartendaten berühren die Plattform nie. Das Abo wird erst aktiv, wenn die Session wirklich bezahlt ist, mit Ablaufdatum und ohne Dubletten.' },
      { label: 'Webhooks', longDesc: 'Stripe darf doppelt und in beliebiger Reihenfolge zustellen: jedes Event wird nur einmal verarbeitet. Erstattungen und Rückbuchungen holen gutgeschriebene Coins wieder zurück.' },
    ]},
    en: { title: 'Stripe Subscriptions', desc: 'Embedded checkout, monthly/yearly/lifetime plans, idempotent webhooks.', videoLabel: 'Stripe integration', slides: [
      { label: 'Plans', longDesc: 'Users pick a monthly, yearly or lifetime plan in the app. Premium can also be unlocked with a code from the shop.' },
      { label: 'Checkout', longDesc: 'Payment runs in Stripe Embedded Checkout without leaving the page — card data never touches the platform. A subscription only starts once the session is actually paid, with an expiry date and no duplicates.' },
      { label: 'Webhooks', longDesc: 'Stripe may deliver twice and in any order: each event is processed once. Refunds and chargebacks claw back coins that were credited.' },
    ]},
    ru: { title: "Подписки Stripe", desc: "Embedded Checkout, подписка на месяц/год/навсегда, идемпотентные вебхуки.", videoLabel: "Интеграция Stripe", slides: [
      { label: "Планы", longDesc: "В приложении можно выбрать подписку на месяц, год или навсегда. Premium также открывается кодом из магазина." },
      { label: "Оплата", longDesc: "Оплата идёт в Stripe Embedded Checkout, не покидая страницу: данные карты никогда не касаются платформы. Подписка начинается только после реальной оплаты сессии, со сроком действия и без дублей." },
      { label: "Вебхуки", longDesc: "Stripe может доставить событие дважды и в любом порядке: каждое обрабатывается один раз. Возвраты и чарджбэки забирают начисленные монеты обратно." },
    ]},
    ja: { title: "Stripeサブスクリプション", desc: "埋め込みチェックアウト、月額/年額/買い切り、冪等なWebhook。", videoLabel: "Stripe連携", slides: [
      { label: "プラン", longDesc: "アプリ内で月額、年額、買い切りのプランを選べます。ショップのコードでPremiumを有効にすることもできます。" },
      { label: "チェックアウト", longDesc: "Stripeの埋め込みチェックアウトでページを離れずに支払います。カード情報がプラットフォームに触れることはありません。セッションが実際に支払われてから、有効期限付き・重複なしでサブスクリプションが始まります。" },
      { label: "Webhook", longDesc: "Stripeは同じイベントを重複して、順不同で送ることがありますが、各イベントは1回だけ処理されます。返金とチャージバックでは付与済みのコインを取り戻します。" },
    ]},
  },
  {
    id: 'mod', icon: SlidersHorizontal,
    demoHref: '/demo/admin',
    de: { title: 'Moderations-Tools', desc: 'Meldungen, Strikes, Bans, Bildfreigabe, Ticket-Board — jede Admin-Aktion im Audit-Log.', videoLabel: 'Moderation' },
    en: { title: 'Moderation Tools', desc: 'Reports, strikes, bans, image approval, ticket board — every admin action in an audit log.', videoLabel: 'Moderation' },
    ru: { title: "Инструменты модерации", desc: "Жалобы, страйки, баны, проверка фото, доска тикетов; каждое действие админа в журнале аудита.", videoLabel: "Модерация" },
    ja: { title: "モデレーションツール", desc: "通報、ストライク、BAN、画像の承認、チケットボード。管理者の操作はすべて監査ログに。", videoLabel: "モデレーション" },
  },
  {
    id: 'profile', icon: UserCheck,
    de: { title: 'Profil-System', desc: 'Onboarding-Wizard, Sichtbarkeit pro Feld, Audio-Vorstellung, Interessen mit Mag-ich/Mag-ich-nicht.', videoLabel: 'Profil-System', slides: [
      { label: 'Onboarding-Wizard', longDesc: 'Geführter Einrichtungs-Flow beim ersten Login — Schritt für Schritt: Profilbild, Interessen, Sichtbarkeit, Audio. Kein leeres Profil, kein Drop-off.' },
      { label: 'Sichtbarkeit', longDesc: 'Nutzer entscheiden pro Feld, was andere sehen: Bio, Stadt, Alter, Geschlecht, Interessen, Audio, Online-Status. Das Profil selbst lässt sich unveröffentlicht lassen. Sichtbarkeit als Grundrecht, nicht als Premium-Feature.' },
      { label: 'Audio-Upload', longDesc: 'Nutzer können eine Sprachaufnahme als Profilvorstellung hochladen. Authentischer als Text, niedrigschwelliger als Video.' },
      { label: 'Interessen', longDesc: 'Interessen werden als „mag ich“ oder „mag ich nicht“ markiert. Gleiche Meinung zu einem Thema zählt im Matching positiv, Widerspruch negativ.' },
    ]},
    en: { title: 'Profile System', desc: 'Onboarding wizard, visibility per field, audio intro, interests as like/dislike.', videoLabel: 'Profile system', slides: [
      { label: 'Onboarding Wizard', longDesc: 'Guided setup flow on first login — step by step: profile photo, interests, visibility, audio. No empty profiles, no drop-off.' },
      { label: 'Visibility', longDesc: 'Users decide per field what others see: bio, city, age, gender, interests, audio, online status. The profile itself can stay unpublished. Visibility as a right, not a premium feature.' },
      { label: 'Audio Upload', longDesc: 'Users can upload a voice recording as a profile introduction. More authentic than text, lower barrier than video.' },
      { label: 'Interests', longDesc: 'Interests are marked as "like" or "dislike". Sharing an opinion on a topic counts positively in matching, disagreeing counts negatively.' },
    ]},
    ru: { title: "Система профилей", desc: "Мастер настройки, видимость по полям, аудиопредставление, интересы «нравится/не нравится».", videoLabel: "Система профилей", slides: [
      { label: "Мастер настройки", longDesc: "Пошаговая настройка при первом входе: фото, интересы, видимость, аудио. Никаких пустых профилей и потерь на старте." },
      { label: "Видимость", longDesc: "Пользователь решает по каждому полю, что видят другие: о себе, город, возраст, пол, интересы, аудио, онлайн-статус. Сам профиль можно не публиковать. Видимость это право, а не премиум-функция." },
      { label: "Загрузка аудио", longDesc: "Можно загрузить голосовое представление в профиль. Искреннее текста, а порог ниже, чем у видео." },
      { label: "Интересы", longDesc: "Интересы отмечаются как «нравится» или «не нравится». Совпадение мнений в подборе засчитывается плюсом, расхождение минусом." },
    ]},
    ja: { title: "プロフィールシステム", desc: "オンボーディングウィザード、項目ごとの公開設定、音声の自己紹介、好き/嫌いで選ぶ興味。", videoLabel: "プロフィールシステム", slides: [
      { label: "オンボーディングウィザード", longDesc: "初回ログイン時の案内付き設定で、写真、興味、公開範囲、音声を順に設定します。空のプロフィールも途中離脱もありません。" },
      { label: "公開範囲", longDesc: "自己紹介、都市、年齢、性別、興味、音声、オンライン状態など、何を見せるかを項目ごとに決められます。プロフィール自体を非公開のままにすることもできます。公開範囲はプレミアム機能ではなく権利です。" },
      { label: "音声アップロード", longDesc: "自己紹介の音声をプロフィールにアップロードできます。文章より本物らしく、動画より気軽です。" },
      { label: "興味", longDesc: "興味は「好き」か「嫌い」で登録します。同じ意見はマッチングでプラス、反対の意見はマイナスになります。" },
    ]},
  },
  {
    id: 'discover', icon: MapPin,
    demoHref: '/demo/discover',
    de: { title: 'Discover & Filter', desc: 'PostGIS Radius-Suche, Geschlecht, Alter, Online-Status — auf DB-Ebene.', videoLabel: 'Discover & Filter' },
    en: { title: 'Discover & Filter', desc: 'PostGIS radius search, gender, age, online status, DB-level.', videoLabel: 'Discover & filter' },
    ru: { title: "Поиск и фильтры", desc: "Поиск по радиусу через PostGIS, пол, возраст, онлайн-статус, на уровне БД.", videoLabel: "Поиск и фильтры" },
    ja: { title: "発見とフィルター", desc: "PostGISの半径検索、性別、年齢、オンライン状態をDBレベルで。", videoLabel: "発見とフィルター" },
  },
  {
    id: 'notif', icon: Bell,
    de: { title: 'Benachrichtigungen', desc: 'In-App für Nachrichten, Matches, Anfragen, Systemereignisse.', videoLabel: 'Benachrichtigungen', slides: [
      { label: 'Vorschau', longDesc: 'Neue Benachrichtigungen erscheinen als Badge auf der Glocke. Ein Klick öffnet eine Vorschau der letzten Ereignisse — Nachrichten, Matches, Anfragen — direkt im Header.' },
      { label: 'Übersicht', longDesc: 'Die vollständige Benachrichtigungsseite zeigt alle Ereignisse chronologisch. Verschiedene Typen — System, Match, Nachricht, Anfrage — sind klar unterschieden.' },
    ]},
    en: { title: 'Notifications', desc: 'In-app for messages, matches, requests, system events.', videoLabel: 'Notifications', slides: [
      { label: 'Preview', longDesc: 'New notifications appear as a badge on the bell icon. One click opens a preview of recent events — messages, matches, requests — directly in the header.' },
      { label: 'Overview', longDesc: 'The full notifications page shows all events chronologically. Different types — system, match, message, request — are clearly distinguished.' },
    ]},
    ru: { title: "Уведомления", desc: "В приложении: сообщения, мэтчи, запросы, системные события.", videoLabel: "Уведомления", slides: [
      { label: "Предпросмотр", longDesc: "Новые уведомления видны как значок на колокольчике. Клик открывает прямо в шапке предпросмотр последних событий: сообщений, мэтчей, запросов." },
      { label: "Обзор", longDesc: "Полная страница уведомлений показывает все события по времени. Типы (система, мэтч, сообщение, запрос) чётко различаются." },
    ]},
    ja: { title: "通知", desc: "メッセージ、マッチ、リクエスト、システムイベントのアプリ内通知。", videoLabel: "通知", slides: [
      { label: "プレビュー", longDesc: "新しい通知はベルのアイコンにバッジで表示されます。クリックすると、メッセージ、マッチ、リクエストなど最近の出来事をヘッダーでプレビューできます。" },
      { label: "一覧", longDesc: "通知ページではすべての出来事を時系列で表示します。システム、マッチ、メッセージ、リクエストの種類は明確に区別されます。" },
    ]},
  },
  {
    id: 'kw', icon: Funnel,
    de: { title: 'Keyword-Moderation', desc: 'Profanitätsfilter, DE/AT + EN Wortlisten, Varianten-Normalisierung.', videoLabel: 'Keyword-Moderation', slides: [
      { label: 'Nutzer', longDesc: 'Geflaggte Wörter werden für den Nutzer automatisch durch Sternchen ersetzt. Der Filter greift in Profilen und im Chat — ohne manuelle Moderation.' },
      { label: 'Admin', longDesc: 'Admins können die Keyword-Liste direkt im Panel erweitern. Die Wortlisten sind dateibasiert und unterstützen DE/AT und EN — einfach erweiterbar auf weitere Sprachen.' },
    ]},
    en: { title: 'Keyword Moderation', desc: 'Profanity filter, DE/AT + EN wordlists, variant normalization.', videoLabel: 'Keyword moderation', slides: [
      { label: 'User view', longDesc: 'Flagged words are automatically replaced with asterisks for the user. The filter applies in profiles and chat — without manual moderation.' },
      { label: 'Admin', longDesc: 'Admins can extend the keyword list directly in the panel. Word lists are file-based and support DE/AT and EN — easily extendable to additional languages.' },
    ]},
    ru: { title: "Модерация по словам", desc: "Фильтр ругательств, списки DE/AT + EN, нормализация вариантов.", videoLabel: "Модерация по словам", slides: [
      { label: "Вид пользователя", longDesc: "Отмеченные слова автоматически заменяются звёздочками. Фильтр работает в профилях и чате без ручной модерации." },
      { label: "Админ", longDesc: "Админы могут расширять список слов прямо в панели. Списки хранятся в файлах и поддерживают DE/AT и EN; другие языки легко добавить." },
    ]},
    ja: { title: "キーワードモデレーション", desc: "不適切語フィルター、DE/AT + ENの単語リスト、表記ゆれの正規化。", videoLabel: "キーワードモデレーション", slides: [
      { label: "ユーザーの表示", longDesc: "該当する単語は自動でアスタリスクに置き換わります。フィルターはプロフィールとチャットで働き、手作業のモデレーションは不要です。" },
      { label: "管理者", longDesc: "管理者はパネルで単語リストを追加できます。リストはファイルベースでDE/ATとENに対応し、他の言語も簡単に追加できます。" },
    ]},
  },
  {
    id: 'responsive', icon: Layers,
    de: { title: 'Responsive Design', desc: 'Mobile-first — eine Codebasis für Smartphone, Tablet und Desktop, Layout pro Mandant.', videoLabel: 'Responsive', slides: [
      { label: 'Mobile-first', longDesc: 'Die gesamte UI ist mobile-first gebaut — kein nachträgliches Anpassen, kein separates Layout. Funktioniert auf Smartphone, Tablet und Desktop aus einer Codebasis.' },
      { label: 'Layout pro Mandant', longDesc: 'Jeder Mandant wählt in tenant.json seine Navigation (Sidebar, Topbar, Linienplan, breite Sidebar), eine von fünf Schriften, die Eckenrundung, die Textgröße und eigene Namen für die Menüpunkte — ohne Code-Änderung.' },
      { label: 'Dark & Light', longDesc: 'Vollständiges Theming-System mit Material You Farbpalette — Light Mode für den ersten Eindruck, Dark Mode für Power-Nutzer. Jeder Mandant setzt seinen Standard-Modus selbst.' },
    ]},
    en: { title: 'Responsive Design', desc: 'Mobile-first — one codebase for phone, tablet and desktop, layout per tenant.', videoLabel: 'Responsive', slides: [
      { label: 'Mobile-first', longDesc: 'The entire UI is built mobile-first — no retroactive adjustments, no separate layout. Works on smartphone, tablet, and desktop from one codebase.' },
      { label: 'Layout per tenant', longDesc: 'Each tenant picks its navigation in tenant.json (sidebar, top bar, line map, wide sidebar), one of five fonts, the corner radius, the text size and its own names for menu items — no code changes.' },
      { label: 'Dark & Light', longDesc: 'Full theming system with Material You color palette — light mode for first impressions, dark mode for power users. Each tenant sets its own default mode.' },
    ]},
    ru: { title: "Адаптивный дизайн", desc: "Mobile-first: одна кодовая база для смартфона, планшета и десктопа, свой макет у каждого клиента.", videoLabel: "Адаптивность", slides: [
      { label: "Mobile-first", longDesc: "Весь интерфейс построен по принципу mobile-first, без последующих подгонок и отдельной вёрстки. Смартфон, планшет и десктоп работают из одной кодовой базы." },
      { label: "Макет клиента", longDesc: "Каждый клиент задаёт в tenant.json навигацию (боковая панель, верхняя панель, схема линий, широкая панель), один из пяти шрифтов, скругление углов, размер текста и свои названия пунктов меню, без правок кода." },
      { label: "Тёмная и светлая", longDesc: "Полная система тем с палитрой Material You: светлая для первого впечатления, тёмная для опытных пользователей. Режим по умолчанию каждый клиент задаёт сам." },
    ]},
    ja: { title: "レスポンシブデザイン", desc: "モバイルファースト。スマホ、タブレット、デスクトップを1つのコードベースで、レイアウトはテナントごと。", videoLabel: "レスポンシブ", slides: [
      { label: "モバイルファースト", longDesc: "UI全体をモバイルファーストで構築しています。後からの調整も別レイアウトもなく、スマホ、タブレット、デスクトップが1つのコードベースで動きます。" },
      { label: "テナントごとのレイアウト", longDesc: "各テナントはtenant.jsonで、ナビゲーション(サイドバー、トップバー、路線図、ワイドサイドバー)、5種類のフォントから1つ、角の丸み、文字サイズ、メニュー項目の名前を選べます。コード変更は不要です。" },
      { label: "ダークとライト", longDesc: "Material Youのカラーパレットによる完全なテーマシステム。第一印象にはライト、パワーユーザーにはダーク。初期モードは各テナントが決めます。" },
    ]},
  },
  {
    id: 'match', icon: Heart,
    demoHref: '/demo/matching',
    de: { title: 'Matching-Algorithmus', desc: 'Score aus Interessen und Entfernung in einer SQL-Abfrage, Rangliste 5 min in Redis.', videoLabel: 'Matching' },
    en: { title: 'Matching Algorithm', desc: 'Score from interests and distance in one SQL query, ranking cached 5 min in Redis.', videoLabel: 'Matching' },
    ru: { title: "Алгоритм подбора", desc: "Оценка по интересам и расстоянию в одном SQL-запросе, рейтинг 5 минут в Redis.", videoLabel: "Подбор" },
    ja: { title: "マッチングアルゴリズム", desc: "興味と距離からのスコアを1つのSQLクエリで計算し、ランキングはRedisに5分キャッシュ。", videoLabel: "マッチング" },
  },
  {
    id: 'custom', icon: Palette,
    de: { title: 'Vollständig anpassbar', desc: 'Logo, Farben, App-Name — alles austauschbar. Kein Rebranding-Aufwand, kein Code-Eingriff.', videoLabel: 'White-Label Customization', slides: [
      { label: 'Branding', longDesc: 'Logo, App-Name und Farbpalette sind vollständig austauschbar — ohne Code-Änderungen. Jede Instanz sieht nach dem Kunden aus, nicht nach dem Framework dahinter.' },
      { label: 'Farben', longDesc: 'Material You Farbsystem mit Light und Dark Mode. Alle Farb-Tokens sind über CSS Custom Properties gesetzt — ein einziger Wert ändert die gesamte UI konsistent durch.' },
      { label: 'Module', longDesc: 'Welche Features aktiv sind, steht pro Mandant in dessen Konfiguration (tenant.json) — nicht im Code. Das Tier (Core, Connect, Premium) setzt die Standardwerte, einzelne Module lassen sich gezielt an- oder abschalten: Chat, Matching, Bezahlung, Hidden Zone, Schwarzes Brett, Betreuung, Organisationen, Shop. Ein abgeschaltetes Modul antwortet mit 404, als gäbe es die Route nicht.' },
    ]},
    en: { title: 'Fully Customizable', desc: 'Logo, colors, app name — all interchangeable. No rebranding effort, no code changes.', videoLabel: 'White-label customization', slides: [
      { label: 'Branding', longDesc: 'Logo, app name and color palette are fully interchangeable — no code changes required. Every instance looks like the client\'s product, not the framework behind it.' },
      { label: 'Colors', longDesc: 'Material You color system with light and dark mode. All color tokens are set via CSS custom properties — one value change updates the entire UI consistently.' },
      { label: 'Modules', longDesc: 'Which features are active is set per tenant in its configuration (tenant.json) — not in the code. The tier (Core, Connect, Premium) sets the defaults, and individual modules can be switched on or off: chat, matching, payments, hidden zone, notice board, caretaking, organisations, shop. A module that is off answers 404, as if the route did not exist.' },
    ]},
    ru: { title: "Полная настройка", desc: "Логотип, цвета, название: всё заменяется. Без затрат на ребрендинг и правок кода.", videoLabel: "Настройка white-label", slides: [
      { label: "Брендинг", longDesc: "Логотип, название и палитра полностью заменяются без правок кода. Каждый экземпляр выглядит как продукт клиента, а не как стоящий за ним фреймворк." },
      { label: "Цвета", longDesc: "Система Material You со светлой и тёмной темой. Все цветовые токены заданы через CSS custom properties: одно значение единообразно меняет весь интерфейс." },
      { label: "Модули", longDesc: "Какие функции активны, задаётся для каждого клиента в его конфигурации (tenant.json), а не в коде. Тариф (Core, Connect, Premium) задаёт значения по умолчанию, отдельные модули можно включать и выключать: чат, подбор, платежи, Hidden Zone, доска объявлений, опека, организации, магазин. Выключенный модуль отвечает 404, будто маршрута нет." },
    ]},
    ja: { title: "完全カスタマイズ", desc: "ロゴ、色、アプリ名をすべて変更可能。リブランディングの手間もコード変更も不要。", videoLabel: "ホワイトラベルのカスタマイズ", slides: [
      { label: "ブランディング", longDesc: "ロゴ、アプリ名、カラーパレットはコード変更なしで完全に変更できます。どのインスタンスも、裏のフレームワークではなく顧客の製品に見えます。" },
      { label: "色", longDesc: "ライトとダークに対応したMaterial Youのカラーシステム。色トークンはすべてCSSカスタムプロパティで設定し、1つの値の変更でUI全体が一貫して変わります。" },
      { label: "モジュール", longDesc: "どの機能が有効かは、コードではなくテナントごとの設定(tenant.json)で決まります。ティア(Core、Connect、Premium)が初期値を決め、チャット、マッチング、決済、Hidden Zone、掲示板、ケア、組織、ショップの各モジュールを個別にオン/オフできます。オフのモジュールは、ルートが存在しないかのように404を返します。" },
    ]},
  },
  {
    id: 'shop', icon: ShoppingBag,
    de: { title: 'Shop-Modul', desc: 'Essen, Merch, Lizenz-Keys, Freischalt-Codes. Stripe reserviert nur, Auffälliges prüft ein Mensch.', videoLabel: 'Shop', slides: [
      { label: 'Sortiment', longDesc: 'Ein Mandant verkauft Essen (abholen oder liefern), Merch (Versand), Lizenz-Keys und Freischalt-Codes — Codes schalten z. B. Coins oder Premium in der App frei. Artikel lassen sich per CSV importieren.' },
      { label: 'Annahme', longDesc: 'Stripe reserviert nur. Unauffällige Bestellungen bucht das System selbst ab; auffällige (hoher Betrag, neuer Käufer, viele Bestellungen pro Stunde, Karte bei mehreren Konten, Stripe Radar) hält es an. Ein Mensch nimmt an oder lehnt ab, immer mit Begründung, innerhalb einer Frist: 30 Minuten bei Essen, sonst 24 Stunden.' },
      { label: 'Rechnungen', longDesc: 'Bei der Annahme entsteht eine Rechnung nach § 14 UStG, bei jeder Erstattung eine Stornorechnung — fortlaufend nummeriert ohne Lücken, als PDF im Worker erzeugt und per Mail verschickt.' },
      { label: 'Fälle', longDesc: 'Käufer melden ein Problem und schreiben mit dem Team. Rückbuchungen und „nicht angetroffen“ öffnen selbst einen Fall. Jede Änderung an einer Bestellung steht in einem Protokoll, das sich nur ergänzen lässt.' },
    ]},
    en: { title: 'Shop Module', desc: 'Food, merch, license keys, unlock codes. Stripe only reserves, a human checks anything unusual.', videoLabel: 'Shop', slides: [
      { label: 'Catalogue', longDesc: 'A tenant sells food (pickup or delivery), merch (shipping), license keys and unlock codes — codes unlock e.g. coins or premium in the app. Products can be imported via CSV.' },
      { label: 'Approval', longDesc: 'Stripe only reserves. The system captures unremarkable orders itself and holds unusual ones (high amount, new buyer, many orders per hour, card used by several accounts, Stripe Radar). A human approves or rejects, always with a reason, within a deadline: 30 minutes for food, 24 hours otherwise.' },
      { label: 'Invoices', longDesc: 'Approval creates an invoice (German § 14 UStG), every refund a credit note — numbered without gaps, rendered as PDF in the worker and sent by mail.' },
      { label: 'Cases', longDesc: 'Buyers report a problem and write with the team. Chargebacks and "not met" open a case by themselves. Every change to an order is kept in an append-only log.' },
    ]},
    ru: { title: "Модуль магазина", desc: "Еда, мерч, лицензионные ключи, коды активации. Stripe только резервирует, необычное проверяет человек.", videoLabel: "Магазин", slides: [
      { label: "Ассортимент", longDesc: "Клиент продаёт еду (самовывоз или доставка), мерч (отправка), лицензионные ключи и коды активации; коды открывают, например, монеты или Premium в приложении. Товары можно импортировать из CSV." },
      { label: "Подтверждение", longDesc: "Stripe только резервирует. Обычные заказы система списывает сама, а необычные (большая сумма, новый покупатель, много заказов за час, карта у нескольких аккаунтов, Stripe Radar) задерживает. Человек принимает или отклоняет, всегда с причиной и в срок: 30 минут для еды, иначе 24 часа." },
      { label: "Счета", longDesc: "При подтверждении создаётся счёт (по § 14 UStG), при каждом возврате сторно-счёт; нумерация без пропусков, PDF создаёт воркер и отправляет по почте." },
      { label: "Обращения", longDesc: "Покупатель сообщает о проблеме и переписывается с командой. Чарджбэки и «не застали дома» сами открывают обращение. Каждое изменение заказа записывается в журнал, который можно только дополнять." },
    ]},
    ja: { title: "ショップモジュール", desc: "食べ物、グッズ、ライセンスキー、解除コード。Stripeは仮押さえのみ、怪しい注文は人が確認。", videoLabel: "ショップ", slides: [
      { label: "商品", longDesc: "テナントは食べ物(受け取りまたは配達)、グッズ(配送)、ライセンスキー、解除コードを販売できます。コードはアプリ内のコインやPremiumなどを解除します。商品はCSVで取り込めます。" },
      { label: "承認", longDesc: "Stripeは仮押さえのみ行います。問題のない注文はシステムが自動で確定し、怪しい注文(高額、新規購入者、1時間の注文数が多い、複数アカウントで同じカード、Stripe Radar)は保留します。人が理由を添えて承認または拒否し、期限は食べ物で30分、それ以外は24時間です。" },
      { label: "請求書", longDesc: "承認時に請求書(ドイツ§14 UStG準拠)、返金ごとに取消請求書を作成します。番号は欠番なしの連番で、PDFはワーカーで生成しメールで送ります。" },
      { label: "ケース", longDesc: "購入者は問題を報告し、チームとやり取りできます。チャージバックや「不在」は自動でケースを開きます。注文の変更はすべて追記専用のログに残ります。" },
    ]},
  },
  {
    id: 'board', icon: StickyNote,
    de: { title: 'Schwarzes Brett', desc: 'Aushänge im Umkreis: Suche, Angebot, Verschenken, Treffen. Zettel abreißen = Kontaktanfrage.', videoLabel: 'Schwarzes Brett', slides: [
      { label: 'Aushang', longDesc: 'Vier Arten: Suche, Angebot, Verschenken, Treffen. Ein Aushang hängt 14 Tage. Wer ihn sieht, wählt der Autor: Straße (150 m), 500 m, 1 km, Kiez (3 km) oder öffentlich, auch ohne Login.' },
      { label: 'Zettel abreißen', longDesc: 'Wer antworten will, reißt einen Zettel ab — das ist eine Kontaktanfrage, der Rest läuft im Chat. Darum braucht das Modul den Chat; ohne ihn startet die Instanz gar nicht.' },
    ]},
    en: { title: 'Notice Board', desc: 'Local notices: looking for, offering, giving away, meeting up. Tearing off a tab = contact request.', videoLabel: 'Notice board', slides: [
      { label: 'Notice', longDesc: 'Four kinds: looking for, offering, giving away, meeting up. A notice stays up for 14 days. The author chooses who sees it: street (150 m), 500 m, 1 km, neighbourhood (3 km) or public, even without login.' },
      { label: 'Tear off a tab', longDesc: 'Anyone who wants to reply tears off a tab — that is a contact request, the rest happens in chat. That is why the module needs chat; without it the instance does not start.' },
    ]},
    ru: { title: "Доска объявлений", desc: "Объявления рядом: ищу, предлагаю, отдам даром, встреча. Оторвать листок = запрос на контакт.", videoLabel: "Доска объявлений", slides: [
      { label: "Объявление", longDesc: "Четыре вида: ищу, предлагаю, отдам даром, встреча. Объявление висит 14 дней. Кто его видит, выбирает автор: улица (150 м), 500 м, 1 км, район (3 км) или все, даже без входа." },
      { label: "Оторвать листок", longDesc: "Кто хочет ответить, отрывает листок: это запрос на контакт, дальше всё идёт в чате. Поэтому модулю нужен чат; без него экземпляр не запустится." },
    ]},
    ja: { title: "掲示板", desc: "近所の貼り紙: 探しています、提供します、差し上げます、会いましょう。切り取り = 連絡リクエスト。", videoLabel: "掲示板", slides: [
      { label: "貼り紙", longDesc: "種類は4つ: 探しています、提供します、差し上げます、会いましょう。貼り紙は14日間掲示されます。誰に見せるかは投稿者が選びます: 通り(150 m)、500 m、1 km、地域(3 km)、またはログインなしでも全員。" },
      { label: "切り取り", longDesc: "返事をしたい人は紙片を切り取ります。それが連絡リクエストで、あとはチャットで続きます。そのためこのモジュールにはチャットが必要で、チャットなしではインスタンスが起動しません。" },
    ]},
  },
  {
    id: 'care', icon: HeartHandshake,
    de: { title: 'Betreuung & Organisationen', desc: 'Ein Konto betreut andere mit deren Zustimmung. Träger verwalten ihr Team und alle Betreuungen.', videoLabel: 'Betreuung', slides: [
      { label: 'Betreuung', longDesc: 'Ein Konto betreut ein oder wenige andere, wie ein Eltern-Konto. Die betreute Person stimmt zu und kann Rechte jederzeit ändern oder die Betreuung beenden. Rechte: Nachrichten lesen (nur lesen, nie im Namen schreiben) und Schutz einstellen — bei geschützten Konten auch neue Kontakte freigeben.' },
      { label: 'Organisationen', longDesc: 'Ein Träger mit Team: Die Teammitglieder sind Betreuer, ihre Betreuungen gehören zur Organisation, und die Organisation sieht alle auf einen Blick. Organisationen gibt es nur zusammen mit dem Betreuungs-Modul.' },
    ]},
    en: { title: 'Caretaking & Organisations', desc: 'One account looks after others with their consent. Organisations manage their team and all care relations.', videoLabel: 'Caretaking', slides: [
      { label: 'Caretaking', longDesc: 'One account looks after one or a few others, like a parent account. The person cared for agrees and can change rights or end it at any time. Rights: read messages (read only, never write on their behalf) and set protection — for protected accounts also approve new contacts.' },
      { label: 'Organisations', longDesc: 'A care provider with a team: team members are caretakers, their care relations belong to the organisation, and the organisation sees all of them at a glance. Organisations only exist together with the caretaking module.' },
    ]},
    ru: { title: "Опека и организации", desc: "Один аккаунт опекает других с их согласия. Организации управляют командой и всеми опеками.", videoLabel: "Опека", slides: [
      { label: "Опека", longDesc: "Один аккаунт опекает одного или нескольких других, как родительский аккаунт. Опекаемый даёт согласие и в любой момент может изменить права или прекратить опеку. Права: читать сообщения (только читать, никогда не писать от его имени) и настраивать защиту, а для защищённых аккаунтов ещё и одобрять новые контакты." },
      { label: "Организации", longDesc: "Учреждение с командой: члены команды являются опекунами, их опеки принадлежат организации, и организация видит их все сразу. Организации существуют только вместе с модулем опеки." },
    ]},
    ja: { title: "ケアと組織", desc: "本人の同意のもと、1つのアカウントが他のアカウントを見守ります。組織はチームとすべてのケアを管理。", videoLabel: "ケア", slides: [
      { label: "ケア", longDesc: "保護者アカウントのように、1つのアカウントが1人または数人を見守ります。見守られる本人が同意し、権限の変更や終了はいつでもできます。権限は、メッセージの閲覧(読むだけで、本人の代わりに書くことはありません)と保護の設定。保護対象のアカウントでは新しい連絡先の承認もできます。" },
      { label: "組織", longDesc: "チームを持つ運営団体です。チームのメンバーがケア担当者で、そのケアは組織に属し、組織はすべてを一覧できます。組織はケアモジュールと一緒にのみ使えます。" },
    ]},
  },
  {
    id: 'console', icon: LayoutDashboard,
    de: { title: 'Mandanten-Console & Analytics', desc: 'Alle Mandanten an einem Ort: Config-Editor, Farben mit Kontrast-Check, Logo, Neustart, Live-Analytics.', videoLabel: 'Console', slides: [
      { label: 'Console', longDesc: 'Eine kleine Betreiber-Console verwaltet alle Mandanten: Übersicht mit Status, ein Editor für tenant.json mit Validierung, Farb-Tokens mit Live-Vorschau und WCAG-Kontrast-Check, Logo-Upload mit erzeugtem Favicon und Neustart des Mandanten.' },
      { label: 'Analytics', longDesc: 'Console und Owner-Dashboard lesen live aus der Datenbank des Mandanten, für die letzten 7, 30 oder 90 Tage: KPI-Kacheln mit Verlauf, Wachstum, Umsatz, ein Funnel von registriert bis Premium, eine Heatmap nach Wochentag × Stunde, Abo-Mix, Top-Interessen und Top-Städte. Jedes Diagramm auch als Tabelle.' },
    ]},
    en: { title: 'Tenant Console & Analytics', desc: 'Every tenant in one place: config editor, colours with contrast check, logo, restart, live analytics.', videoLabel: 'Console', slides: [
      { label: 'Console', longDesc: 'A small operator console manages all tenants: overview with status, a tenant.json editor with validation, colour tokens with live preview and WCAG contrast check, logo upload with a generated favicon, and tenant restart.' },
      { label: 'Analytics', longDesc: 'The console and the owner dashboard read live from each tenant\'s database, for the last 7, 30 or 90 days: KPI tiles with sparklines, growth, revenue, a funnel from registered to premium, a weekday × hour heatmap, subscription mix, top interests and top cities. Every chart also as a table.' },
    ]},
    ru: { title: "Консоль клиентов и аналитика", desc: "Все клиенты в одном месте: редактор конфигурации, цвета с проверкой контраста, логотип, перезапуск, живая аналитика.", videoLabel: "Консоль", slides: [
      { label: "Консоль", longDesc: "Небольшая консоль оператора управляет всеми клиентами: обзор со статусом, редактор tenant.json с проверкой, цветовые токены с живым предпросмотром и проверкой контраста WCAG, загрузка логотипа с автоматическим favicon и перезапуск клиента." },
      { label: "Аналитика", longDesc: "Консоль и панель владельца читают данные напрямую из базы клиента за последние 7, 30 или 90 дней: KPI-плитки с графиками, рост, выручка, воронка от регистрации до Premium, тепловая карта по дням недели и часам, структура подписок, топ интересов и городов. Каждый график можно показать таблицей." },
    ]},
    ja: { title: "テナントコンソールと分析", desc: "全テナントを1か所で: 設定エディター、コントラストチェック付きの色、ロゴ、再起動、ライブ分析。", videoLabel: "コンソール", slides: [
      { label: "コンソール", longDesc: "小さな運営コンソールで全テナントを管理します。状態付きの一覧、検証付きのtenant.jsonエディター、ライブプレビューとWCAGコントラストチェック付きの色トークン、faviconを自動生成するロゴアップロード、テナントの再起動。" },
      { label: "分析", longDesc: "コンソールとオーナーダッシュボードは、各テナントのデータベースから直近7・30・90日分をライブで読み込みます。推移付きKPIタイル、成長、売上、登録からPremiumまでのファネル、曜日×時間のヒートマップ、サブスクリプション構成、人気の興味と都市。どのグラフも表で表示できます。" },
    ]},
  },
  {
    id: 'security', icon: ShieldAlert,
    de: { title: 'Security-Review', desc: '51 Commits Härtung an einem Tag: Auth, Sessions, Admin, Sockets, Zahlungen, CSP, Supply Chain.', videoLabel: 'Security', slides: [
      { label: 'Auth & Sessions', longDesc: 'Die Rolle kommt aus Cache/Datenbank statt aus dem JWT — ein herabgestufter Admin mit altem Token bekommt 403. Access-Token nur im Speicher, Refresh als HttpOnly-Cookie mit atomarer Rotation; ein wiederverwendetes Token beendet alle Sitzungen. Registrierung ohne Konto-Enumeration, strenge Limits für Login und Registrierung.' },
      { label: 'Admin & Daten', longDesc: 'Admins können Owner- und Admin-Konten nicht übernehmen, jede Admin-Aktion steht im Audit-Log. Feldverschlüsselung auf AES-256-GCM umgestellt, alte CBC-Werte bleiben lesbar. Konto löschen nur mit Passwort.' },
      { label: 'Web & Lieferkette', longDesc: 'Content-Security-Policy mit Nonce pro Request, Helmet, kein X-Powered-By. Sperren, Eingabeprüfung und Rate-Limit gelten auch am WebSocket. Docker-Images und CI-Actions sind fest gepinnt.' },
    ]},
    en: { title: 'Security Review', desc: '51 hardening commits in one day: auth, sessions, admin, sockets, payments, CSP, supply chain.', videoLabel: 'Security', slides: [
      { label: 'Auth & sessions', longDesc: 'The role comes from cache/database instead of the JWT — a demoted admin with an old token gets 403. Access token in memory only, refresh as an HttpOnly cookie with atomic rotation; a reused token ends every session. Registration without account enumeration, strict limits on login and registration.' },
      { label: 'Admin & data', longDesc: 'Admins cannot take over owner or admin accounts, and every admin action is in the audit log. Field encryption moved to AES-256-GCM, old CBC values stay readable. Deleting an account requires the password.' },
      { label: 'Web & supply chain', longDesc: 'Content Security Policy with a nonce per request, Helmet, no X-Powered-By. Bans, input validation and rate limits also apply on the WebSocket. Docker images and CI actions are pinned.' },
    ]},
    ru: { title: "Ревью безопасности", desc: "51 коммит усиления за один день: авторизация, сессии, админка, сокеты, платежи, CSP, цепочка поставок.", videoLabel: "Безопасность", slides: [
      { label: "Авторизация и сессии", longDesc: "Роль берётся из кэша/базы, а не из JWT: разжалованный админ со старым токеном получает 403. Access-токен только в памяти, refresh в HttpOnly-cookie с атомарной ротацией; повторно использованный токен завершает все сессии. Регистрация без перебора аккаунтов, строгие лимиты на вход и регистрацию." },
      { label: "Админка и данные", longDesc: "Админы не могут перехватить аккаунты владельца или других админов, каждое действие админа записывается в журнал аудита. Шифрование полей переведено на AES-256-GCM, старые значения CBC остаются читаемыми. Удаление аккаунта только с паролем." },
      { label: "Веб и поставки", longDesc: "Content Security Policy с nonce на каждый запрос, Helmet, без X-Powered-By. Блокировки, проверка ввода и лимиты действуют и на WebSocket. Docker-образы и CI-actions жёстко закреплены." },
    ]},
    ja: { title: "セキュリティレビュー", desc: "1日で51件の強化コミット: 認証、セッション、管理、ソケット、決済、CSP、サプライチェーン。", videoLabel: "セキュリティ", slides: [
      { label: "認証とセッション", longDesc: "ロールはJWTではなくキャッシュ/データベースから取得します。降格された管理者が古いトークンを使うと403になります。アクセストークンはメモリのみ、リフレッシュはHttpOnly Cookieでアトミックにローテーションし、再利用されたトークンは全セッションを終了します。アカウント列挙のない登録、ログインと登録の厳しい制限。" },
      { label: "管理とデータ", longDesc: "管理者はオーナーや他の管理者のアカウントを乗っ取れず、管理操作はすべて監査ログに残ります。フィールド暗号化はAES-256-GCMに移行し、古いCBCの値も読めます。アカウント削除にはパスワードが必要です。" },
      { label: "Webとサプライチェーン", longDesc: "リクエストごとのnonce付きContent Security Policy、Helmet、X-Powered-Byなし。BAN、入力検証、レート制限はWebSocketにも適用されます。DockerイメージとCIのアクションは固定されています。" },
    ]},
  },
  {
    id: 'load', icon: Gauge,
    de: { title: 'Lasttest', desc: 'Eigener Loadtest-Stack hinter nginx: Nutzer-Mix von 500 auf 1.400 req/s in allen Budgets.', videoLabel: 'Lasttest', slides: [
      { label: 'Stack', longDesc: 'Ein zweiter, komplett getrennter Stack nur für Lasttests: eigene Datenbank, Redis und MinIO, nginx vor mehreren Backend-Instanzen, getrennt nach schnellen, schweren und Login-Routen. Drei Modi und ein Live-Dashboard ohne eigene Abhängigkeiten.' },
      { label: 'Ergebnis', longDesc: 'Audit am 27.10.2026: Der gewichtete Nutzer-Mix hielt 500 req/s in allen Budgets (p95 schnell ≤ 100 ms, schwer ≤ 500 ms, Login ≤ 1,5 s). Nach Produktions-Image, Postgres-Tuning und einer gecachten Discover-Rangliste bestand er am 28.10. 1.400 req/s dreimal. Last und App liefen auf demselben Rechner: eine untere Schätzung, kein Produktions-Benchmark.' },
      { label: 'Lastabwurf', longDesc: 'Unter Überlast weist jede Instanz neue Requests sofort mit 503 ab, statt sie zu stauen — über 48 gleichzeitigen Requests oder nach 1,5 s Wartezeit. Das hebt die Grenze nicht, verhindert aber den Kollaps.' },
    ]},
    en: { title: 'Load Testing', desc: 'Own load-test stack behind nginx: user mix from 500 to 1,400 req/s within every budget.', videoLabel: 'Load testing', slides: [
      { label: 'Stack', longDesc: 'A second, fully separate stack just for load tests: own database, Redis and MinIO, nginx in front of several backend instances, split into fast, heavy and login routes. Three modes and a live dashboard with no dependencies of its own.' },
      { label: 'Result', longDesc: 'Audit on 2026-10-27: the weighted user mix held 500 req/s within every budget (p95 fast ≤ 100 ms, heavy ≤ 500 ms, login ≤ 1.5 s). After the production image, Postgres tuning and a cached discover ranking it passed 1,400 req/s three times on 2026-10-28. Load and app ran on the same machine: a lower bound, not a production benchmark.' },
      { label: 'Load shedding', longDesc: 'Under overload each instance rejects new requests right away with 503 instead of queueing them — above 48 concurrent requests or after 1.5 s of waiting. That does not raise the limit, but it prevents a collapse.' },
    ]},
    ru: { title: "Нагрузочный тест", desc: "Отдельный стенд за nginx: пользовательский микс с 500 до 1 400 req/s во всех бюджетах.", videoLabel: "Нагрузочный тест", slides: [
      { label: "Стенд", longDesc: "Второй, полностью отдельный стек только для нагрузочных тестов: своя база, Redis и MinIO, nginx перед несколькими инстансами бэкенда, разделёнными на быстрые, тяжёлые маршруты и вход. Три режима и живая панель без собственных зависимостей." },
      { label: "Результат", longDesc: "Аудит 27.10.2026: взвешенный пользовательский микс держал 500 req/s во всех бюджетах (p95: быстрые ≤ 100 мс, тяжёлые ≤ 500 мс, вход ≤ 1,5 с). После production-образа, настройки Postgres и кэша рейтинга Discover 28.10 он трижды прошёл 1 400 req/s. Нагрузка и приложение работали на одной машине: это нижняя оценка, а не production-бенчмарк." },
      { label: "Сброс нагрузки", longDesc: "При перегрузке каждый инстанс сразу отвечает 503 на новые запросы, а не копит их: свыше 48 одновременных запросов или после 1,5 с ожидания. Предел от этого не растёт, но система не падает." },
    ]},
    ja: { title: "負荷テスト", desc: "nginxの後ろに専用の負荷テスト環境: ユーザーミックスを500から1,400 req/sへ、すべての予算内で。", videoLabel: "負荷テスト", slides: [
      { label: "環境", longDesc: "負荷テスト専用の、完全に分離された2つ目のスタックです。専用のデータベース、Redis、MinIO、nginxの後ろに高速・重い処理・ログイン用に分けた複数のバックエンドインスタンス。3つのモードと、依存関係のないライブダッシュボード。" },
      { label: "結果", longDesc: "2026年10月27日の監査で、重み付きユーザーミックスは500 req/sをすべての予算内で維持しました(p95: 高速 ≤ 100 ms、重い処理 ≤ 500 ms、ログイン ≤ 1.5 s)。本番イメージ、Postgresの調整、Discoverランキングのキャッシュの後、10月28日に1,400 req/sを3回合格しました。負荷とアプリは同じマシンで動かしたため、本番ベンチマークではなく下限の目安です。" },
      { label: "負荷制限", longDesc: "過負荷時、各インスタンスは新しいリクエストをためずにすぐ503で断ります。同時リクエストが48を超えるか、1.5秒待った場合です。上限は上がりませんが、崩壊を防ぎます。" },
    ]},
  },
  {
    id: 'worker', icon: Server,
    de: { title: 'Hintergrund-Worker', desc: 'Schwere Arbeit läuft im eigenen BullMQ-Prozess: Bilder, DSGVO-PDF, Auto-Sperre, Rechnungen.', videoLabel: 'Worker', slides: [
      { label: 'Queues', longDesc: 'Die API antwortet schnell und reiht alles Schwere in eine Queue: Bilder verkleinern (sharp), Bildprüfung anstoßen, Auto-Sperre nach Meldungen, DSGVO-Export als PDF und Shop-Rechnungen. Der Worker ist ein eigener Prozess aus demselben Image.' },
      { label: 'Ausfallsicher', longDesc: 'Jeder Job hat 3 Versuche mit exponentiellem Backoff. Die Schritte prüfen vorher, ob sie schon erledigt sind — eine Wiederholung erzeugt keine doppelten Sperren oder Rechnungen. Weil kein Zustand mehr im Prozess liegt, laufen mehrere API-Instanzen nebeneinander.' },
    ]},
    en: { title: 'Background Worker', desc: 'Heavy work runs in its own BullMQ process: images, GDPR PDF, auto-suspend, invoices.', videoLabel: 'Worker', slides: [
      { label: 'Queues', longDesc: 'The API answers quickly and queues everything heavy: resizing images (sharp), triggering image review, auto-suspend after reports, the GDPR export as PDF and shop invoices. The worker is its own process from the same image.' },
      { label: 'Resilient', longDesc: 'Each job gets 3 attempts with exponential backoff. Steps check first whether they are already done — a retry creates no duplicate bans or invoices. Since no state lives in the process any more, several API instances run side by side.' },
    ]},
    ru: { title: "Фоновый воркер", desc: "Тяжёлая работа идёт в отдельном процессе BullMQ: изображения, PDF по GDPR, автоблокировка, счета.", videoLabel: "Воркер", slides: [
      { label: "Очереди", longDesc: "API отвечает быстро и ставит всё тяжёлое в очередь: уменьшение изображений (sharp), запуск проверки фото, автоблокировка после жалоб, экспорт GDPR в PDF и счета магазина. Воркер это отдельный процесс из того же образа." },
      { label: "Надёжность", longDesc: "У каждой задачи 3 попытки с экспоненциальной паузой. Шаги сначала проверяют, не выполнены ли они уже: повтор не создаёт двойных блокировок или счетов. Так как состояния в процессе больше нет, несколько инстансов API работают параллельно." },
    ]},
    ja: { title: "バックグラウンドワーカー", desc: "重い処理は専用のBullMQプロセスで: 画像、GDPRのPDF、自動停止、請求書。", videoLabel: "ワーカー", slides: [
      { label: "キュー", longDesc: "APIはすぐに応答し、重い処理はすべてキューに入れます。画像の縮小(sharp)、画像審査の開始、通報後の自動停止、GDPRエクスポートのPDF、ショップの請求書。ワーカーは同じイメージから起動する別プロセスです。" },
      { label: "障害に強い", longDesc: "各ジョブは指数バックオフ付きで3回まで試行します。各ステップは完了済みかを先に確認するため、再試行しても停止や請求書が重複しません。プロセス内に状態を持たないので、複数のAPIインスタンスを並べて動かせます。" },
    ]},
  },
  {
    id: 'demo', icon: Boxes,
    de: { title: 'Ein-Befehl-Demo', desc: './demo -up startet YourBrand, alle vier weiteren Mandanten und die Console — mit Demo-Daten.', videoLabel: 'Demo', slides: [
      { label: 'Start', longDesc: 'Beim ersten Start erzeugt ./demo alle .env-Dateien mit echten Zufalls-Secrets, startet die geteilte Infrastruktur, YourBrand, die vier weiteren Mandanten und die Console und wartet, bis jedes Backend antwortet. Bei jedem Start wird die Demo auf ihren Stand zurückgesetzt, mit 45 Demo-Nutzern.' },
      { label: 'Showcase', longDesc: 'Ein Playwright-Skript läuft denselben Ablauf für jeden Mandanten durch — Login, Einwilligung, Dashboard, Chat, Discover, Hidden Zone, Einstellungen — und legt Screenshots und Videos nebeneinander. Welche Schritte laufen, entscheidet die Config des Mandanten, nicht das Skript.' },
    ]},
    en: { title: 'One-command Demo', desc: './demo -up starts YourBrand, the four other tenants and the console — with demo data.', videoLabel: 'Demo', slides: [
      { label: 'Start', longDesc: 'On first run ./demo generates every .env file with real random secrets, starts the shared infrastructure, YourBrand, the four other tenants and the console, and waits until every backend answers. Every start resets the demo to its curated state, with 45 demo users.' },
      { label: 'Showcase', longDesc: 'A Playwright script runs the same flow for each tenant — login, consent, dashboard, chat, discover, hidden zone, settings — and lays screenshots and videos side by side. Which steps run is decided by the tenant\'s config, not the script.' },
    ]},
    ru: { title: "Демо одной командой", desc: "./demo -up запускает YourBrand, остальных четырёх клиентов и консоль, с демо-данными.", videoLabel: "Демо", slides: [
      { label: "Запуск", longDesc: "При первом запуске ./demo создаёт все .env-файлы с настоящими случайными секретами, запускает общую инфраструктуру, YourBrand, остальных четырёх клиентов и консоль и ждёт, пока ответит каждый бэкенд. При каждом запуске демо сбрасывается в исходное состояние, с 45 демо-пользователями." },
      { label: "Витрина", longDesc: "Скрипт Playwright проходит один и тот же сценарий у каждого клиента (вход, согласие, панель, чат, Discover, Hidden Zone, настройки) и раскладывает скриншоты и видео рядом. Какие шаги выполняются, решает конфигурация клиента, а не скрипт." },
    ]},
    ja: { title: "ワンコマンドデモ", desc: "./demo -upでYourBrand、他の4テナント、コンソールをデモデータ付きで起動。", videoLabel: "デモ", slides: [
      { label: "起動", longDesc: "初回、./demoは本物のランダムなシークレットで全.envファイルを生成し、共有インフラ、YourBrand、他の4テナント、コンソールを起動して、すべてのバックエンドが応答するまで待ちます。起動のたびにデモは45人のデモユーザーを含む初期状態に戻ります。" },
      { label: "ショーケース", longDesc: "Playwrightスクリプトが各テナントで同じ流れ(ログイン、同意、ダッシュボード、チャット、Discover、Hidden Zone、設定)を実行し、スクリーンショットと動画を並べます。どのステップを実行するかは、スクリプトではなくテナントの設定が決めます。" },
    ]},
  },
]

// ─── Dark features (12) ───────────────────────────────────────────────────────

export const DARK_FEATURES: FeatureDef[] = [
  {
    id: 'beef', icon: Swords, demoHref: '/demo/beef',
    de: { title: 'Beef Battles', desc: 'Live-öffentliche Fights, 15 min–48 h, Voting, 4 Mini-Spiele, Auto-Resolution.', videoLabel: 'Beef System' },
    en: { title: 'Beef Battles', desc: 'Live public fights, 15 min–48 h, voting, 4 mini-games, auto-resolution.', videoLabel: 'Beef system' },
    ru: { title: "Биф-баттлы", desc: "Публичные бои вживую, от 15 мин до 48 ч, голосование, 4 мини-игры, автоматический итог.", videoLabel: "Система бифов" },
    ja: { title: "ビーフバトル", desc: "公開ライブ対決、15分~48時間、投票、4つのミニゲーム、自動決着。", videoLabel: "ビーフシステム" },
  },
  {
    id: 'games', icon: Gamepad2,
    de: { title: 'Mini-Spiele', desc: 'Mastermind, Reaktion, Schere-Stein-Papier-Echse-Spock, Tic-Tac-Toe — jeder Zug serverseitig geprüft.', videoLabel: 'Mini-Spiele', slides: [
      { label: 'Spiele', longDesc: 'Ein Beef kann optional als Mini-Spiel ausgetragen werden: Mastermind, Reaktionstest, Schere-Stein-Papier-Echse-Spock oder Tic-Tac-Toe. Jedes Spiel ist ein eigener Handler hinter einer gemeinsamen Schnittstelle.' },
      { label: 'Fair Play', longDesc: 'Jeder Zug wird auf dem Server geprüft, der Spielstand unter Zeilensperre geändert. Eine Wahl lässt sich nicht nachträglich überschreiben, und die Antwort auf einen Zug verrät keinen Geheimcode; Zuschauer sehen eine geschwärzte Ansicht.' },
    ]},
    en: { title: 'Mini-games', desc: 'Mastermind, reaction, rock-paper-scissors-lizard-Spock, tic-tac-toe — every move checked on the server.', videoLabel: 'Mini-games', slides: [
      { label: 'Games', longDesc: 'A beef can optionally be fought as a mini-game: Mastermind, a reaction test, rock-paper-scissors-lizard-Spock or tic-tac-toe. Each game is its own handler behind a shared interface.' },
      { label: 'Fair play', longDesc: 'Every move is checked on the server and the game state changes under a row lock. A choice cannot be overwritten later, and the reply to a move never reveals a secret code; spectators see a redacted view.' },
    ]},
    ru: { title: "Мини-игры", desc: "Mastermind, реакция, камень-ножницы-бумага-ящерица-Спок, крестики-нолики; каждый ход проверяет сервер.", videoLabel: "Мини-игры", slides: [
      { label: "Игры", longDesc: "Биф можно по желанию провести как мини-игру: Mastermind, тест на реакцию, камень-ножницы-бумага-ящерица-Спок или крестики-нолики. Каждая игра это отдельный обработчик за общим интерфейсом." },
      { label: "Честная игра", longDesc: "Каждый ход проверяется на сервере, состояние игры меняется под блокировкой строки. Выбор нельзя переписать задним числом, а ответ на ход не раскрывает секретный код; зрители видят скрытую версию." },
    ]},
    ja: { title: "ミニゲーム", desc: "マスターマインド、反応テスト、じゃんけんトカゲスポック、三目並べ。すべての手をサーバーで検証。", videoLabel: "ミニゲーム", slides: [
      { label: "ゲーム", longDesc: "ビーフはオプションでミニゲームとして戦えます。マスターマインド、反応テスト、じゃんけんトカゲスポック、三目並べ。各ゲームは共通インターフェースの背後にある独立したハンドラーです。" },
      { label: "フェアプレー", longDesc: "すべての手をサーバーで検証し、ゲームの状態は行ロックのもとで変更します。選択は後から上書きできず、手への応答で秘密のコードが漏れることもありません。観戦者には伏せた表示が見えます。" },
    ]},
  },
  {
    id: 'coin', icon: Coins,
    de: { title: 'Coin-Economy', desc: 'Coins durch Engagement verdienen, Stripe Coin-Pakete kaufen.', videoLabel: 'Coin-System', slides: [
      { label: 'Balance', longDesc: 'Der aktuelle Coin-Stand ist jederzeit im Header sichtbar. Coins werden durch Engagement in der App verdient — Beefs, Voting, Aktivität.' },
      { label: 'Pakete', longDesc: 'Zusätzliche Coins können direkt über Stripe gekauft werden. Verschiedene Paketgrößen stehen zur Auswahl — einmalig, kein Abo nötig. Ein Freischalt-Code aus dem Shop kann ebenfalls Coins gutschreiben.' },
      { label: 'Rückbuchung', longDesc: 'Wird ein Kauf erstattet oder zurückgebucht, holt das System die gutgeschriebenen Coins zurück. Auf das eigene Beef zu wetten ist gesperrt.' },
    ]},
    en: { title: 'Coin Economy', desc: 'Earn via engagement, Stripe coin packages.', videoLabel: 'Coin system', slides: [
      { label: 'Balance', longDesc: 'The current coin balance is always visible in the header. Coins are earned through engagement in the app — beefs, voting, activity.' },
      { label: 'Packages', longDesc: 'Additional coins can be purchased directly via Stripe. Various package sizes are available — one-time, no subscription required. An unlock code from the shop can credit coins as well.' },
      { label: 'Clawback', longDesc: 'If a purchase is refunded or charged back, the system takes the credited coins back. Betting on your own beef is blocked.' },
    ]},
    ru: { title: "Экономика монет", desc: "Заработок за активность, пакеты монет через Stripe.", videoLabel: "Система монет", slides: [
      { label: "Баланс", longDesc: "Текущий баланс монет всегда виден в шапке. Монеты зарабатываются активностью в приложении: бифы, голосование, участие." },
      { label: "Пакеты", longDesc: "Дополнительные монеты можно купить прямо через Stripe. Есть пакеты разного размера: разовая покупка, без подписки. Монеты также может начислить код активации из магазина." },
      { label: "Возврат", longDesc: "Если покупку вернули или оспорили, система забирает начисленные монеты обратно. Ставить на собственный биф нельзя." },
    ]},
    ja: { title: "コイン経済", desc: "活動で獲得、Stripeのコインパッケージ。", videoLabel: "コインシステム", slides: [
      { label: "残高", longDesc: "現在のコイン残高は常にヘッダーに表示されます。コインはビーフ、投票、活動などアプリ内の参加で獲得します。" },
      { label: "パッケージ", longDesc: "追加のコインはStripeで直接購入できます。さまざまなサイズがあり、1回限りでサブスクリプションは不要です。ショップの解除コードでもコインを付与できます。" },
      { label: "取り戻し", longDesc: "購入が返金またはチャージバックされると、システムは付与したコインを取り戻します。自分のビーフに賭けることはできません。" },
    ]},
  },
  {
    id: 'badge', icon: Trophy,
    de: { title: 'Rewards & Badges', desc: 'Sieger/Verlierer-Badges, Tooth Chains, Highscore-Leaderboard.', videoLabel: 'Rewards', slides: [
      { label: 'Badges', longDesc: 'Badges sind ausschließlich im Hidden Mode sichtbar — auf dem öffentlichen Profil eines Nutzers. Sie zeigen vergangene Beef-Ergebnisse: Sieger-Badge, Verlierer-Badge, Tooth Chain.' },
      { label: 'Leaderboard', longDesc: 'Das Leaderboard zeigt die Nutzer mit den meisten Beef-Siegen. Nur im Hidden Mode zugänglich — ein stiller Wettbewerb unter denen die wissen wo sie suchen müssen.' },
    ]},
    en: { title: 'Rewards & Badges', desc: 'Winner/loser badges, tooth chains, highscore leaderboard.', videoLabel: 'Rewards', slides: [
      { label: 'Badges', longDesc: 'Badges are visible exclusively in Hidden Mode — on a user\'s public profile. They display past beef results: winner badge, loser badge, tooth chain.' },
      { label: 'Leaderboard', longDesc: 'The leaderboard shows users with the most beef wins. Only accessible in Hidden Mode — a silent competition among those who know where to look.' },
    ]},
    ru: { title: "Награды и значки", desc: "Значки победителя и проигравшего, цепочки зубов, таблица рекордов.", videoLabel: "Награды", slides: [
      { label: "Значки", longDesc: "Значки видны только в Hidden Mode, в публичном профиле пользователя. Они показывают прошлые итоги бифов: значок победителя, значок проигравшего, цепочку зубов." },
      { label: "Рейтинг", longDesc: "Рейтинг показывает пользователей с наибольшим числом побед в бифах. Доступен только в Hidden Mode: тихое соревнование среди тех, кто знает, где искать." },
    ]},
    ja: { title: "報酬とバッジ", desc: "勝者/敗者バッジ、歯のチェーン、ハイスコアランキング。", videoLabel: "報酬", slides: [
      { label: "バッジ", longDesc: "バッジはHidden Modeのユーザー公開プロフィールでのみ表示されます。過去のビーフの結果(勝者バッジ、敗者バッジ、歯のチェーン)を示します。" },
      { label: "ランキング", longDesc: "ビーフの勝利数が多いユーザーを表示します。Hidden Modeでのみ利用でき、場所を知る人だけの静かな競争です。" },
    ]},
  },
  {
    id: 'hidden', icon: Ghost,
    demoHref: '/demo/hidden-zone',
    de: { title: 'Hidden Zone', desc: '6× Klick-Einstieg, 5 rotierende Kultfilm-Passwörter.', videoLabel: 'Hidden Zone' },
    en: { title: 'Hidden Zone', desc: '6x click entry, 5 rotating cult film passwords.', videoLabel: 'Hidden zone' },
    ru: { title: "Hidden Zone", desc: "Вход через 6 кликов, 5 меняющихся паролей из культовых фильмов.", videoLabel: "Hidden Zone" },
    ja: { title: "Hidden Zone", desc: "6回クリックで入場、カルト映画のパスワード5種を日替わりで。", videoLabel: "Hidden Zone" },
  },
  {
    id: 'vote', icon: ChartBar,
    de: { title: 'Live-Voting', desc: 'Echtzeit WebSocket Vote-Updates, gewichtete Lotterie.', videoLabel: 'Voting-System', slides: [
      { label: 'Abstimmung', longDesc: 'Alle Nutzer in der Hidden Zone können während eines laufenden Beefs abstimmen — außer den beiden Beefenden selbst. Votes aktualisieren sich in Echtzeit per WebSocket, sichtbar für alle Beteiligten.' },
      { label: 'Lotterie', longDesc: 'Nach Beef-Ende fließen die Coins in eine gewichtete Lotterie. Wer auf den Gewinner gesetzt hat, wird proportional zum eigenen Einsatz ausgezahlt — Verlierer finanzieren die Gewinnerseite.' },
    ]},
    en: { title: 'Live Voting', desc: 'Real-time WebSocket vote updates, weighted lottery.', videoLabel: 'Voting system', slides: [
      { label: 'Voting', longDesc: 'All users in the Hidden Zone can vote during a running beef — except the two beefing users themselves. Votes update in real time via WebSocket, visible to all participants.' },
      { label: 'Lottery', longDesc: 'After the beef ends, coins flow into a weighted lottery. Those who voted for the winner are paid out proportionally to their stake — losers fund the winning side.' },
    ]},
    ru: { title: "Голосование вживую", desc: "Обновления голосов через WebSocket в реальном времени, взвешенная лотерея.", videoLabel: "Система голосования", slides: [
      { label: "Голосование", longDesc: "Во время бифа голосовать могут все в Hidden Zone, кроме двух участников. Голоса обновляются в реальном времени через WebSocket и видны всем." },
      { label: "Лотерея", longDesc: "После бифа монеты идут во взвешенную лотерею. Голосовавшие за победителя получают выплату пропорционально ставке, а проигравшие финансируют победившую сторону." },
    ]},
    ja: { title: "ライブ投票", desc: "WebSocketによるリアルタイムの投票更新、重み付き抽選。", videoLabel: "投票システム", slides: [
      { label: "投票", longDesc: "ビーフの最中は、対戦中の2人を除きHidden Zoneの全員が投票できます。票はWebSocketでリアルタイムに更新され、全員に見えます。" },
      { label: "抽選", longDesc: "ビーフの終了後、コインは重み付き抽選に入ります。勝者に投票した人には賭け金に応じて支払われ、敗者側が勝者側の資金になります。" },
    ]},
  },
  {
    id: 'exile', icon: Ban,
    de: { title: 'Exile-Mechanik', desc: '24h Cooldown, Auto-Chicken Cron, KO-Erkennung.', videoLabel: 'Exile-System', slides: [
      { label: 'Exile-Status', longDesc: 'Nach einem Beef tritt automatisch ein Exile-Cooldown von 24 Stunden ein — sichtbar auf dem öffentlichen Profil des Nutzers.' },
      { label: 'Beenden', longDesc: 'Nutzer können ihr Exile aktiv beenden — per Klick im eigenen Profil, oder indem sie einen neuen Beef starten. Das Exile schützt vor unmittelbaren Rematches und gibt Abstand.' },
    ]},
    en: { title: 'Exile Mechanic', desc: '24h cooldown, auto-chicken cron, KO detection.', videoLabel: 'Exile system', slides: [
      { label: 'Exile status', longDesc: 'After a beef, a 24-hour exile cooldown is automatically triggered — visible on the user\'s public profile.' },
      { label: 'End exile', longDesc: 'Users can actively end their exile — by clicking in their own profile, or by starting a new beef. Exile protects against immediate rematches and provides distance.' },
    ]},
    ru: { title: "Механика изгнания", desc: "Перерыв 24 ч, авто-cron «трус», определение нокаута.", videoLabel: "Система изгнания", slides: [
      { label: "Статус изгнания", longDesc: "После бифа автоматически начинается перерыв-изгнание на 24 часа. Он виден в публичном профиле пользователя." },
      { label: "Конец изгнания", longDesc: "Изгнание можно закончить самому: кликом в своём профиле или начав новый биф. Изгнание защищает от немедленных реваншей и даёт дистанцию." },
    ]},
    ja: { title: "追放の仕組み", desc: "24時間のクールダウン、自動チキン判定cron、KO検出。", videoLabel: "追放システム", slides: [
      { label: "追放ステータス", longDesc: "ビーフの後、24時間の追放クールダウンが自動で始まり、ユーザーの公開プロフィールに表示されます。" },
      { label: "追放の終了", longDesc: "ユーザーは自分のプロフィールでのクリックか、新しいビーフの開始で追放を終えられます。追放は即時の再戦を防ぎ、距離を置かせます。" },
    ]},
  },
  {
    id: 'dist', icon: Shuffle,
    de: { title: 'Coin-Verteilung', desc: 'Gewichtete Lotterie beim Beef-Close, Verlierer finanzieren Gewinner. Aufteilung in den Admin-Einstellungen.', videoLabel: 'Coin-Verteilung', slides: [
      { label: 'Verteilung', longDesc: 'Nach Abschluss eines Beefs wird der Topf verteilt, alles in einer Transaktion. Standard: 10 % an die Plattform, 30 % an den Sieger, 60 % an alle, die richtig gewettet haben — in Portionen von 5 % des Topfs, höchstens 20 % pro Person. Jeder dieser Werte ist eine Systemeinstellung und im Admin änderbar.' },
    ]},
    en: { title: 'Coin Distribution', desc: 'Weighted lottery on beef close, losers fund winners. Split set in the admin settings.', videoLabel: 'Coin distribution', slides: [
      { label: 'Distribution', longDesc: 'When a beef closes, the pot is paid out in a single transaction. Default: 10 % to the platform, 30 % to the winner, 60 % to everyone who bet right — in chunks of 5 % of the pot, at most 20 % per person. Each of these values is a system setting and can be changed in the admin.' },
    ]},
    ru: { title: "Распределение монет", desc: "Взвешенная лотерея при закрытии бифа, проигравшие финансируют победителей. Доли задаются в настройках админки.", videoLabel: "Распределение монет", slides: [
      { label: "Распределение", longDesc: "После закрытия бифа банк распределяется одной транзакцией. По умолчанию: 10 % платформе, 30 % победителю, 60 % всем, кто поставил верно, порциями по 5 % банка, не более 20 % на человека. Каждое из этих значений это системная настройка, её можно изменить в админке." },
    ]},
    ja: { title: "コイン配分", desc: "ビーフ終了時の重み付き抽選で、敗者が勝者の資金に。配分は管理設定で変更可能。", videoLabel: "コイン配分", slides: [
      { label: "配分", longDesc: "ビーフが終わると、賭け金は1つのトランザクションで分配されます。初期値は、プラットフォーム10%、勝者30%、正しく賭けた人たちに60%。60%は賭け金の5%ずつに分けて配られ、1人あたり最大20%です。どの値もシステム設定で、管理画面から変更できます。" },
    ]},
  },
  {
    id: 'mono', icon: Banknote,
    de: { title: 'Monetarisierungs-Loop', desc: 'Engagement → Coins → Pakete → Recurring Revenue.', videoLabel: 'Monetarisierung', slides: [
      { label: 'Loop', longDesc: 'Der Monetarisierungs-Loop ist geschlossen: Engagement erzeugt Coin-Bedarf, Coin-Bedarf treibt Käufe, Käufe generieren Recurring Revenue. Plattformbetreiber definieren den Split selbst — flexibel pro Deployment konfigurierbar.' },
    ]},
    en: { title: 'Monetization Loop', desc: 'Engagement → coins → packages → recurring revenue.', videoLabel: 'Monetization', slides: [
      { label: 'Loop', longDesc: 'The monetisation loop is closed: engagement creates coin demand, coin demand drives purchases, purchases generate recurring revenue. Platform operators define the split themselves — flexibly configurable per deployment.' },
    ]},
    ru: { title: "Цикл монетизации", desc: "Активность → монеты → пакеты → регулярный доход.", videoLabel: "Монетизация", slides: [
      { label: "Цикл", longDesc: "Цикл монетизации замкнут: активность создаёт спрос на монеты, спрос ведёт к покупкам, покупки дают регулярный доход. Долю оператор платформы задаёт сам, гибко для каждого развёртывания." },
    ]},
    ja: { title: "収益化ループ", desc: "活動 → コイン → パッケージ → 継続収益。", videoLabel: "収益化", slides: [
      { label: "ループ", longDesc: "収益化ループは閉じています。活動がコイン需要を生み、需要が購入を促し、購入が継続収益を生みます。配分はプラットフォーム運営者が決め、デプロイごとに柔軟に設定できます。" },
    ]},
  },
  {
    id: 'spectate', icon: Eye,
    de: { title: 'Zuschauen & Kommentieren', desc: 'Laufende Beefs öffentlich in der Hidden Zone, Kommentare, Spielstand für Zuschauer geschwärzt.', videoLabel: 'Zuschauer', slides: [
      { label: 'Zuschauen', longDesc: 'Alle in der Hidden Zone sehen die laufenden Beefs und können kommentieren (bis 500 Zeichen). Nach dem Ende bleibt das Kommentarfenster noch 5 Minuten offen. Den Spielstand eines Mini-Spiels sehen Zuschauer geschwärzt, damit niemand vorsagen kann.' },
    ]},
    en: { title: 'Watch & Comment', desc: 'Running beefs are public in the Hidden Zone, comments, game state redacted for spectators.', videoLabel: 'Spectators', slides: [
      { label: 'Watching', longDesc: 'Everyone in the Hidden Zone sees the running beefs and can comment (up to 500 characters). After the end the comment window stays open for 5 more minutes. Spectators see a mini-game\'s state redacted, so nobody can whisper the answer.' },
    ]},
    ru: { title: "Смотреть и комментировать", desc: "Идущие бифы открыты в Hidden Zone, комментарии, зрители видят состояние игры скрытым.", videoLabel: "Зрители", slides: [
      { label: "Просмотр", longDesc: "Все в Hidden Zone видят идущие бифы и могут комментировать (до 500 символов). После окончания окно комментариев открыто ещё 5 минут. Состояние мини-игры зрители видят скрытым, чтобы никто не мог подсказать." },
    ]},
    ja: { title: "観戦とコメント", desc: "進行中のビーフはHidden Zoneで公開、コメント可能、観戦者にはゲームの状態を伏せて表示。", videoLabel: "観戦者", slides: [
      { label: "観戦", longDesc: "Hidden Zoneの全員が進行中のビーフを見てコメントできます(500文字まで)。終了後もコメント欄はさらに5分開いています。ミニゲームの状態は観戦者には伏せて表示され、誰も答えを教えられません。" },
    ]},
  },
  {
    id: 'theme', icon: Palette,
    de: { title: 'Live-Theme-Editor', desc: 'Wer einmal in der Hidden Zone war, bekommt in der Sidebar ein Farb-Panel für alle Theme-Tokens.', videoLabel: 'Theme-Editor', slides: [
      { label: 'Farben', longDesc: 'Nach dem ersten Betreten der Hidden Zone erscheint in der Sidebar ein Farb-Panel. Jeder Theme-Token — Hintergrund, Flächen, Akzent — lässt sich live ändern; die ganze App folgt sofort, weil alle Farben CSS Custom Properties sind.' },
    ]},
    en: { title: 'Live Theme Editor', desc: 'Once you have been in the Hidden Zone, the sidebar gets a colour panel for every theme token.', videoLabel: 'Theme editor', slides: [
      { label: 'Colours', longDesc: 'After entering the Hidden Zone for the first time, a colour panel appears in the sidebar. Every theme token — background, surfaces, accent — can be changed live; the whole app follows at once, because every colour is a CSS custom property.' },
    ]},
    ru: { title: "Живой редактор темы", desc: "Кто хоть раз был в Hidden Zone, получает в боковой панели палитру для всех токенов темы.", videoLabel: "Редактор темы", slides: [
      { label: "Цвета", longDesc: "После первого входа в Hidden Zone в боковой панели появляется палитра. Каждый токен темы (фон, поверхности, акцент) меняется вживую, и всё приложение сразу следует за ним, потому что все цвета это CSS custom properties." },
    ]},
    ja: { title: "ライブテーマエディター", desc: "一度Hidden Zoneに入ると、サイドバーに全テーマトークン用のカラーパネルが現れます。", videoLabel: "テーマエディター", slides: [
      { label: "色", longDesc: "初めてHidden Zoneに入ると、サイドバーにカラーパネルが表示されます。背景、面、アクセントなど各テーマトークンをライブで変更でき、すべての色がCSSカスタムプロパティなのでアプリ全体がすぐに追従します。" },
    ]},
  },
  {
    id: 'leet', icon: Terminal,
    de: { title: 'Leet als Sprache', desc: 'L33t ist eine vollwertige App-Sprache neben acht anderen — Underground nutzt sie sogar für Menünamen.', videoLabel: 'Leet', slides: [
      { label: 'Sprachen', longDesc: 'Die App spricht Deutsch, Englisch, Französisch, Spanisch, Italienisch, Russisch, Japanisch, Leichte Sprache und Leet. Welche davon ein Mandant anbietet, steht in seiner tenant.json. Der Mandant Underground benennt seine Menüpunkte auch auf Leet, z. B. „L31TST4ND“.' },
    ]},
    en: { title: 'Leet as a Language', desc: 'L33t is a full app language next to the others — Underground even uses it for menu names.', videoLabel: 'Leet', slides: [
      { label: 'Languages', longDesc: 'The app speaks German, English, French, Spanish, Italian, Russian, Japanese, German easy language and leet. Which of them a tenant offers is set in its tenant.json. The Underground tenant names its menu items in leet too, e.g. "L31TST4ND".' },
    ]},
    ru: { title: "Leet как язык", desc: "L33t это полноценный язык приложения наравне с другими; Underground даже называет на нём пункты меню.", videoLabel: "Leet", slides: [
      { label: "Языки", longDesc: "Приложение говорит на немецком, английском, французском, испанском, итальянском, русском, японском, простом немецком и leet. Какие из них предлагает клиент, указано в его tenant.json. Клиент Underground называет пункты меню и на leet, например «L31TST4ND»." },
    ]},
    ja: { title: "言語としてのLeet", desc: "L33tは他の言語と並ぶ正式なアプリ言語。Undergroundはメニュー名にも使っています。", videoLabel: "Leet", slides: [
      { label: "言語", longDesc: "アプリはドイツ語、英語、フランス語、スペイン語、イタリア語、ロシア語、日本語、やさしいドイツ語、Leetに対応しています。どれを提供するかは各テナントのtenant.jsonで決まります。テナントUndergroundはメニュー項目もLeetで名付けています(例: 「L31TST4ND」)。" },
    ]},
  },
]

// ─── Tiers ───────────────────────────────────────────────────────────────────
// Mirrors TIER_MODULES in backend/src/common/tenant/tenant.types.ts: Core and
// Connect start with the same modules, Premium adds matching and the hidden
// zone. Board, caretaking, organisations and shop are in no tier by default —
// a tenant switches them on in tenant.json.

export const TIERS: TierDef[] = [
  {
    key: 'core', icon: Layers,
    light: {
      de: { title: 'Core', desc: 'Alles für den Produktivstart', items: ['Basis, immer an: Auth, Profil, Medien, Moderation, Admin, DSGVO, Benachrichtigungen, Support', 'Echtzeit-Chat & Kontaktanfragen', 'Stripe-Abos', 'Zuschaltbar: Schwarzes Brett, Betreuung, Organisationen, Shop', 'Beispiel: KiezConnect (+ Schwarzes Brett)'] },
      en: { title: 'Core', desc: 'Everything to launch in production', items: ['Base, always on: auth, profile, media, moderation, admin, GDPR, notifications, support', 'Real-time chat & contact requests', 'Stripe subscriptions', 'Can be added: notice board, caretaking, organisations, shop', 'Example: KiezConnect (+ notice board)'] },
      ru: { title: "Core", desc: "Всё для запуска в продакшен", items: ["База, всегда включена: авторизация, профиль, медиа, модерация, админка, GDPR, уведомления, поддержка", "Чат и запросы на контакт в реальном времени", "Подписки Stripe", "Подключаются: доска объявлений, опека, организации, магазин", "Пример: KiezConnect (+ доска объявлений)"] },
      ja: { title: "Core", desc: "本番開始に必要なものすべて", items: ["常に有効な基盤: 認証、プロフィール、メディア、モデレーション、管理、GDPR、通知、サポート", "リアルタイムチャットと連絡リクエスト", "Stripeサブスクリプション", "追加可能: 掲示板、ケア、組織、ショップ", "例: KiezConnect(+ 掲示板)"] },
    },
    dark: {
      de: { title: 'Core', desc: 'Hidden Zone nicht im Standard', items: ['Hidden-Modul per tenant.json zuschaltbar', 'Abgeschaltet antworten alle Hidden-Routen mit 404'] },
      en: { title: 'Core', desc: 'Hidden zone not included by default', items: ['Hidden module can be switched on in tenant.json', 'Switched off, every hidden route answers 404'] },
      ru: { title: "Core", desc: "Hidden Zone не входит по умолчанию", items: ["Модуль Hidden включается в tenant.json", "Когда он выключен, все его маршруты отвечают 404"] },
      ja: { title: "Core", desc: "Hidden Zoneは標準では含まれません", items: ["Hiddenモジュールはtenant.jsonで有効化できます", "無効のとき、Hiddenのルートはすべて404を返します"] },
    },
  },
  {
    key: 'connect', icon: Zap,
    light: {
      de: { title: 'Connect', desc: 'Für Träger und betreute Communities', items: ['Alles aus Core', 'Gleiche Standardmodule wie Core', 'Gedacht für Träger: Betreuung und Organisationen dazuschalten', 'Beispiel: Miteinander (+ Betreuung, + Organisationen, ohne Bezahlung, Leichte Sprache)'] },
      en: { title: 'Connect', desc: 'For care providers and supported communities', items: ['Everything in Core', 'Same default modules as Core', 'Meant for care providers: add caretaking and organisations', 'Example: Miteinander (+ caretaking, + organisations, without payments, easy language)'] },
      ru: { title: "Connect", desc: "Для учреждений и сообществ с опекой", items: ["Всё из Core", "Те же модули по умолчанию, что и в Core", "Для учреждений: подключить опеку и организации", "Пример: Miteinander (+ опека, + организации, без платежей, простой язык)"] },
      ja: { title: "Connect", desc: "運営団体と支援が必要なコミュニティ向け", items: ["Coreのすべて", "標準モジュールはCoreと同じ", "運営団体向け: ケアと組織を追加", "例: Miteinander(+ ケア、+ 組織、決済なし、やさしい言葉)"] },
    },
    dark: {
      de: { title: 'Connect', desc: 'Hidden Zone nicht im Standard', items: ['Alles aus Core', 'Hidden-Modul per tenant.json zuschaltbar'] },
      en: { title: 'Connect', desc: 'Hidden zone not included by default', items: ['Everything in Core', 'Hidden module can be switched on in tenant.json'] },
      ru: { title: "Connect", desc: "Hidden Zone не входит по умолчанию", items: ["Всё из Core", "Модуль Hidden включается в tenant.json"] },
      ja: { title: "Connect", desc: "Hidden Zoneは標準では含まれません", items: ["Coreのすべて", "Hiddenモジュールはtenant.jsonで有効化できます"] },
    },
  },
  {
    key: 'premium', icon: Star,
    light: {
      de: { title: 'Premium', desc: 'Vollausstattung', items: ['Alles aus Connect', 'Matching & Discover (PostGIS-Umkreis, Score)', 'Hidden Zone im Standard', 'Beispiele: YourBrand, Underground; Campus Match ohne Hidden Zone'] },
      en: { title: 'Premium', desc: 'The full suite', items: ['Everything in Connect', 'Matching & discover (PostGIS radius, score)', 'Hidden zone included', 'Examples: YourBrand, Underground; Campus Match without the hidden zone'] },
      ru: { title: "Premium", desc: "Полный набор", items: ["Всё из Connect", "Подбор и Discover (радиус PostGIS, оценка)", "Hidden Zone включена", "Примеры: YourBrand, Underground; Campus Match без Hidden Zone"] },
      ja: { title: "Premium", desc: "フルスイート", items: ["Connectのすべて", "マッチングとDiscover(PostGISの半径、スコア)", "Hidden Zoneを標準搭載", "例: YourBrand、Underground。Campus MatchはHidden Zoneなし"] },
    },
    dark: {
      de: { title: 'Premium', desc: 'Die ganze Hidden Zone', items: ['Alles aus Connect', 'Beef Battles mit 4 Mini-Spielen', 'Live-Voting & Wetten mit Coins', 'Coin-Economy, Tooth Chains, Badges', 'Highscore-Leaderboard & Exile (24 h)', 'Hidden Zone (Kultfilm-Passwörter)'] },
      en: { title: 'Premium', desc: 'The whole hidden zone', items: ['Everything in Connect', 'Beef battles with 4 mini-games', 'Live voting & betting with coins', 'Coin economy, tooth chains, badges', 'Highscore leaderboard & exile (24 h)', 'Hidden zone entry (film passwords)'] },
      ru: { title: "Premium", desc: "Вся Hidden Zone", items: ["Всё из Connect", "Биф-баттлы с 4 мини-играми", "Голосование и ставки монетами вживую", "Экономика монет, цепочки зубов, значки", "Таблица рекордов и изгнание (24 ч)", "Вход в Hidden Zone (пароли из фильмов)"] },
      ja: { title: "Premium", desc: "Hidden Zoneのすべて", items: ["Connectのすべて", "4つのミニゲーム付きビーフバトル", "コインでのライブ投票と賭け", "コイン経済、歯のチェーン、バッジ", "ハイスコアランキングと追放(24時間)", "Hidden Zone入場(映画パスワード)"] },
    },
  },
]

// ─── Tenants (tenants/*/tenant.json) ─────────────────────────────────────────

export type ModuleId = 'chat' | 'matching' | 'payments' | 'hidden' | 'board' | 'caretaker' | 'orgs' | 'shop'

export const MODULE_LABELS: Record<ModuleId, Record<UiLang, string>> = {
  chat:      { de: 'Chat', en: 'Chat', ru: 'Чат', ja: 'チャット' },
  matching:  { de: 'Matching', en: 'Matching', ru: 'Подбор', ja: 'マッチング' },
  payments:  { de: 'Bezahlung', en: 'Payments', ru: 'Платежи', ja: '決済' },
  hidden:    { de: 'Hidden Zone', en: 'Hidden Zone', ru: 'Hidden Zone', ja: 'Hidden Zone' },
  board:     { de: 'Schwarzes Brett', en: 'Notice board', ru: 'Доска объявлений', ja: '掲示板' },
  caretaker: { de: 'Betreuung', en: 'Caretaking', ru: 'Опека', ja: 'ケア' },
  orgs:      { de: 'Organisationen', en: 'Organisations', ru: 'Организации', ja: '組織' },
  shop:      { de: 'Shop', en: 'Shop', ru: 'Магазин', ja: 'ショップ' },
}

export const MODULE_ORDER: ModuleId[] = ['chat', 'matching', 'payments', 'hidden', 'board', 'caretaker', 'orgs', 'shop']

export interface TenantDef {
  slug: string
  name: string
  tier: TierKey
  /** resolved: tier defaults + overrides from tenant.json */
  modules: ModuleId[]
  /** --color-primary-fixed-dim of the tenant, light and dark */
  color: { light: string; dark: string }
  layout: string
  langs: string
}

export const TENANTS: TenantDef[] = [
  { slug: 'default', name: 'YourBrand', tier: 'premium', modules: ['chat', 'matching', 'payments', 'hidden'],
    color: { light: '#C2188E', dark: '#FF5FC8' }, layout: 'sidebar · jakarta', langs: 'de en fr es it ru ja de_easy leet' },
  { slug: 'campus-match', name: 'Campus Match', tier: 'premium', modules: ['chat', 'matching', 'payments'],
    color: { light: '#C2255C', dark: '#F0568C' }, layout: 'topbar · bricolage', langs: 'de en' },
  { slug: 'underground', name: 'Underground', tier: 'premium', modules: ['chat', 'matching', 'payments', 'hidden'],
    color: { light: '#8A6400', dark: '#FFC400' }, layout: 'line-map · bigshoulders', langs: 'de en leet' },
  { slug: 'kiez', name: 'KiezConnect', tier: 'core', modules: ['chat', 'payments', 'board'],
    color: { light: '#C2410C', dark: '#F0743F' }, layout: 'topbar · archivo', langs: 'de en de_easy' },
  { slug: 'miteinander', name: 'Miteinander', tier: 'connect', modules: ['chat', 'caretaker', 'orgs'],
    color: { light: '#1C4FB0', dark: '#8DB4FF' }, layout: 'wide-sidebar · atkinson · assist', langs: 'de_easy de' },
]

export const TENANT_SECTION: Record<UiLang, {
  nav: string; heading: string; sub: string; tier: string; layout: string; langs: string
  facts: { value: string; label: string }[]
}> = {
  de: {
    nav: 'Mandanten',
    heading: 'Fünf Plattformen aus einem Image',
    sub: 'Jeder Mandant ist eine tenant.json: Marke, Farben, Layout, Sprachen, Tier und Module. Eigene Datenbank, eigener Bucket, eigener Redis-Präfix — eine neue Plattform ist eine Datei und ein Befehl.',
    tier: 'Tier', layout: 'Layout', langs: 'Sprachen',
    facts: [
      { value: '198', label: 'HTTP-Routen' },
      { value: '8', label: 'zuschaltbare Module' },
      { value: '5', label: 'Mandanten' },
      { value: '9', label: 'App-Sprachen' },
    ],
  },
  en: {
    nav: 'Tenants',
    heading: 'Five platforms from one image',
    sub: 'Every tenant is a tenant.json: brand, colours, layout, languages, tier and modules. Own database, own bucket, own Redis prefix — a new platform is one file and one command.',
    tier: 'Tier', layout: 'Layout', langs: 'Languages',
    facts: [
      { value: '198', label: 'HTTP routes' },
      { value: '8', label: 'switchable modules' },
      { value: '5', label: 'tenants' },
      { value: '9', label: 'app languages' },
    ],
  },
  ru: {
    nav: 'Клиенты',
    heading: 'Пять платформ из одного образа',
    sub: 'Каждый клиент это tenant.json: бренд, цвета, макет, языки, тариф и модули. Своя база, свой бакет, свой префикс Redis; новая платформа это один файл и одна команда.',
    tier: 'Тариф', layout: 'Макет', langs: 'Языки',
    facts: [
      { value: '198', label: 'HTTP-маршрутов' },
      { value: '8', label: 'подключаемых модулей' },
      { value: '5', label: 'клиентов' },
      { value: '9', label: 'языков приложения' },
    ],
  },
  ja: {
    nav: 'テナント',
    heading: '1つのイメージから5つのプラットフォーム',
    sub: '各テナントは1つのtenant.jsonです: ブランド、色、レイアウト、言語、ティア、モジュール。専用のデータベース、バケット、Redisプレフィックス。新しいプラットフォームはファイル1つとコマンド1つです。',
    tier: 'ティア', layout: 'レイアウト', langs: '言語',
    facts: [
      { value: '198', label: 'HTTPルート' },
      { value: '8', label: '切り替え可能なモジュール' },
      { value: '5', label: 'テナント' },
      { value: '9', label: 'アプリの言語' },
    ],
  },
}

// ─── Tech rows ───────────────────────────────────────────────────────────────

export const TECH_ROWS = {
  de: [
    { label: 'Architektur',        value: 'NestJS 11 · Next.js 16.4.6 · React 19 · PostgreSQL 16 + PostGIS 3.4 · TypeORM · Redis · BullMQ-Worker als eigener Prozess · S3/MinIO' },
    { label: 'Umfang',             value: '198 HTTP-Routen · 2 Socket.io-Gateways (Chat, Beef) · nummerierte SQL-Migrationen auf einer Baseline' },
    { label: 'Sicherheit',         value: 'AES-256-GCM-Feldverschlüsselung · bcrypt in eigenem Thread-Pool · JWT 15 min + HttpOnly-Refresh 30 Tage mit Rotation · Rolle aus der DB · CSP mit Nonce · Row-Level Security' },
    { label: 'Deployment',         value: 'Docker Compose · ein Stack pro Mandant — eigene Datenbank, Bucket und Redis-Präfix (Silo-Modell) · scripts/tenant.sh · ./demo' },
    { label: 'Module',             value: 'tenant.json beim Start gegen ein Schema geprüft · FeatureGuard: abgeschaltetes Modul → 404 · Module reden über EventEmitter2 und einen Broker' },
    { label: 'APIs',               value: 'REST + WebSocket (Socket.io, Redis-Adapter) · Stripe Embedded Checkout + Webhooks' },
    { label: 'DSGVO-Infrastruktur',value: 'pseudonymize_user() DB-Funktion · täglicher Cronjob (nach 30 Tagen) · consent_logs · Art.-9-Trigger · Art.15-Export als PDF per Mail' },
    { label: 'Hidden Engine',      value: 'Beef / Coin / Teeth / Badge System · 4 Mini-Spiele · WebSocket HiddenBeefGateway' },
    { label: 'Lasttest',           value: 'k6, realistischer Mix mit offenem WebSocket je User · 22.500 gleichzeitige User bestanden, vorher 7.000 (01.12.2026) · API p95 20 ms bei 10.000 · 15-min-Dauertest mit 18.000 ohne Fehler · Last und App auf einem Rechner' },
    { label: 'Lizenzierung',       value: 'Core / Connect / Premium — Tier-Standardwerte, Module pro Mandant in tenant.json überschreibbar' },
  ],
  en: [
    { label: 'Architecture',       value: 'NestJS 11 · Next.js 16.4.6 · React 19 · PostgreSQL 16 + PostGIS 3.4 · TypeORM · Redis · BullMQ worker as its own process · S3/MinIO' },
    { label: 'Scope',              value: '198 HTTP routes · 2 Socket.io gateways (chat, beef) · numbered SQL migrations on one baseline' },
    { label: 'Security',           value: 'AES-256-GCM field encryption · bcrypt in its own thread pool · JWT 15 min + HttpOnly refresh 30 days with rotation · role from the DB · CSP with nonce · row-level security' },
    { label: 'Deployment',         value: 'Docker Compose · one stack per tenant — own database, bucket and Redis prefix (silo model) · scripts/tenant.sh · ./demo' },
    { label: 'Modules',            value: 'tenant.json validated against a schema at start · FeatureGuard: module off → 404 · modules talk via EventEmitter2 and a broker' },
    { label: 'APIs',               value: 'REST + WebSocket (Socket.io, Redis adapter) · Stripe Embedded Checkout + webhooks' },
    { label: 'GDPR infrastructure',value: 'pseudonymize_user() DB function · daily cronjob (after 30 days) · consent_logs · Art. 9 trigger · Art.15 export as PDF by mail' },
    { label: 'Hidden engine',      value: 'Beef / Coin / Teeth / Badge system · 4 mini-games · WebSocket HiddenBeefGateway' },
    { label: 'Load testing',       value: 'k6, realistic mix with an open WebSocket per user · 22,500 concurrent users passed, 7,000 before (2026-12-01) · API p95 20 ms at 10,000 · 15-min soak test with 18,000 and no errors · load and app on one machine' },
    { label: 'Licensing',          value: 'Core / Connect / Premium — tier defaults, modules overridable per tenant in tenant.json' },
  ],
  ru: [
    { label: "Архитектура", value: "NestJS 11 · Next.js 16.4.6 · React 19 · PostgreSQL 16 + PostGIS 3.4 · TypeORM · Redis · BullMQ-воркер отдельным процессом · S3/MinIO" },
    { label: "Объём", value: "198 HTTP-маршрутов · 2 шлюза Socket.io (чат, биф) · пронумерованные SQL-миграции на одной базовой схеме" },
    { label: "Безопасность", value: "Шифрование полей AES-256-GCM · bcrypt в отдельном пуле потоков · JWT 15 мин + HttpOnly refresh 30 дней с ротацией · роль из БД · CSP с nonce · Row-Level Security" },
    { label: "Развёртывание", value: "Docker Compose · один стек на клиента: своя база, бакет и префикс Redis (silo-модель) · scripts/tenant.sh · ./demo" },
    { label: "Модули", value: "tenant.json проверяется по схеме при старте · FeatureGuard: модуль выключен → 404 · модули общаются через EventEmitter2 и брокер" },
    { label: "API", value: "REST + WebSocket (Socket.io, Redis-адаптер) · Stripe Embedded Checkout + вебхуки" },
    { label: "Инфраструктура GDPR", value: "Функция БД pseudonymize_user() · ежедневный cron (через 30 дней) · consent_logs · триггер ст. 9 · экспорт по ст. 15 в PDF по почте" },
    { label: "Hidden Engine", value: "Система Beef / Coin / Teeth / Badge · 4 мини-игры · WebSocket HiddenBeefGateway" },
    { label: "Нагрузочный тест", value: "k6, реалистичный микс с открытым WebSocket на пользователя · 22 500 одновременных пользователей, раньше 7 000 (01.12.2026) · API p95 20 мс при 10 000 · 15-минутный тест с 18 000 без ошибок · нагрузка и приложение на одной машине" },
    { label: "Лицензирование", value: "Core / Connect / Premium: значения по умолчанию по тарифу, модули переопределяются для клиента в tenant.json" },
  ],
  ja: [
    { label: "アーキテクチャ", value: "NestJS 11 · Next.js 16.4.6 · React 19 · PostgreSQL 16 + PostGIS 3.4 · TypeORM · Redis · 独立プロセスのBullMQワーカー · S3/MinIO" },
    { label: "規模", value: "HTTPルート198 · Socket.ioゲートウェイ2(チャット、ビーフ) · 1つのベースライン上の連番SQLマイグレーション" },
    { label: "セキュリティ", value: "AES-256-GCMフィールド暗号化 · 専用スレッドプールのbcrypt · JWT 15分 + HttpOnlyリフレッシュ30日(ローテーション) · ロールはDBから · nonce付きCSP · 行レベルセキュリティ" },
    { label: "デプロイ", value: "Docker Compose · テナントごとに1スタック:専用のDB、バケット、Redisプレフィックス(サイロ方式) · scripts/tenant.sh · ./demo" },
    { label: "モジュール", value: "起動時にtenant.jsonをスキーマで検証 · FeatureGuard: 無効なモジュール → 404 · モジュール間はEventEmitter2とブローカーで通信" },
    { label: "API", value: "REST + WebSocket (Socket.io、Redisアダプター) · Stripe埋め込みチェックアウト + Webhook" },
    { label: "GDPR基盤", value: "DB関数pseudonymize_user() · 毎日のcronジョブ(30日後) · consent_logs · 第9条トリガー · 第15条エクスポートをPDFでメール送付" },
    { label: "Hidden Engine", value: "Beef / Coin / Teeth / Badgeシステム · ミニゲーム4種 · WebSocket HiddenBeefGateway" },
    { label: "負荷テスト", value: "k6、ユーザーごとにWebSocketを開いた現実的なミックス · 同時接続22,500ユーザー合格、改善前7,000(2026-12-01) · 10,000時のAPI p95 20 ms · 18,000で15分の耐久テスト、エラーなし · 負荷とアプリは同じマシン" },
    { label: "ライセンス", value: "Core / Connect / Premium:ティアの初期値、モジュールはテナントごとにtenant.jsonで上書き可能" },
  ],
}

// ─── Performance (load test 2026-12-01) ─────────────────────────────────────
// Every number comes from docs/perf/2026-12-01-lasttest-gleichzeitige-user.md
// (k6 realistic-mix, before d5c628f vs. after perf/scale-10k, now on main).

export const PERF_STAGES: { users: number; p95: number; err: number; pass: boolean }[] = [
  { users: 5000,  p95: 15,  err: 0,    pass: true },
  { users: 10000, p95: 20,  err: 0,    pass: true },
  { users: 15000, p95: 18,  err: 0,    pass: true },
  { users: 20000, p95: 36,  err: 0,    pass: true },
  { users: 22500, p95: 147, err: 0.09, pass: true },
  { users: 25000, p95: 506, err: 1.17, pass: false },
]

export const PERF_SCALE = { before: 7000, beforeFail: 8000, after: 22500, afterFail: 25000, goal: 10000 }

export const PERF_SECTION: Record<UiLang, {
  nav: string; badge: string; heading: string; sub: string
  kpis: { value: string; label: string; note: string }[]
  barsHeading: string; before: string; after: string; goal: string; failedAt: string
  tableHeading: string; colUsers: string; colP95: string; colErr: string; passed: string; failed: string
  how: string; caveats: string
}> = {
  de: {
    nav: 'Performance',
    badge: 'Gemessen, nicht geschätzt · Lasttest 01.12.2026',
    heading: '22.500 gleichzeitige User auf einem Laptop',
    sub: 'App, Datenbank und Lastgenerator laufen auf einem Ryzen-7-Laptop (8 Kerne). Jeder simulierte User ist eingeloggt und hält eine WebSocket-Verbindung offen: 80 % schauen nur zu, 20 % wischen, chatten und klicken.',
    kpis: [
      { value: '3,2×',    label: 'mehr gleichzeitige User', note: '7.000 → 22.500' },
      { value: '20 ms',   label: 'API p95 bei 10.000 Usern', note: 'Budget 500 ms · 0 % Fehler' },
      { value: '0',       label: 'verlorene Sockets im Dauertest', note: '18.000 User · 15 min · 35.230 Verbindungen' },
      { value: '11 s',    label: 'bis alle wieder verbunden sind', note: '1 von 5 Instanzen neu gestartet' },
      { value: '−54 %',   label: 'Requests pro User', note: '3,9 → 1,8 pro Minute' },
      { value: '+5 %',    label: 'Speicher nach 15 min unter Last', note: 'kein Leck · DB und Redis konstant' },
    ],
    barsHeading: 'Gleichzeitige User, bestanden',
    before: 'vorher', after: 'nachher', goal: 'Ziel 10.000', failedAt: 'bricht bei',
    tableHeading: 'Stufen nachher',
    colUsers: 'User', colP95: 'API p95', colErr: 'Fehler', passed: 'bestanden', failed: 'durchgefallen',
    how: 'Was es gebracht hat: nginx mit 2 × 65.535 Verbindungen und least_conn statt IP-Hash, Client nur noch per WebSocket ohne Polling, Online-Status über den Socket. Bestanden heißt: unter 1 % Fehler, API p95 unter 500 ms, Socket-Connect p95 unter 2 s.',
    caveats: 'Ehrlich eingeordnet: Lastgenerator auf derselben Maschine (belegt bis 2,6 Kerne), keine Bilder geladen, kein SSR, Nutzerverhalten angenommen. Auf einem echten Server liegen die Werte eher höher.',
  },
  en: {
    nav: 'Performance',
    badge: 'Measured, not estimated · load test 2026-12-01',
    heading: '22,500 concurrent users on one laptop',
    sub: 'App, database and load generator all run on one Ryzen 7 laptop (8 cores). Every simulated user is logged in and keeps a WebSocket open: 80 % just watch, 20 % swipe, chat and click.',
    kpis: [
      { value: '3.2×',    label: 'more concurrent users', note: '7,000 → 22,500' },
      { value: '20 ms',   label: 'API p95 at 10,000 users', note: 'budget 500 ms · 0 % errors' },
      { value: '0',       label: 'lost sockets in the soak test', note: '18,000 users · 15 min · 35,230 connections' },
      { value: '11 s',    label: 'until everyone is reconnected', note: '1 of 5 instances restarted' },
      { value: '−54 %',   label: 'requests per user', note: '3.9 → 1.8 per minute' },
      { value: '+5 %',    label: 'memory after 15 min under load', note: 'no leak · DB and Redis flat' },
    ],
    barsHeading: 'Concurrent users, passed',
    before: 'before', after: 'after', goal: 'goal 10,000', failedAt: 'breaks at',
    tableHeading: 'Stages after',
    colUsers: 'Users', colP95: 'API p95', colErr: 'Errors', passed: 'passed', failed: 'failed',
    how: 'What did it: nginx with 2 × 65,535 connections and least_conn instead of IP hash, client on WebSocket only with no polling, online status over the socket. Passed means: under 1 % errors, API p95 under 500 ms, socket connect p95 under 2 s.',
    caveats: 'Honest context: load generator on the same machine (up to 2.6 cores), no images loaded, no SSR, user behaviour assumed. On a real server the numbers should be higher, not lower.',
  },
  ru: {
    nav: 'Производительность',
    badge: 'Измерено, а не оценено · нагрузочный тест 01.12.2026',
    heading: '22 500 одновременных пользователей на одном ноутбуке',
    sub: 'Приложение, база данных и генератор нагрузки работают на одном ноутбуке Ryzen 7 (8 ядер). Каждый виртуальный пользователь залогинен и держит открытый WebSocket: 80 % только смотрят, 20 % свайпают, пишут и кликают.',
    kpis: [
      { value: '3,2×',    label: 'больше одновременных пользователей', note: '7 000 → 22 500' },
      { value: '20 мс',   label: 'API p95 при 10 000 пользователей', note: 'бюджет 500 мс · 0 % ошибок' },
      { value: '0',       label: 'потерянных сокетов в длительном тесте', note: '18 000 пользователей · 15 мин · 35 230 соединений' },
      { value: '11 с',    label: 'до переподключения всех', note: 'перезапущен 1 из 5 инстансов' },
      { value: '−54 %',   label: 'запросов на пользователя', note: '3,9 → 1,8 в минуту' },
      { value: '+5 %',    label: 'памяти после 15 мин под нагрузкой', note: 'утечки нет · БД и Redis стабильны' },
    ],
    barsHeading: 'Одновременные пользователи, тест пройден',
    before: 'до', after: 'после', goal: 'цель 10 000', failedAt: 'предел',
    tableHeading: 'Ступени после',
    colUsers: 'Польз.', colP95: 'API p95', colErr: 'Ошибки', passed: 'пройдено', failed: 'не пройдено',
    how: 'Что помогло: nginx с 2 × 65 535 соединениями и least_conn вместо IP-хеша, клиент только через WebSocket без опроса, онлайн-статус через сокет. Пройдено значит: ошибок меньше 1 %, API p95 меньше 500 мс, подключение сокета p95 меньше 2 с.',
    caveats: 'Честно: генератор нагрузки на той же машине (до 2,6 ядра), без загрузки изображений, без SSR, поведение пользователей предположено. На настоящем сервере значения скорее выше.',
  },
  ja: {
    nav: 'パフォーマンス',
    badge: '推定ではなく実測 · 負荷テスト 2026-12-01',
    heading: 'ノートPC1台で同時接続22,500ユーザー',
    sub: 'アプリ、データベース、負荷ジェネレーターはすべてRyzen 7ノートPC(8コア)1台で動作。各仮想ユーザーはログイン済みでWebSocketを開いたまま: 80 %は閲覧のみ、20 %はスワイプ・チャット・クリック。',
    kpis: [
      { value: '3.2×',    label: '同時接続ユーザー数', note: '7,000 → 22,500' },
      { value: '20 ms',   label: '10,000ユーザー時のAPI p95', note: '予算500 ms · エラー0 %' },
      { value: '0',       label: '耐久テストで失われたソケット', note: '18,000ユーザー · 15分 · 35,230接続' },
      { value: '11 s',    label: '全員が再接続するまで', note: '5インスタンス中1つを再起動' },
      { value: '−54 %',   label: 'ユーザーあたりのリクエスト', note: '毎分3.9 → 1.8' },
      { value: '+5 %',    label: '負荷下15分後のメモリ', note: 'リークなし · DBとRedisは一定' },
    ],
    barsHeading: '同時接続ユーザー(合格)',
    before: '改善前', after: '改善後', goal: '目標 10,000', failedAt: '限界',
    tableHeading: '改善後の各段階',
    colUsers: 'ユーザー', colP95: 'API p95', colErr: 'エラー', passed: '合格', failed: '不合格',
    how: '効いたこと: nginxを2 × 65,535接続にし、IPハッシュの代わりにleast_conn、クライアントはポーリングなしのWebSocketのみ、オンライン状態はソケット経由。合格の条件: エラー1 %未満、API p95 500 ms未満、ソケット接続p95 2 s未満。',
    caveats: '正直な補足: 負荷ジェネレーターは同じマシン上(最大2.6コア使用)、画像は読み込まず、SSRなし、ユーザー行動は想定。実サーバーでは数値はむしろ上がるはずです。',
  },
}
