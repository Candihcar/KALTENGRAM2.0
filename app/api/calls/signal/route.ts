import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { triggerPusher } from '@/lib/pusher'

type SignalPayload = { callId: string; data: any; ts: number; id: string }

function getStore(): Map<string, SignalPayload[]> {
  const g = globalThis as any
  if (!g.__callSignalStore) g.__callSignalStore = new Map<string, SignalPayload[]>()
  return g.__callSignalStore as Map<string, SignalPayload[]>
}

function pushSignal(callId: string, data: any) {
  const store = getStore()
  const list = store.get(callId) || []
  const item: SignalPayload = {
    callId,
    data,
    ts: Date.now(),
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
  }
  list.push(item)
  // keep last 100 signals per call, drop older than 5 minutes
  const cutoff = Date.now() - 5 * 60 * 1000
  const trimmed = list.filter((s) => s.ts >= cutoff).slice(-100)
  store.set(callId, trimmed)
  return item
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Не авторизован' }, { status: 401 })
  }

  try {
    const { callId, data } = await request.json()

    const call = await prisma.call.findUnique({ where: { id: callId } })
    if (!call) {
      return NextResponse.json({ error: 'Звонок не найден' }, { status: 404 })
    }
    if (call.callerId !== session.user.id && call.receiverId !== session.user.id) {
      return NextResponse.json({ error: 'Нет доступа' }, { status: 403 })
    }

    const payload = { ...data, from: session.user.id }
    const stored = pushSignal(callId, payload)

    await triggerPusher(`private-call-${callId}`, 'call-signal', { ...payload, _id: stored.id })

    return NextResponse.json({ ok: true, id: stored.id })
  } catch {
    return NextResponse.json({ error: 'Ошибка' }, { status: 500 })
  }
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Не авторизован' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const callId = searchParams.get('callId')
  if (!callId) return NextResponse.json({ error: 'callId required' }, { status: 400 })

  const call = await prisma.call.findUnique({ where: { id: callId } })
  if (!call) return NextResponse.json({ error: 'Звонок не найден' }, { status: 404 })
  if (call.callerId !== session.user.id && call.receiverId !== session.user.id) {
    return NextResponse.json({ error: 'Нет доступа' }, { status: 403 })
  }

  const store = getStore()
  const list = (store.get(callId) || []).map((s) => ({ ...s.data, _id: s.id, _ts: s.ts }))
  return NextResponse.json({ signals: list })
}
