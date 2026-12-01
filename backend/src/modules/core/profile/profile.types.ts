export type ConnectionStatus = 'NONE' | 'SENT' | 'RECEIVED' | 'CONNECTED' | 'BLOCKED';

export interface ProfileView {
    id: string;
    userId: string;
    nickname: string;
    bio: string | null;
    city: string | null;
    birthdate: string;
    gender: string | null;
    lookingFor: string | null;
    isPublished: boolean;
    onboardingCompleted: boolean;
    langSimple: boolean;
    fontSize: string;
    highContrast: boolean;
    searchRadiusKm: number;
    profanityFilter: boolean;
    statusVisible: boolean;
    statusMessage: string | null;
    showBio: boolean;
    showCity: boolean;
    showAge: boolean;
    showGender: boolean;
    showInterests: boolean;
    showAudio: boolean;
    lastActiveAt: Date | null;
    updatedAt: Date;
    photoUrl: string | null;
    photoNeedsReview: boolean;
    nicknameChangedAt: string | null;
    genderChangedAt: string | null;
    audioUrl: string | null;
    audioModerationStatus: string | null;
    subscriptionPlan: string | null;
    subscriptionStatus: string | null;
    subscriptionCurrentPeriodEnd: string | null;
    isBanned: boolean;
    publicId: string | null;
}

export interface PublicProfile {
    id: string;
    userId: string;
    nickname: string;
    bio: string | null;
    city: string | null;
    // Nur das Alter, nie das Geburtsdatum (null bei show_age = false)
    age: number | null;
    gender: string | null;
    lookingFor: string | null;
    statusVisible: boolean;
    statusMessage: string | null;
    photoUrl: string | null;
    photoNeedsReview: boolean;
    audioUrl: string | null;
    isOnline: boolean;
    connectionStatus: ConnectionStatus;
    requestId: string | null;
    conversationId: string | null;
    publicId: string | null;
}

// Jedes Feld des oeffentlichen Profils eingeordnet: Freitext (vom Nutzer frei getippt,
// fuer andere sichtbar) prueft safeguard (Teil A, Event content.public.saved aus
// ProfileService.updateOwnProfile). Record ueber alle Schluessel: ein neues Feld in
// PublicProfile laesst den Build scheitern, bis es hier eingeordnet ist.
export const PUBLIC_PROFILE_FIELDS: Record<keyof PublicProfile, 'freitext' | 'kein-freitext'> = {
    id: 'kein-freitext',
    userId: 'kein-freitext',
    nickname: 'freitext',
    bio: 'freitext',
    city: 'freitext',
    age: 'kein-freitext',
    gender: 'kein-freitext',
    lookingFor: 'kein-freitext',
    statusVisible: 'kein-freitext',
    statusMessage: 'kein-freitext',
    photoUrl: 'kein-freitext',
    photoNeedsReview: 'kein-freitext',
    audioUrl: 'kein-freitext',
    isOnline: 'kein-freitext',
    connectionStatus: 'kein-freitext',
    requestId: 'kein-freitext',
    conversationId: 'kein-freitext',
    publicId: 'kein-freitext',
};
