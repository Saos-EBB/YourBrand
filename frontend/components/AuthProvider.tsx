'use client'

import { useAuthStore } from '@/lib/store/authStore'
import { useBootstrap } from '@/hooks/useBootstrap'
import { useSocketBus } from '@/hooks/useSocketBus'
import BanScreen from '@/components/ui/BanScreen'

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const isBanned = useAuthStore((s) => s.isBanned)
  const { isReady } = useBootstrap()
  // Online-Status kommt vom offenen Socket (Gateway meldet verbundene User minuetlich), kein HTTP-Heartbeat
  useSocketBus(isReady)

  return (
    <>
      {isBanned && <BanScreen />}
      {children}
    </>
  )
}
