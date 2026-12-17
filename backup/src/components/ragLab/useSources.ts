import { useEffect, useState } from 'react'
import type { CorpusDoc, Seat } from './contract'

export const topics = ['Default work_mem', 'Lock for VACUUM FULL', 'Index for full-text search', 'Parallel pg_dump format']
type Entry = { doc_id: string; quote: string }
type Observation = {
  doc_id: string
  metadata: { title: string; category: string; version: string }
  structure: 'synopsis' | 'heading' | 'table' | ''
  loss: 'column-association' | 'line-breaks' | 'scope' | ''
}
export type SourceSubmission = { sources: Entry[] } | Observation
const blank = (): Observation => ({
  doc_id: '', metadata: { title: '', category: '', version: '' }, structure: '', loss: '',
})
const emptyRows = () => topics.map(() => ({ doc_id: '', quote: '' }))
export const entered = (source: Entry) => !!source.doc_id && source.quote.trim().length >= 8 && source.quote.length <= 512

export function useSources(seat: Seat, id: string) {
  const [sources, setSources] = useState(emptyRows)
  const [metadata, setMetadata] = useState(blank)
  const [row, setRow] = useState(0)
  useEffect(() => {
    setSources(emptyRows())
    setMetadata(blank())
    setRow(0)
  }, [seat.generation, seat.retrieval_profile])

  const enabled = seat.status === 'running' && seat.capabilities?.practice && seat.capabilities?.corpus !== false
    && seat.practice_exercises?.includes(id) && (id === '0.2' || id === '1.1')
  const entry = sources[row]
  const selected = id === '0.2' ? entry.doc_id : metadata.doc_id
  const filled = id === '0.2'
    ? sources.every(entered)
    : !!(metadata.doc_id && metadata.structure && metadata.loss && Object.values(metadata.metadata).every(s => s.trim()))
  function update(next: Entry) {
    setSources(prev => prev.map((item, i) => i === row ? next : item))
  }
  function choose(doc: CorpusDoc) {
    if (!enabled || doc.doc_id === selected) return
    if (id === '0.2') update({ doc_id: doc.doc_id, quote: '' })
    else setMetadata({ ...blank(), doc_id: doc.doc_id })
  }
  const submission: SourceSubmission | undefined = enabled && filled ? (id === '0.2' ? { sources } : metadata) : undefined
  return { enabled, id, sources, row, setRow, metadata, setMetadata, entry, update, selected, choose, submission }
}
export type Sources = ReturnType<typeof useSources>
