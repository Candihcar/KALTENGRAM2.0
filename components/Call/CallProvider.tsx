'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import toast from 'react-hot-toast'
import { getPusherClient } from '@/lib/pusher-client'
import { CallUI } from './CallUI'
import { IncomingCallModal } from './IncomingCallModal'

export type CallMode = 'audio' | 'video'

export interface CallData {
  id: string
  chatId: string
  callerId: string
  receiverId: string
  status: string
  mode?: CallMode
  caller: { id: string; displayName: string; image: string | null }
  receiver: { id: string; displayName: string; image: string | null }
}

interface CallContextValue {
  activeCall: CallData | null
  incomingCall: CallData | null
  startCall: (receiverId: string, mode?: CallMode) => void
  answerCall: (accept: boolean) => void
  cancelActiveCall: () => void
}

const CallContext = createContext<CallContextValue | null>(null)

export function useCall() {
  const ctx = useContext(CallContext)
  if (!ctx) throw new Error('useCall must be used within CallProvider')
  return ctx
}

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession()
  const [activeCall, setActiveCall] = useState<CallData | null>(null)
  const [incomingCall, setIncomingCall] = useState<CallData | null>(null)
  const channelRef = useRef<any>(null)
  const activeCallRef = useRef<CallData | null>(null)
  activeCallRef.current = activeCall
  const userId = session?.user?.id

  useEffect(() => {
    if (!userId) return
    let disposed = false

    getPusherClient().then((pusher) => {
      if (disposed || !pusher) return
      const channel = pusher.subscribe(`private-user-${userId}`)
      channelRef.current = channel
      channel.bind('incoming-call', (call: CallData) => {
        // ignore if already in a call
        if (activeCallRef.current) return
        setIncomingCall(call)
      })
      channel.bind('call-cancelled', ({ callId }: { callId: string }) => {
        setIncomingCall((prev) => (prev && prev.id === callId ? null : prev))
      })
    })

    return () => {
      disposed = true
      if (channelRef.current) {
        channelRef.current.unbind_all()
        channelRef.current = null
      }
    }
  }, [userId])

  // Polling fallback for missed incoming calls (when realtime unavailable)
  useEffect(() => {
    if (!userId) return
    let disposed = false

    async function checkIncoming() {
      if (activeCallRef.current) return
      try {
        const res = await fetch('/api/calls/active', { cache: 'no-store' })
        if (!res.ok) return
        const { call } = await res.json()
        if (disposed) return
        if (!call || call.status !== 'RINGING') {
          // Only clear if the current incoming call is no longer ringing on server
          setIncomingCall((prev) => (prev && call?.id !== prev.id ? null : prev))
          return
        }
        if (call.receiverId === userId) {
          setIncomingCall((cur) => (cur ? cur : call))
        }
      } catch {}
    }

    const interval = setInterval(checkIncoming, 4000)
    checkIncoming()

    return () => {
      disposed = true
      clearInterval(interval)
    }
  }, [userId])

  const startCall = useCallback(async (receiverId: string, mode: CallMode = 'video') => {
    if (activeCallRef.current) {
      toast.error('Уже идёт звонок')
      return
    }
    const res = await fetch('/api/calls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ receiverId, mode }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => null)
      toast.error(data?.error || 'Не удалось начать звонок')
      return
    }
    const call: CallData = await res.json()
    setActiveCall({ ...call, mode })
    toast.success(mode === 'audio' ? 'Аудиозвонок...' : 'Видеозвонок...')
  }, [])

  const answerCall = useCallback(
    async (accept: boolean) => {
      if (!incomingCall) return
      if (accept) {
        setActiveCall(incomingCall)
        setIncomingCall(null)
      } else {
        try {
          await fetch('/api/calls', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ callId: incomingCall.id, status: 'DECLINED' }),
          })
        } catch {}
        setIncomingCall(null)
      }
    },
    [incomingCall]
  )

  const cancelActiveCall = useCallback(() => {
    setActiveCall(null)
  }, [])

  return (
    <CallContext.Provider
      value={{ activeCall, incomingCall, startCall, answerCall, cancelActiveCall }}
    >
      {children}
      {incomingCall && !activeCall && (
        <IncomingCallModal
          call={incomingCall}
          onAccept={() => answerCall(true)}
          onDecline={() => answerCall(false)}
        />
      )}
      {activeCall && userId && (
        <CallUI key={activeCall.id} call={activeCall} currentUserId={userId} onEnd={cancelActiveCall} />
      )}
    </CallContext.Provider>
  )
}
