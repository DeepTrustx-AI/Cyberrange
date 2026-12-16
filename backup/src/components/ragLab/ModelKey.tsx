import { useId, useState, type FormEvent } from 'react'
import { Dialog } from './Primitives'
import { RagLabError, type Client } from './contract'
import type { ModelKeyStatus } from './useModelKey'

const MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const KEY = /^sk-or-[A-Za-z0-9_-]{16,250}$/

function problem(error: unknown) {
  return error instanceof RagLabError ? error.message : 'The lab did not confirm the change. Check the status and try again.'
}

function describe(status: ModelKeyStatus) {
  const key = status.key_hint ? 'Key ending ' + status.key_hint : 'Your key'
  switch (status.state) {
    case 'saved': return `${key} is saved for ${status.model}. Start a seat to use it. It is deleted when that seat ends, or after 30 minutes if no seat starts.`
    case 'restart': return `${key} is saved for ${status.model}, but this seat started without a key. End the seat and start a new one to use the model. Your saved files stay.`
    case 'active': return `${key} is in use with ${status.model}. It is deleted when this seat ends.`
    case 'missing': return status.rejected
      ? `OpenRouter stopped accepting the key for this seat. Add a working key to keep using ${status.seat_model}.`
      : `This seat runs ${status.seat_model} but has no key now. Add your key again to use the model.`
    default: return 'No key saved. The lab works offline until you add one.'
  }
}

export function ModelKeyDialog({ client, status, update, close, changed }: {
  client: Client
  status: ModelKeyStatus
  update: (next: ModelKeyStatus) => void
  close: () => void
  changed: () => void
}) {
  const locked = status.seat_model ?? null
  const [draft, setDraft] = useState<string | null>(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null)
  const [error, setError] = useState('')
  const shownModel = locked ?? draft ?? status.model ?? ''
  const warnId = useId()

  async function save(event: FormEvent) {
    event.preventDefault()
    const chosen = shownModel.trim()
    if (!MODEL.test(chosen)) return setError('Enter the model id exactly as OpenRouter lists it, for example openai/gpt-4o-mini.')
    const typed = key.trim()
    setKey('')
    if (!KEY.test(typed)) return setError('This is not an OpenRouter key. Only OpenRouter keys work here. They start with sk-or- and have no spaces.')
    setBusy('save')
    setError('')
    try {
      update(await client.request<ModelKeyStatus>('/model-key', { method: 'PUT', body: { model: chosen, key: typed }, timeout: 30000 }))
      changed()
    } catch (failure) {
      setError(problem(failure))
    } finally {
      setBusy(null)
    }
  }

  async function remove() {
    setBusy('remove')
    setError('')
    try {
      update(await client.request<ModelKeyStatus>('/model-key', { method: 'DELETE' }))
      changed()
    } catch (failure) {
      setError(problem(failure))
    } finally {
      setBusy(null)
    }
  }

  return <Dialog title="Lab model" close={close} variant="rg-key-dialog">
    <p role="status" className={'rg-key-state' + (status.state === 'active' ? ' rg-key-on' : '')}>{describe(status)}</p>
    {status.notice && <p role="status" className="rg-note">{status.notice}</p>}
    <form className="rg-key-form" onSubmit={save}>
      <p className="rg-key-provider">Provider <b>OpenRouter</b></p>
      <p className="rg-key-only"><b>Only an OpenRouter key works here.</b> Keys from OpenAI, Anthropic, Google or any other provider are refused. Create one at openrouter.ai under Keys.</p>
      <label>Model id
        <input value={shownModel} readOnly={!!locked || !!busy} required maxLength={200} autoComplete="off" spellCheck={false}
          autoCapitalize="none" placeholder="openai/gpt-4o-mini" onChange={e => setDraft(e.target.value)} />
      </label>
      {locked && <small>This seat was started with this model. End the seat to change it.</small>}
      {!locked && <p className="rg-note">Choose a model that answers directly, such as openai/gpt-4o-mini. Reasoning models think before they answer and often use up the lab's 1200 output tokens first, so model commands fail. Free models (ids ending in :free) allow only a few dozen requests a day, and one evaluation sends at least one request per question.</p>}
      <label>OpenRouter API key
        <input type="password" value={key} readOnly={!!busy} required maxLength={300} autoComplete="off" spellCheck={false}
          autoCapitalize="none" placeholder="sk-or-…" onChange={e => setKey(e.target.value)} />
      </label>
      {error && <p role="alert" className="rg-key-error">{error}</p>}
      <p className="rg-note">Your key is checked with one short request, then held in the lab server's memory for your next or current seat only. It is never written to a file, shown again or sent into your seat.</p>
      <div className="rg-key-warn" role="note" aria-labelledby={warnId}>
        <p id={warnId}><b>Your key does not stay. You will need to add it again when:</b></p>
        <ul>
          <li>this seat ends, whether you end it, it stops after a while with no activity, or it reaches its time limit</li>
          <li>you start a new seat, because each seat needs the key added again</li>
          <li>30 minutes pass after saving and no seat has started</li>
          <li>the lab server restarts</li>
          <li>OpenRouter rejects the key, for example after you revoke it</li>
        </ul>
        <p>The model cannot be changed while a seat runs. End the seat to switch. Model calls are billed to your OpenRouter account, so set a credit limit on the key. Without a key the lab works offline, and graded checks never use your model.</p>
      </div>
      <div className="rg-actions">
        {status.state && status.state !== 'none' && <button type="button" className="rg-button" disabled={!!busy} onClick={() => void remove()}>
          {busy === 'remove' ? 'Removing…' : 'Remove key'}
        </button>}
        <button type="submit" className="rg-button rg-primary" disabled={!!busy || !key}>
          {busy === 'save' ? 'Checking key…' : 'Save key'}
        </button>
      </div>
    </form>
  </Dialog>
}
