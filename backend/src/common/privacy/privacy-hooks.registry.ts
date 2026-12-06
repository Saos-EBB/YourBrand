import type { PrivacyHook } from './privacy-hook';
import { beefPrivacyHook } from '../../modules/hidden/beef/privacy.hook';
import { coinPrivacyHook } from '../../modules/hidden/coin/privacy.hook';
import { teethPrivacyHook } from '../../modules/hidden/teeth/privacy.hook';
import { badgePrivacyHook } from '../../modules/hidden/badge/privacy.hook';
import { chatPrivacyHook } from '../../modules/core/chat/privacy.hook';
import { matchingPrivacyHook } from '../../modules/core/matching/privacy.hook';
import { mediaPrivacyHook } from '../../modules/core/media/privacy.hook';
import { notificationsPrivacyHook } from '../../modules/core/notifications/privacy.hook';
import { moderationPrivacyHook } from '../../modules/core/moderation/privacy.hook';
import { safeguardPrivacyHook } from '../../modules/core/safeguard/privacy.hook';
import { paymentPrivacyHook } from '../../modules/core/payment/privacy.hook';
import { shopPrivacyHook } from '../../modules/core/shop/privacy.hook';
import { boardPrivacyHook } from '../../modules/core/board/privacy.hook';
import { carePrivacyHook } from '../../modules/core/care/privacy.hook';
import { adminPrivacyHook } from '../../modules/core/admin/privacy.hook';
import { systemSettingsPrivacyHook } from '../../modules/core/system-settings/privacy.hook';
import { profilePrivacyHook } from '../../modules/core/profile/privacy.hook';
import { authPrivacyHook } from '../../modules/core/auth/privacy.hook';

// Feste Reihenfolge fuer die Loeschung: abhaengige Daten zuerst, Profil und Konto zuletzt.
// Immer alle Module, auch abgeschaltete: ihre Tabellen koennen trotzdem Daten enthalten.
export const PRIVACY_HOOKS: readonly PrivacyHook[] = [
    beefPrivacyHook,
    coinPrivacyHook,
    teethPrivacyHook,
    badgePrivacyHook,
    chatPrivacyHook,
    matchingPrivacyHook,
    mediaPrivacyHook,
    notificationsPrivacyHook,
    moderationPrivacyHook,
    safeguardPrivacyHook,
    paymentPrivacyHook,
    shopPrivacyHook,
    boardPrivacyHook,
    carePrivacyHook,
    adminPrivacyHook,
    systemSettingsPrivacyHook,
    profilePrivacyHook,
    authPrivacyHook,
];
