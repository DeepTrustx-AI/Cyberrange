import { useSearchParams } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { useAuth } from '../../context'
import { useTheme } from '../../context/ThemeContext'
import { useRagLab, type Lab } from '../../components/ragLab/useRagLab'
import { type Transport } from '../../components/ragLab/contract'
import { RagLabArt } from '../../components/ragLab/RagLabArt'
import { Workspace } from '../../components/ragLab/Workspace'
import '../../components/ragLab/ragLab.css'

type Theme = { dark: boolean; toggle: () => void }
function RagLabView({ send, appearance, id }: { send: Transport; appearance: Theme; id: string | null }) {
  const lab = useRagLab(send, id)
  return <div className={appearance.dark ? 'dark' : 'light'}>
    <main className="rg-root" aria-label="PostgresExpert lab">
      {lab.data ? <Workspace lab={lab as Lab} {...appearance} /> :
        <section className="rg-loading" aria-live="polite">
          <RagLabArt />
          <h1>PostgresExpert</h1>
          {lab.issue ? <>
            <p role="alert">{lab.issue}</p>
            <button className="rg-button rg-primary" onClick={lab.retry}><RefreshCw size={16} /> Retry</button>
          </> : <p>Loading your lab and saved progress…</p>}
        </section>}
    </main>
  </div>
}
function NativeRagLab({ id }: { id: string | null }) {
  const { apiFetch: send, user } = useAuth()
  const { theme, toggleTheme } = useTheme()
  return <RagLabView key={String(user?.id) + ':' + id} id={id} send={send} appearance={{ dark: theme === 'dark', toggle: toggleTheme }} />
}
export default function RagLabPage() {
  const [params] = useSearchParams()
  const id = params.get('assignment_id')
  return <NativeRagLab id={id} />
}
