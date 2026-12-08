'use client'

import { useState, useEffect, useRef } from 'react'
import { useSession, signOut } from 'next-auth/react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { getInitials } from '@/lib/utils'
import { compressImage } from '@/lib/image-utils'

export default function SettingsPage() {
  const { data: session, update } = useSession()
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({ displayName: '', username: '', bio: '' })
  const [avatar, setAvatar] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (session?.user?.id) {
      fetch(`/api/users/${session.user.id}`).then((r) => r.json()).then((data) => {
        setForm({ displayName: data.displayName || '', username: data.username || '', bio: data.bio || '' })
        setAvatar(data.image || null)
      }).catch(() => {})
    }
  }, [session?.user?.id])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch(`/api/users/${session?.user?.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        toast.success('Профиль обновлён')
        update()
      } else {
        const data = await res.json()
        toast.error(data.error || 'Ошибка')
      }
    } catch { toast.error('Ошибка') }
    finally { setLoading(false) }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Выберите изображение')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setUploading(true)
    try {
      const formData = new FormData()
      try {
        formData.append('file', await compressImage(file, 512, 0.85))
      } catch {
        formData.append('file', file)
      }

      const upRes = await fetch('/api/upload', { method: 'POST', body: formData })
      if (!upRes.ok) {
        const data = await upRes.json()
        toast.error(data.error || 'Ошибка загрузки')
        return
      }
      const { url } = await upRes.json()

      const res = await fetch(`/api/users/${session?.user?.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: url }),
      })
      if (res.ok) {
        setAvatar(url)
        toast.success('Фото обновлено')
        update()
      } else {
        const data = await res.json()
        toast.error(data.error || 'Ошибка')
      }
    } catch { toast.error('Ошибка') }
    finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="min-h-screen bg-bg-dark">
      <div className="max-w-2xl mx-auto p-4 sm:p-6">
        <div className="flex items-center gap-3 mb-6">
          <Link href="/chats" className="icon-btn">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </Link>
          <h1 className="text-lg font-semibold">Настройки</h1>
        </div>

        <div className="bg-bg-light border border-border rounded-2xl p-6 mb-4">
          <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-5">Профиль</h2>

          <div className="flex items-center gap-4 mb-6">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="relative w-16 h-16 rounded-full overflow-hidden flex-shrink-0 group"
              title="Изменить фото"
            >
              {avatar ? (
                <img src={avatar} alt="" className="w-full h-full rounded-full object-cover" />
              ) : (
                <div className="w-full h-full rounded-full bg-primary/15 text-primary flex items-center justify-center text-xl font-semibold">
                  {getInitials(session?.user?.name || 'U')}
                </div>
              )}
              <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                {uploading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                )}
              </div>
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
            <div className="min-w-0">
              <p className="font-medium truncate">{session?.user?.name}</p>
              <p className="text-sm text-text-muted truncate">{session?.user?.email}</p>
              <button type="button" onClick={() => fileInputRef.current?.click()} className="text-sm text-primary hover:text-primary-hover mt-1">
                Сменить фото
              </button>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-2">Имя</label>
              <input type="text" className="input" value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-2">Username</label>
              <div className="flex items-center gap-2 bg-bg-dark/60 border border-border rounded-xl px-4 focus-within:border-primary/70">
                <span className="text-text-muted text-sm">@</span>
                <input type="text" className="flex-1 bg-transparent py-3 outline-none text-sm" value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })} required />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-2">О себе</label>
              <textarea className="input resize-none h-24" value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Расскажите о себе..." />
            </div>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? 'Сохранение...' : 'Сохранить'}
            </button>
          </form>
        </div>

        <div className="bg-bg-light border border-border rounded-2xl p-6 mb-4">
          <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-4">Аккаунт</h2>
          <button onClick={() => signOut({ callbackUrl: '/login' })} className="btn-secondary w-full text-left">
            Выйти из аккаунта
          </button>
        </div>

        <div className="bg-bg-light border border-border rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-3">О приложении</h2>
          <p className="text-sm text-text-secondary leading-relaxed">
            KaltenGram 1.0 — мессенджер с end-to-end шифрованием, звонками, вложениями и группами.
          </p>
        </div>
      </div>
    </div>
  )
}
