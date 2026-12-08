import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getCallMode } from '@/lib/call-store'

export async function GET(request: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ call: null })
  }

  const { searchParams } = new URL(request.url)
  const callId = searchParams.get('callId')

  if (callId) {
    const call = await prisma.call.findUnique({
      where: { id: callId },
      include: {
        caller: { select: { id: true, displayName: true, image: true } },
        receiver: { select: { id: true, displayName: true, image: true } },
      },
    })
    if (!call || (call.callerId !== session.user.id && call.receiverId !== session.user.id)) {
      return NextResponse.json({ call: null })
    }
    return NextResponse.json({ call: { ...call, mode: getCallMode(call.id) ?? 'video' } })
  }

  const call = await prisma.call.findFirst({
    where: {
      OR: [
        { receiverId: session.user.id, status: 'RINGING' },
        { callerId: session.user.id, status: 'ONGOING' },
        { receiverId: session.user.id, status: 'ONGOING' },
      ],
    },
    orderBy: { startedAt: 'desc' },
    include: {
      caller: { select: { id: true, displayName: true, image: true } },
      receiver: { select: { id: true, displayName: true, image: true } },
    },
  })

  return NextResponse.json({
    call: call ? { ...call, mode: getCallMode(call.id) ?? 'video' } : null,
  })
}
