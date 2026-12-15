import { useEffect, useRef, useState } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState, Prec } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import { python } from '@codemirror/lang-python'
import { HighlightStyle, indentUnit, syntaxHighlighting, StreamLanguage } from '@codemirror/language'
import { yaml } from '@codemirror/legacy-modes/mode/yaml'
import { tags } from '@lezer/highlight'
import { BookOpenText, FileCode2, FolderOpen, Plus, RefreshCw, Save, Search, Trash2 } from 'lucide-react'
import { shortName, type Sheet } from './contract'
import { newPaths, type Files } from './useFiles'
import { Alert, CopyButton, Dialog } from './Primitives'

const syntax = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword], color: '#9AC8FF' },
  { tag: [tags.string, tags.regexp], color: '#A9EAD6' },
  { tag: tags.comment, color: '#A7ABB9', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool, tags.null], color: '#FFE08A' },
  { tag: [tags.function(tags.variableName), tags.definition(tags.variableName)], color: '#FFC9AD' },
])

function Buffer({ files }: { files: Files }) {
  const node = useRef<HTMLDivElement>(null)
  const latest = useRef(files)
  latest.current = files
  const { path } = files.current!
  const editable = !files.detached && files.current!.editable !== false
  useEffect(() => {
    if (!node.current) return
    const code = path.endsWith('.py') ? python() : /\.ya?ml$/.test(path) ? StreamLanguage.define(yaml) : []
    const view = new EditorView({
      parent: node.current,
      doc: latest.current.current!.content,
      extensions: [
        basicSetup, code, syntaxHighlighting(syntax), indentUnit.of(path.endsWith('.py') ? '    ' : '  '),
        EditorView.contentAttributes.of({ 'aria-label': 'Edit ' + path, spellcheck: 'false' }),
        EditorState.readOnly.of(editable === false),
        EditorView.lineWrapping,
        EditorView.theme({
          '&': { height: '100%', fontSize: '13px', backgroundColor: '#10131C', color: '#E4E7F0' },
          '.cm-content': { caretColor: '#FFBD9D', padding: '10px 0' },
          '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.62', overflow: 'auto' },
          '.cm-gutters': { backgroundColor: '#10131C', color: '#969EAF', border: 'none', paddingRight: '8px' },
          '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#1B2130' },
          '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: '#344766' },
          '.cm-cursor': { borderLeftColor: '#FFBD9D' },
        }, { dark: true }),
        Prec.highest(keymap.of([{ key: 'Mod-s', run: () => { void latest.current.save(); return true } }, indentWithTab])),
        EditorView.updateListener.of(event => { if (event.docChanged) latest.current.update(event.state.doc.toString()) }),
      ],
    })
    return () => view.destroy()
  }, [path, editable])
  return <div className="rg-editor-buffer" ref={node} />
}

export function FilePicker({ files, close, pick }: { files: Files; close: () => void; pick: (path: string) => void }) {
  const [filter, setFilter] = useState('')
  const names = [...new Set([...files.dirty, ...(files.index?.files ?? []).map(item => item.path)])]
  const displayed = names.filter(path => path.toLowerCase().includes(filter.trim().toLowerCase()))
  const missing = newPaths.filter(path => !names.includes(path) && path.includes(filter.trim()))
  return <Dialog title="Lab files" close={close} variant="rg-files">
    <div className="rg-row">
      <label className="rg-search"><Search size={16} /><input aria-label="Filter files" placeholder="Find a file" value={filter} onChange={e => setFilter(e.target.value)} /></label>
      <button className="rg-icon" onClick={() => void files.list()} aria-label="Refresh files"><RefreshCw size={16} /></button>
    </div>
    {files.listingError && <Alert retry={() => void files.list()}>{files.listingError}</Alert>}
    <div className="rg-scroll">
      {displayed.map(path => <button key={path} className="rg-file-row" onClick={() => pick(path)}>
        <FileCode2 size={17} /><code>{path}</code>{files.dirty.includes(path) && <small>Unsaved</small>}
      </button>)}
      {missing.length > 0 && <h3>Create a file</h3>}
      {missing.map(path => <button key={path} className="rg-file-row" onClick={() => pick(path)}><Plus size={16} /><code>{path}</code></button>)}
      {!displayed.length && !missing.length && <p>No matching files.</p>}
    </div>
  </Dialog>
}

