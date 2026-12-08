export type CallMode = 'audio' | 'video'

function getModeStore(): Map<string, CallMode> {
  const g = globalThis as any
  if (!g.__callModeStore) g.__callModeStore = new Map<string, CallMode>()
  return g.__callModeStore as Map<string, CallMode>
}

export function setCallMode(callId: string, mode: CallMode) {
  const store = getModeStore()
  store.set(callId, mode)
  // Keep the process-local map from growing forever.
  if (store.size > 500) {
    const keys = Array.from(store.keys()).slice(0, store.size - 400)
    keys.forEach((key) => store.delete(key))
  }
}

export function getCallMode(callId: string): CallMode | undefined {
  return getModeStore().get(callId)
}
