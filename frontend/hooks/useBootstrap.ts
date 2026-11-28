'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ensureSession, fetchApi } from '@/lib/api'
import { useAuthStore, type User } from '@/lib/store/authStore'
import { useAccessibilityStore } from '@/lib/store/accessibilityStore'
import { initProfanityFilter } from '@/lib/profanity'

export function useBootstrap() {
  const hasFetched = useRef(false)
  const router = useRouter()
  const [isLoading, setIsLoading] = useState(true)
  const [isReady, setIsReady] = useState(false)

  useEffect(() => {
    if (hasFetched.current) return
    hasFetched.current = true

    const { setUser, setBanned } = useAuthStore.getState()

    // Token erst ueber das Refresh-Cookie holen (nach dem Neuladen nicht mehr im Speicher)
    ensureSession()
      .then(() => fetchApi<User>('/profile/me'))
      .then((user) => {
        setUser(user)
        if (user.is_banned === true) {
          setBanned(true)
        }
        initProfanityFilter().catch(() => {})
        useAccessibilityStore.getState().applySettings({
          font_size: user.font_size,
          high_contrast: user.high_contrast,
          lang_simple: user.lang_simple,
        })
        if (!user.is_banned && !user.onboardingCompleted) {
          if (!window.location.pathname.startsWith('/onboarding')) {
            router.push('/onboarding')
          }
        }
        setIsLoading(false)
        setIsReady(true)
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.message === 'Session expired') {
          setIsLoading(false)
          return
        }
        if (err instanceof Error && err.message === 'Profil nicht gefunden') {
          useAuthStore.getState().logout()
          return
        }
        console.error('[AuthProvider] profile fetch failed:', err)
        setIsLoading(false)
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { isLoading, isReady }
}