export default function SourceEditor({ files, sheet, browse, open }: {
  files: Files; sheet: Sheet; browse: () => void; open: (path: string) => void
}) {
  const [discard, setDiscard] = useState('')
  const file = files.current
  const dirty = file && files.dirty.includes(file.path)
  const candidates = [...new Set([...(sheet.exercises ?? []).map(item => item.path), ...sheet.files])]
    .filter(path => newPaths.includes(path) || files.index?.files.some(item => item.path === path))
  return <div className="rg-code-editor">
    {files.problem && <Alert retry={files.detached ? undefined : files.dismiss} label="Dismiss">{files.problem}</Alert>}
    {file ? <>
      <div className="rg-file-header">
        <button className="rg-icon" aria-label="Open files" onClick={browse} disabled={!!files.saving}><FolderOpen size={16} /></button>
        <code title={file.path}>{file.path}</code>
        <span role="status">{files.saving ? 'Saving…' : dirty ? 'Unsaved' : file.editable === false ? 'Read only' : 'Saved'}</span>
        <button className="rg-icon" disabled={!!files.saving || files.detached} aria-label={dirty ? 'Compare with saved file' : 'Reload saved file'} onClick={() => void files.open(file.path, true)}><RefreshCw size={15} /></button>
        {dirty && !files.detached && <button className="rg-icon" aria-label="Discard unsaved edits" title="Discard unsaved edits"
          disabled={!!files.saving || !!files.loading} onClick={() => setDiscard(file.path)}><Trash2 size={15} /></button>}
        {!files.detached && <button disabled={!dirty || !!files.saving || !!files.loading} className="rg-button" onClick={() => void files.save()}><Save size={14} /> Save</button>}
        {files.detached && <CopyButton text={file.content} label="Copy draft" />}
      </div>
      <Buffer key={file.path + ':' + file.reset} files={files} />
    </> : <div className="rg-editor-start rg-scroll">
      <h3>{files.loading ? 'Opening ' + shortName(files.loading) + '…' : 'Open a lab file'}</h3>
      <p>Edits stay here until you save. Use the terminal below to run your work.</p>
      <div className="rg-row rg-wrap">
        <button className="rg-button rg-primary" onClick={browse}><FolderOpen size={16} /> Browse files</button>
        {candidates.slice(0, 3).map(path => <button key={path} className="rg-button" title={path} onClick={() => open(path)}>
          {path === 'my_report.md' ? <BookOpenText size={15} /> : <FileCode2 size={15} />}{shortName(path)}
        </button>)}
      </div>
    </div>}
    {discard && discard === file?.path && <Dialog title="Discard unsaved edits?" close={() => setDiscard('')}>
      <p>This closes the draft of <code>{discard}</code>. Saved files and terminal changes are untouched.</p>
      <div className="rg-actions">
        <button className="rg-button" onClick={() => setDiscard('')}>Keep editing</button>
        <button className="rg-button rg-danger" disabled={!!files.saving || !!files.loading || files.detached}
          onClick={() => { files.discardCurrent(); setDiscard('') }}>Discard draft</button>
      </div>
    </Dialog>}
    {files.compare && file && <Dialog title="Review the saved version" close={files.cancelCompare} variant="rg-conflict">
      <p>Your draft has not been replaced. Compare the versions before choosing which to keep.</p>
      <div className="rg-versions">
        <div><h3>My draft</h3><pre>{file.content}</pre></div>
        <div><h3>Saved in the seat</h3><pre>{files.compare.content}</pre></div>
      </div>
      <div className="rg-actions">
        <button className="rg-button" onClick={() => files.resolveConflict(false)}>Use saved version</button>
        <button className="rg-button rg-primary" onClick={() => files.resolveConflict(true)}>Keep editing my draft</button>
      </div>
    </Dialog>}
  </div>
}
