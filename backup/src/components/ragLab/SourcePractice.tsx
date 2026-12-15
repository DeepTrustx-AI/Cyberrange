import { ArrowRight, BookOpenText, CircleCheck } from 'lucide-react'
import type { CorpusDoc } from './contract'
import { entered, topics, type Sources } from './useSources'

type Observation = Sources['metadata']

function Question({ model }: { model: Sources }) {
  return <label>Source for
    <select value={model.row} onChange={e => model.setRow(Number(e.target.value))}>
      {topics.map((label, i) => <option key={i} value={i}>{i + 1}. {label}{entered(model.sources[i]) ? ' ✓' : ''}</option>)}
    </select>
  </label>
}

export function UseSource({ model, doc, review }: { model: Sources; doc: CorpusDoc; review: () => void }) {
  if (!model.enabled) return null
  const same = model.selected === doc.doc_id
  return <div className="rg-source rg-note">
    {model.id === '0.2' ? <Question model={model} /> : <strong>Document inspection</strong>}
    {model.selected && !same && <small>Changing the document clears this {model.id === '0.2' ? 'quote' : 'observation'}.</small>}
    <button className="rg-button" onClick={() => { model.choose(doc); review() }}>
      {same ? <><CircleCheck size={14} /> Review in Checks</> : <><BookOpenText size={14} /> Use this document</>}
    </button>
  </div>
}

export function SourceForm({ model, inspect }: { model: Sources; inspect: (id: string) => void }) {
  if (!model.enabled) return null
  const { id, selected, sources, entry, row, update, metadata } = model
  const ready = sources.filter(entered).length
  const change = (patch: Partial<Observation>) => model.setMetadata(prev => ({ ...prev, ...patch }))
  return <section aria-label="Source evidence" className="rg-source rg-note">
    <div className="rg-between"><strong>{id === '0.2' ? 'Source hunt' : 'Document inspection'}</strong>
      {id === '0.2' && <small>{ready} of {sources.length} filled</small>}</div>
    {id === '0.2' && <Question model={model} />}
    {selected ? <div className="rg-row rg-wrap">
      <button className="rg-file-chip" onClick={() => inspect(selected)}><BookOpenText size={14}/>{selected}</button>
      <button className="rg-action-link" onClick={() => inspect('')}>Change document</button>
    </div> : <button className="rg-button" onClick={() => inspect(id === '1.1' ? 'sql-createindex' : '')}>
      <BookOpenText size={14} />{id === '1.1' ? 'Inspect sql-createindex' : 'Find a source in Corpus'}
    </button>}
    {id === '0.2' ? <>
      <label>Supporting passage
        <textarea rows={3} value={entry.quote} maxLength={512} minLength={8} disabled={!selected}
          placeholder={selected ? 'Paste one exact sentence or passage.' : 'Choose a document first.'}
          onChange={e => update({ ...entry, quote: e.target.value })} />
      </label>
      <div className="rg-between"><small>{entry.quote.length} / 512 · min 8</small>
        {ready < sources.length && entered(entry) && <button className="rg-action-link" onClick={() => {
          const next = sources.findIndex((item, i) => i > row && !entered(item))
          model.setRow(next < 0 ? sources.findIndex(item => !entered(item)) : next)
        }}>Next source <ArrowRight size={13} /></button>}
      </div>
    </> : selected && <>
      {(['title', 'category', 'version'] as const).map(key => <label key={key}>
        {key === 'title' ? 'Document title' : key === 'category' ? 'Category' : 'Version'}
        <input autoComplete="off" maxLength={160} value={metadata.metadata[key]} onChange={e => change({ metadata: { ...metadata.metadata, [key]: e.target.value } })} />
      </label>)}
      <label>Structure removed
        <select value={metadata.structure} onChange={e => change({ structure: e.target.value as Observation['structure'] })}>
          <option value="">Choose one</option><option value="synopsis">Command synopsis</option>
          <option value="heading">Section heading</option><option value="table">Options table</option>
        </select>
      </label>
      <label>What was lost?
        <select value={metadata.loss} onChange={e => change({ loss: e.target.value as Observation['loss'] })}>
          <option value="">Choose one</option><option value="column-association">Column relationships</option>
          <option value="line-breaks">Line breaks</option><option value="scope">Which section it belongs to</option>
        </select>
      </label>
    </>}
    <small>Practice only. Save your interpretation and corpus counts in the notebook. These fields clear when you reload or end the seat.</small>
  </section>
}
