'use client'

import { useEffect, useState } from 'react'
import { useSession, signOut } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { formatDate, getInitials } from '@/lib/utils'
import { getPusherClient } from '@/lib/pusher-client'
import { CallButton } from '@/components/Call/CallButton'
import { clearE2E } from '@/lib/e2e-store'

interface Chat {
  id: string; type: string; name: string | null; image: string | null; updatedAt: string
  members: { userId: string; user: { id: string; displayName: string; image: string | null; online: boolean; lastSeen: string } }[]
  messages: { sender: { displayName: string }; content: string | null; type: string; createdAt: string }[]
}

export default function ChatsPage() {
  const { data: session } = useSession()
  const router = useRouter()
  const [chats, setChats] = useState<Chat[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState<any[]>([])
  const [showSearch, setShowSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [showMenu, setShowMenu] = useState(false)
  const [me, setMe] = useState<{ image: string | null } | null>(null)
  const [spaces, setSpaces] = useState<{ id: string; name: string }[]>([])
  const [activeSpace, setActiveSpace] = useState('')
  const [selectedUsers, setSelectedUsers] = useState<any[]>([])

  useEffect(() => {
    if (session?.user?.id) {
      fetch(`/api/users/${session.user.id}`).then((r) => r.ok ? r.json() : null).then((d) => setMe(d)).catch(() => {})
    }
  }, [session?.user?.id])

  useEffect(() => {
    let disposed = false
    fetch('/api/spaces')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (disposed || !d) return
        setSpaces(d.spaces || [])
        setActiveSpace(d.active || '')
      })
      .catch(() => {})
      .finally(() => {
        if (!disposed) fetchChats()
      })
    return () => { disposed = true }
  }, [])

  useEffect(() => {
    if (!session?.user?.id) return
    let disposed = false
    const userChannel: any = { current: null }

    getPusherClient().then((pusher) => {
      if (disposed || !pusher) return
      const channel = pusher.subscribe(`private-user-${session.user.id}`)
      userChannel.current = channel
      channel.bind('chat-updated', () => { fetchChats() })
    })

    return () => {
      disposed = true
      if (userChannel.current) {
        userChannel.current.unbind_all()
        userChannel.current = null
      }
    }
  }, [session?.user?.id])

  useEffect(() => { if (!showSearch) { setSearchQuery(''); setUsers([]) } }, [showSearch])

  const presenceIds = Array.from(
    new Set(
      chats
        .flatMap((c) => c.members.map((m) => m.user.id))
        .filter((id) => id !== session?.user?.id)
    )
  ).sort()
  const presenceKey = presenceIds.join(',')

  useEffect(() => {
    if (!presenceKey) return
    let disposed = false
    const channels: any[] = []

    getPusherClient().then((pusher) => {
      if (disposed || !pusher) return
      presenceIds.forEach((id) => {
        const ch = pusher.subscribe(`presence-${id}`)
        ch.bind(
          'presence-updated',
          ({ id: uid, online, lastSeen }: { id: string; online: boolean; lastSeen: string }) => {
            setChats((prev) =>
              prev.map((chat) => ({
                ...chat,
                members: chat.members.map((m) =>
                  m.user.id === uid ? { ...m, user: { ...m.user, online, lastSeen } } : m
                ),
              }))
            )
          }
        )
        channels.push(ch)
      })
    })

    return () => {
      disposed = true
      channels.forEach((ch) => ch.unbind_all())
    }
  }, [presenceKey])

  useEffect(() => {
    const q = searchQuery.trim().replace(/^@/, '')
    if (q.length < 3) { setUsers([]); return }
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/users/search?q=${encodeURIComponent(searchQuery)}`)
      if (res.ok) setUsers(await res.json())
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  async function fetchChats() {
    try {
      const res = await fetch('/api/chats')
      if (res.ok) setChats(await res.json())
    } catch {} finally { setLoading(false) }
  }

  async function switchSpace(spaceId: string) {
    if (spaceId === activeSpace) return
    try {
      const res = await fetch('/api/spaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spaceId }),
      })
      if (res.ok) {
        setActiveSpace(spaceId)
        setChats([])
        setLoading(true)
        setSearch('')
        setShowSearch(false)
        fetchChats()
      }
    } catch {}
  }

  function getChatName(chat: Chat): string {
    if (chat.type === 'GROUP') return chat.name || 'Групповой чат'
    const other = chat.members.find((m) => m.userId !== session?.user?.id)
    return other?.user.displayName || 'Пользователь'
  }

  function getChatImage(chat: Chat): string | null {
    if (chat.type === 'GROUP') return chat.image
    return chat.members.find((m) => m.userId !== session?.user?.id)?.user.image || null
  }

  function isOnline(chat: Chat): boolean {
    if (chat.type === 'GROUP') return false
    return chat.members.find((m) => m.userId !== session?.user?.id)?.user.online || false
  }

  function getOtherUserId(chat: Chat): string | undefined {
    return chat.members.find((m) => m.userId !== session?.user?.id)?.user.id
  }

  function getLastMessage(chat: Chat): string {
    if (!chat.messages?.[0]) return 'Нет сообщений'
    const m = chat.messages[0]
    if (!m.content) return m.type === 'IMAGE' ? 'Изображение' : 'Зашифрованное сообщение'
    return m.content
  }

  const filteredChats = chats.filter((c) =>
    getChatName(c).toLowerCase().includes(search.toLowerCase())
  )

  async function startChat(userId: string) {
    const res = await fetch('/api/chats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    })
    if (res.ok) {
      const chat = await res.json()
      router.push(`/chats/${chat.id}`)
    }
  }

  async function createGroup() {
    if (selectedUsers.length < 1) return
    const res = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Группа ${selectedUsers.length + 1}`,
        members: selectedUsers.map((u: any) => u.id),
      }),
    })
    if (res.ok) {
      const chat = await res.json()
      router.push(`/chats/${chat.id}`)
      setShowSearch(false)
      setSelectedUsers([])
    }
  }

  return (
    <div className="flex h-dvh overscroll-x-none">
      {/* Sidebar */}
      <div className="w-full lg:w-[380px] bg-bg flex flex-col h-full border-r border-border flex-shrink-0">
        {/* Header */}
        <div className="px-4 py-3 flex items-center justify-between border-b border-border">
          <div className="relative">
            <button onClick={() => setShowMenu(!showMenu)} className="flex items-center gap-2.5 hover:bg-bg-hover rounded-lg p-1 pr-2 transition-colors">
              {me?.image ? (
                <img src={me.image} alt="" className="w-9 h-9 rounded-full object-cover" />
              ) : (
                <div className="w-9 h-9 rounded-full bg-primary/15 text-primary flex items-center justify-center text-sm font-semibold">
                  {getInitials(session?.user?.name || 'U')}
                </div>
              )}
              <span className="font-medium text-sm truncate max-w-[140px]">{session?.user?.name}</span>
            </button>
            {showMenu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
                <div className="absolute left-0 top-full mt-1 w-52 bg-bg-light border border-border rounded-xl py-1 z-20 shadow-float">
                  <Link href="/settings" className="block px-4 py-2.5 text-sm hover:bg-bg-hover transition-colors" onClick={() => setShowMenu(false)}>
                    Настройки
                  </Link>
                  <button onClick={() => { setShowMenu(false); clearE2E(); signOut({ callbackUrl: '/login' }) }}
                    className="w-full text-left px-4 py-2.5 text-sm text-danger hover:bg-bg-hover transition-colors">
                    Выйти
                  </button>
                </div>
              </>
            )}
          </div>
          <button onClick={() => setShowSearch(!showSearch)} className="icon-btn" title="Новый чат">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>

        {/* Space switcher */}
        {spaces.length > 1 && (
          <div className="px-3 py-2 border-b border-border flex items-center gap-1.5 overflow-x-auto">
            {spaces.map((s) => (
              <button
                key={s.id}
                onClick={() => switchSpace(s.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  activeSpace === s.id
                    ? 'bg-primary/15 text-primary'
                    : 'text-text-secondary hover:bg-bg-hover hover:text-text'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}

        {/* New chat panel */}
        {showSearch && (
          <div className="border-b border-border p-3 animate-fade-in">
            <div className="flex items-center gap-2 mb-3">
              <button onClick={() => { setShowSearch(false); setSelectedUsers([]) }} className="icon-btn">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
              <input type="text" className="flex-1 bg-transparent text-sm outline-none placeholder:text-text-muted"
                placeholder="Поиск по @username..." value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)} autoFocus />
            </div>

            {selectedUsers.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-3">
                {selectedUsers.map((u: any) => (
                  <span key={u.id} className="inline-flex items-center gap-1 bg-primary/15 text-primary text-xs px-2.5 py-1 rounded-full">
                    {u.displayName}
                    <button onClick={() => setSelectedUsers(selectedUsers.filter((s: any) => s.id !== u.id))} className="hover:text-danger">
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </span>
                ))}
                <button onClick={createGroup} className="text-xs text-primary hover:underline ml-1">
                  Создать группу ({selectedUsers.length})
                </button>
              </div>
            )}

            <div className="max-h-64 overflow-y-auto space-y-0.5">
              {users.map((user) => (
                <button key={user.id} onClick={() => {
                  if (selectedUsers.length > 0 || searchQuery.includes(',')) {
                    setSelectedUsers((prev) => prev.find((u) => u.id === user.id) ? prev : [...prev, user])
                  } else {
                    startChat(user.id)
                  }
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-bg-hover transition-colors text-left">
                  {user.image ? (
                    <img src={user.image} alt="" className="w-10 h-10 rounded-full object-cover" />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center text-sm font-semibold">
                      {getInitials(user.displayName)}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{user.displayName}</p>
                    <p className="text-xs text-text-muted truncate">@{user.username}</p>
                  </div>
                  {user.online && <div className="w-2 h-2 bg-success rounded-full" />}
                </button>
              ))}
              {searchQuery.trim() && searchQuery.trim().replace(/^@/, '').length < 3 && (
                <p className="text-sm text-text-muted py-3 text-center">Введите минимум 3 символа</p>
              )}
              {searchQuery.trim().replace(/^@/, '').length >= 3 && users.length === 0 && (
                <p className="text-sm text-text-muted py-3 text-center">Никого не нашли</p>
              )}
            </div>
          </div>
        )}

        {/* Search chats */}
        <div className="px-3 pt-3 pb-1">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input type="text" className="w-full bg-bg-hover text-sm text-text rounded-lg pl-9 pr-4 py-2 outline-none placeholder:text-text-muted"
              placeholder="Поиск" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        {/* Chats list */}
        <div className="flex-1 overflow-y-auto py-1">
          {loading ? (
            <div className="p-4 space-y-3">
              {[1,2,3,4,5].map((i) => (
                <div key={i} className="flex items-center gap-3 animate-pulse">
                  <div className="w-12 h-12 rounded-full bg-bg-hover" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 bg-bg-hover rounded w-3/4" />
                    <div className="h-3 bg-bg-hover rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredChats.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-text-secondary p-8 text-center">
              <div className="w-14 h-14 mb-3 rounded-full bg-bg-light flex items-center justify-center">
                <svg className="w-7 h-7 text-text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
              </div>
              <p className="text-sm">Пока нет чатов</p>
              <p className="text-xs text-text-muted mt-1">Начните общение — нажмите +</p>
            </div>
          ) : (
            filteredChats.map((chat) => {
              const name = getChatName(chat)
              const img = getChatImage(chat)
              const otherId = getOtherUserId(chat)

              return (
                <div key={chat.id} className="relative group mx-1">
                  <Link href={`/chats/${chat.id}`}
                    className="flex items-center gap-3 px-3 py-2.5 pr-11 rounded-lg hover:bg-bg-hover/70 transition-colors">
                    <div className="relative flex-shrink-0">
                      {img ? (
                        <img src={img} alt="" className="w-12 h-12 rounded-full object-cover" />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-primary/15 text-primary flex items-center justify-center text-base font-semibold">
                          {getInitials(name)}
                        </div>
                      )}
                      {isOnline(chat) && (
                        <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-success rounded-full border-[3px] border-bg" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-medium text-sm truncate">{name}</h3>
                        {chat.messages?.[0] && (
                          <span className="text-[11px] text-text-muted flex-shrink-0">
                            {formatDate(chat.messages[0].createdAt)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-text-secondary truncate mt-0.5">
                        {chat.type === 'GROUP' && chat.messages?.[0]
                          ? `${chat.messages[0].sender.displayName}: ${getLastMessage(chat)}`
                          : getLastMessage(chat)}
                      </p>
                    </div>
                  </Link>

                  {otherId && (
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center rounded-lg bg-bg/95">
                      <CallButton receiverId={otherId} type="audio" />
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Main content */}
      <div className="hidden lg:flex flex-col flex-1 bg-bg-chat chat-bg">
        <div className="flex-1 flex items-center justify-center text-text-secondary">
          <div className="text-center max-w-xs">
            <div className="w-20 h-20 mx-auto mb-5 rounded-full bg-bg-light/60 border border-border flex items-center justify-center">
              <svg className="w-10 h-10 text-text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <h2 className="text-lg font-semibold mb-1">Выберите чат</h2>
            <p className="text-sm">Откройте диалог слева или начните новый</p>
          </div>
        </div>
      </div>
    </div>
  )
}
