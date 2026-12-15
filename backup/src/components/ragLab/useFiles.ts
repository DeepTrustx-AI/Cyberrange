import { useCallback, useEffect, useRef, useState } from 'react'
import { errorText, fileUrl, RagLabError, type Client, type FileList, type Seat, type SourceFile } from './contract'

export const newPaths = ['my_report.md', 'config/final.yaml', 'config/my_module03.yaml', 'evaluation/datasets/my_questions.jsonl', 'evaluation/datasets/my_security.jsonl']
type Draft = SourceFile & { saved: string; reset: number }
const changed = (d: Draft) => d.revision === null || d.saved !== d.content

export function useFiles(client: Client, seat: Seat) {
  const [index, setIndex] = useState<FileList>()
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [path, setPath] = useState('')
  const [problem, setProblem] = useState('')
  const [listingError, setListingError] = useState('')
  const [loading, setLoading] = useState('')
  const [saving, setSaving] = useState('')
  const [compare, setCompare] = useState<SourceFile>()
  const ready = seat.status === 'running' && Boolean(seat.generation)
  const listRequest = useRef<AbortController | null>(null)
  const readRequest = useRef<AbortController | null>(null)
  const writeRequest = useRef<AbortController | null>(null)
  const buffers = useRef(drafts)
  buffers.current = drafts
  const current = drafts[path]
  const dirty = Object.values(drafts).filter(changed).map(item => item.path)
  const generation = useRef(seat.generation)
  const detached = generation.current !== seat.generation

  const list = useCallback(async () => {
    if (!ready) return
    listRequest.current?.abort()
    const controller = new AbortController()
    listRequest.current = controller
    setListingError('')
    try {
      const result = await client.request<FileList>('/workspace/files', { signal: controller.signal })
      if (controller.signal.aborted) return
      if (!Array.isArray(result.files)) throw new RagLabError(502, 'The file list was incomplete.')
      setIndex(result)
      return result
    } catch (e) {
      if (!controller.signal.aborted) setListingError(errorText(e))
    }
  }, [client, ready])

  useEffect(() => {
    setIndex(undefined)
    if (ready) void list()
    return () => {
      listRequest.current?.abort()
      readRequest.current?.abort()
      writeRequest.current?.abort()
    }
  }, [list, ready])

  useEffect(() => {
    if (generation.current === seat.generation) return
    setLoading('')
    setSaving('')
    setCompare(undefined)
    if (dirty.length) {
      setProblem('The seat changed. Copy your unsaved work before reconnecting the editor.')
      return
    }
    generation.current = seat.generation
    setDrafts({})
    setPath('')
    setProblem('')
  }, [seat.generation, dirty.length])

  useEffect(() => {
    if (!dirty.length) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty.length])

  async function open(target: string, refresh = false) {
    if (saving || compare) return
    if (drafts[target] && !refresh && (changed(drafts[target]) || detached)) {
      readRequest.current?.abort()
      setLoading('')
      setPath(target)
      return
    }
    if (!ready || detached || !target) return
    const controller = new AbortController()
    readRequest.current?.abort()
    readRequest.current = controller
    setProblem('')
    setLoading(target)
    try {
      const read = (p: string) => client.request<SourceFile>(fileUrl(p), { signal: controller.signal })
      let doc: SourceFile
      try {
        doc = await read(target)
      } catch (e) {
        if (!(e instanceof RagLabError) || e.status !== 404) throw e
        if (!newPaths.includes(target)) throw e
        const template = target === 'my_report.md' ? (await read('labs/REPORT_TEMPLATE.md')).content : ''
        doc = { path: target, content: template, revision: null, editable: true, workspace_revision: index?.workspace_revision ?? '' }
      }
      if (controller.signal.aborted) return
      if (doc.path !== target || typeof doc.content !== 'string') throw new RagLabError(502, 'The file returned did not match the one requested.')
      if (buffers.current[target] && changed(buffers.current[target])) {
        setCompare(doc)
        return
      }
      const canEdit = doc.editable ?? index?.files.find(item => item.path === target)?.editable ?? true
      setDrafts(prev => ({ ...Object.fromEntries(Object.entries(prev).filter(([,item]) => changed(item))),
        [target]: { ...doc, editable: canEdit, saved: doc.content, reset: (prev[target]?.reset ?? 0) + 1 } }))
      setPath(target)
    } catch (e) {
      if (!controller.signal.aborted) setProblem(errorText(e))
    } finally {
      if (!controller.signal.aborted) setLoading('')
    }
  }

  function update(content: string) {
    setDrafts(all => all[path] ? { ...all, [path]: { ...all[path], content } } : all)
  }

  function discardCurrent() {
    if (!current || saving || loading || compare || detached || !changed(current)) return
    setDrafts(all => Object.fromEntries(Object.entries(all).filter(([name]) => name !== path)))
    setPath('')
    setProblem('')
  }

  function resolveConflict(keepMine: boolean) {
    if (!compare) return
    const disk = compare
    setDrafts(all => ({ ...all, [disk.path]: { ...disk, saved: disk.content, content: keepMine ? all[disk.path].content : disk.content, reset: all[disk.path].reset + 1 } }))
    setCompare(undefined)
    setProblem('')
  }

  async function save() {
    if (loading || !current || !changed(current) || !ready || detached || compare || writeRequest.current || current.editable === false) return
    const size = new TextEncoder().encode(current.content).length
    if (size > 262144) {
      setProblem('File exceeds 256 KiB. Shorten it before saving; your draft is still open.')
      return
    }
    const controller = new AbortController()
    writeRequest.current = controller
    setSaving(path)
    setProblem('')
    try {
      const response = await client.request<SourceFile>(fileUrl(path), {
        method: 'PUT', body: { content: current.content, revision: current.revision }, signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (response.path !== path || response.revision == null || response.content !== current.content) {
        throw new RagLabError(502, 'Save was not confirmed. Compare against the current file before retrying.')
      }
      setDrafts(all => ({ ...all, [path]: {
        ...all[path], saved: current.content, revision: response.revision, workspace_revision: response.workspace_revision,
      } }))
      const file = { path, size, revision: response.revision, editable: current.editable }
      setIndex(prev => prev && ({
        workspace_revision: response.workspace_revision,
        files: prev.files.some(f => f.path === path)
          ? prev.files.map(item => item.path === path ? file : item)
          : [...prev.files, file].sort((a,b) => a.path.localeCompare(b.path)),
      }))
    } catch (e) {
      if (controller.signal.aborted) return
      if (e instanceof RagLabError && e.status === 409) {
        const disk = await client.request<SourceFile>(fileUrl(path), { signal: controller.signal }).catch(() => null)
        if (controller.signal.aborted) return
        if (disk?.path === path && disk.revision !== current.revision) { setCompare(disk); return }
      }
      setProblem('Your draft is still open. ' + errorText(e))
    } finally {
      if (writeRequest.current === controller) {
        writeRequest.current = null
        setSaving('')
      }
    }
  }

  return {
    index, list, current, open, update, save, loading, saving, problem, listingError, compare,
    discardCurrent, resolveConflict, cancelCompare: () => setCompare(undefined), dismiss: () => setProblem(''),
    dirty, detached, discardDetached: () => { if (detached) setDrafts({}) },
  }
}
export type Files = ReturnType<typeof useFiles>
