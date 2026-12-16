import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/figtree'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './preview.css'
import { Workspace } from '../../src/components/k8sWorkshop/Workspace'
import { localSeat } from './localSeat'

const start = new URLSearchParams(window.location.search)

function Preview() {
  const [dark, setDark] = useState(() => (start.get('theme') ?? localStorage.getItem('k8s-workshop:theme') ?? 'dark') === 'dark')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.classList.toggle('light', !dark)
    localStorage.setItem('k8s-workshop:theme', dark ? 'dark' : 'light')
  }, [dark])
  const remember = useCallback((id: string) => {
    const url = new URL(window.location.href)
    url.searchParams.set('module', id)
    window.history.replaceState(null, '', url)
  }, [])
  return <Workspace client={localSeat} dark={dark} onToggleTheme={() => setDark((d) => !d)} moduleId={start.get('module') ?? undefined} onModule={remember} />
}

createRoot(document.getElementById('root')!).render(<Preview />)
