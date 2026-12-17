import { useCallback, useEffect, useState } from 'react'
import type { Client } from './contract'

export type ModelKeyState = 'none' | 'saved' | 'restart' | 'active' | 'missing'
export type ModelKeyStatus = {
  available: boolean
  state?: ModelKeyState
  model?: string | null
  key_hint?: string | null
  seat_model?: string | null
  rejected?: boolean
  notice?: string
}

export function useModelKey(client: Client, seatKey: string) {
  const [status, setStatus] = useState<ModelKeyStatus>({ available: false })
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setStatus(await client.request<ModelKeyStatus>('/model-key', { signal }))
    } catch {
      if (!signal?.aborted) setStatus({ available: false })
    }
  }, [client])
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load, seatKey])
  return { status, setStatus, reload: () => load() }
}
