import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  ArrowLeft, BookOpenText, ChevronDown, CircleHelp, FolderOpen, KeyRound, LayoutGrid, Maximize2,
  Minimize2, Moon, Play, Power, RefreshCw, Sun, Terminal as ShellIcon,
} from 'lucide-react'
import { SegmentedBar } from '../ui/SegmentedBar'
import { type Lab } from './useRagLab'
import { defaultLayout, verifiedIds, nice, profileName, stops, type Layout } from './contract'
import { useFiles } from './useFiles'
import { useChecks } from './useChecks'
import { useSources } from './useSources'
import { Alert, Dialog, Tabs } from './Primitives'
import { Brief, MapDialog, type BriefTab } from './Brief'
import { Introduction, Tour } from './Orientation'
import { LayoutDialog, Splitter } from './Layout'
import { RagLabArt } from './RagLabArt'
import { ProfilePicker } from './ProfilePicker'
import { defaultChoice, hasPracticeHistory, titleOf } from './profiles'
import type { RetrievalProfile } from './contract'
import { Ask, Compare, Corpus } from './Evidence'
import { ModelKeyDialog } from './ModelKey'
import { useModelKey } from './useModelKey'

const SourceEditor = lazy(() => import('./SourceEditor'))
const FilePicker = lazy(() => import('./SourceEditor').then(m => ({ default: m.FilePicker })))
const TerminalDock = lazy(() => import('./TerminalDock'))
type Tool = 'Editor' | 'Ask' | 'Compare' | 'Corpus'
type Modal = 'intro' | 'map' | 'files' | 'layout' | 'help' | 'model' | 'end' | 'discard' | 'leave' | null
type Mode = 'editor' | 'terminal' | 'split'

export function Workspace({ lab, dark, toggle }: { lab: Lab; dark: boolean; toggle: () => void }) {
  const { catalog, prefs, seat, progress, profiles } = lab.data
  const [choice, setChoice] = useState<{ epoch: number; profile: RetrievalProfile }>()
  const selected = choice && choice.epoch === profiles?.epoch &&
    profiles.options.some(option => option.id === choice.profile && option.available)
    ? choice.profile : defaultChoice(profiles)
  const { client, remember, refresh, writing, change } = lab
  const [sheetId, setSheetId] = useState(prefs.exercise_id)
  const [modal, setModal] = useState<Modal>(prefs.intro_seen ? null : 'intro')
  const modelKey = useModelKey(client, (seat.generation ?? '') + ':' + seat.status)
  const [tour, setTour] = useState<number | null>(prefs.intro_seen && !prefs.tour_seen ? 0 : null)
  const [layout, setLayout] = useState<Layout>({ ...defaultLayout, ...prefs.layout })
  const [tool, setTool] = useState<Tool>('Editor')
  const [tab, setTab] = useState<BriefTab>('Brief')
  const [mobile, setMobile] = useState<'Guide' | 'Workspace'>('Guide')
  const [mode, setMode] = useState<Mode>('split')
  const [doc, setDoc] = useState('')
  const [passage, setPassage] = useState<{ scope: string; id: string }>()
  const files = useFiles(client, seat)
  const checks = useChecks(client, files, progress, lab.reloadProgress, seat)
  const scope = [seat.generation, seat.workspace_revision, files.index?.workspace_revision ?? seat.workspace_revision,
    seat.active_config, seat.generation_mode, seat.retrieval_profile].join(':')
  const evidence = passage?.scope === scope ? passage.id : undefined
  const setEvidence = (id?: string) => setPassage(id ? { id, scope } : undefined)
  const sheet = catalog.labs.find(item => item.id === sheetId) ?? catalog.labs[0]
  const sources = useSources(seat, sheet.id)
  const module = catalog.modules.find(item => item.id === sheet.module)
  const verified = useMemo(() => verifiedIds(progress), [progress])
  const completed = catalog.labs.filter(item => verified.has(item.id)).length
  const practiced = progress.exercises.filter(hasPracticeHistory).length
  const active = seat.status === 'running'
  const invalidConfig = active && seat.stage === 'configuration_unavailable'
  const runtimeError = active && seat.stage === 'runtime_error'
  const configPath = seat.active_config === 'final' ? 'config/final.yaml' : 'config/default.yaml'
  const editorOnly = active && !invalidConfig && (seat.runtime_ready === false || seat.stage === 'editor_only')
  const starting = seat.status === 'queued' || seat.status === 'starting'
  const stoppable = active || starting
  const locked = writing || seat.status === 'stopping'
  const startDisabled = locked || starting || !!files.dirty.length || files.detached ||
    ((!profiles?.can_start || profiles.active !== null || !selected))
  function begin() {
    if (startDisabled) return
    if (mode === 'terminal') setMode('split')
    if (mobile === 'Guide' && window.matchMedia('(max-width: 900px)').matches) {
      setMobile('Workspace')
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.rg-profiles input:checked')?.focus())
      return
    }
    void change('start', selected)
  }
  const target = tour === null ? '' : stops[tour][0]
  const visibleMobile = !target ? mobile : ['brief', 'checks', 'map'].includes(target) ? 'Guide' : 'Workspace'
  const shownMode = target ? 'split' : mode
  const preview = target === 'layout'
  const seatLabel = active ? 'End Seat' : starting ? 'Cancel start' : seat.status === 'stopping' ? 'Ending…' : 'Start Seat'
  const close = () => setModal(null)
  const saveLayout = (next: Layout) => {
    setLayout(next)
    remember({ layout: next })
  }
  const select = (id: string) => {
    setSheetId(id)
    setTab('Brief')
    setEvidence(undefined)
    setMobile('Guide')
    close()
    remember({ exercise_id: id })
  }
  function activate(next: Tool) {
    setTool(next)
    setMobile('Workspace')
    if (mode === 'terminal') setMode('split')
  }
  function inspect(id: string) {
    setDoc(id)
    activate('Corpus')
  }
  function reviewSource() {
    setTab('Checks')
    setMobile('Guide')
    requestAnimationFrame(() => document.querySelector('.rg-brief .rg-source')?.scrollIntoView({ block: 'nearest' }))
  }
  function open(path: string) {
    close()
    activate('Editor')
    void files.open(path)
  }
  function startTour() {
    close()
    setTour(0)
  }
  function exitTour() {
    setTour(null)
    remember({ tour_seen: true })
  }
  function leave() {
    window.location.assign('/labs')
  }
  useEffect(() => {
    setDoc('')
    setPassage(undefined)
    setTool('Editor')
    setMode('split')
    if (!active) setModal(m => m === 'files' || m === 'end' ? null : m)
  }, [seat.generation, active])
  const showBuffers = active || files.detached && !!files.current
  const style = { '--guide-width': layout.width + '%', '--editor-height': layout.height + '%' } as CSSProperties
  const start = <button className="rg-button rg-primary" disabled={startDisabled} onClick={begin}>
    <Play size={14} />{locked || starting ? 'Preparing seat…' : 'Start Seat'}
  </button>
  return <>
    <header className="rg-header">
      {<button className="rg-icon" aria-label="Back to labs" onClick={() => files.dirty.length ? setModal('leave') : leave()}><ArrowLeft size={17} /></button>}
      <div className="rg-brand"><RagLabArt /><h1>{catalog.title}</h1></div>
      <button className="rg-map-trigger" data-tour="map" onClick={() => setModal('map')} aria-label="Open lab map">
        <span>{sheet.id}</span><b>{sheet.title}</b><ChevronDown size={15} />
      </button>
      <div className="rg-progress">
        {seat.profile !== 'model' ? <span className="rg-history">Practice history: {practiced} {practiced === 1 ? 'lab' : 'labs'}</span> : <>
          <div className="rg-between"><span>{module?.title}</span><b>{completed}/{catalog.labs.length} verified</b></div>
          <SegmentedBar done={completed} total={catalog.labs.length} maxSegments={34} label="Verified labs" />
        </>}
      </div>
      <div className="rg-header-actions">
        {active && <span className="rg-profile">{profileName(seat)}</span>}
        {modelKey.status.available && <button className={'rg-button' + (modelKey.status.state === 'active' ? ' rg-key-active' : '')}
          title="Lab model" aria-label="Lab model" onClick={() => { void modelKey.reload(); setModal('model') }}>
          <KeyRound size={16} /><span>Lab model</span>
        </button>}
        <button className="rg-button rg-layout-control" title="Workspace layout" aria-label="Workspace layout" onClick={() => setModal('layout')}>
          <LayoutGrid size={16} /><span>Layout</span>
        </button>
        <button className="rg-button" onClick={() => setModal('help')} aria-label="Help" title="Help"><CircleHelp size={16} /><span>Help</span></button>
        <button className="rg-icon" aria-label={dark ? 'Use light mode' : 'Use dark mode'} onClick={toggle}>
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button data-tour="seat" className={'rg-button ' + (stoppable ? 'rg-end' : 'rg-primary')} disabled={stoppable ? locked : startDisabled}
          title={!stoppable && selected ? 'Start with ' + titleOf(selected) : undefined}
          onClick={() => stoppable ? setModal('end') : begin()}>
          {stoppable ? <Power size={14} /> : <Play size={14} />}{writing ? 'Updating…' : seatLabel}
        </button>
      </div>
    </header>
    <div className="rg-mobile-head">
      <Tabs label="Working area" options={['Guide', 'Workspace']} active={visibleMobile} select={setMobile} />
      {active && <small>{profileName(seat)}</small>}
    </div>
    {lab.notice && <Alert retry={() => void refresh()} label="Check status">{lab.notice}</Alert>}
    {lab.prefsIssue && <Alert retry={() => void lab.writePrefs()}>{lab.prefsIssue}</Alert>}
    {invalidConfig && <div role="status" className="rg-state-notice">
      <span>{seat.message || <>Fix and save <code>{configPath}</code> to use Ask and Checks.</>}</span>
      <div className="rg-row">
        <button disabled={!!files.saving || files.detached} onClick={() => open(configPath)}>Edit file</button>
        {catalog.version !== '1.0.0' && seat.active_config && <button disabled={locked || !!files.saving || !!files.dirty.length || files.detached} onClick={() => void change('reload')}>Retry load</button>}
      </div>
    </div>}
    {runtimeError && <div role="status" className="rg-state-notice">
      <span>Retrieval is unavailable. Save your edits before retrying. Checks are paused.</span>
      {catalog.version !== '1.0.0' && <button disabled={locked || !!files.saving || !!files.dirty.length || files.detached} onClick={() => void change('reload')}>Retry runtime</button>}
    </div>}
    {active && !invalidConfig && !runtimeError && (editorOnly || seat.message) && <div className="rg-state-notice" role="status">
      <span>{seat.message || 'Editor only. The isolated runtime is unavailable.'}</span>
      <button onClick={() => void refresh()}><RefreshCw size={13} /> Check status</button>
    </div>}
    {files.detached && !!files.dirty.length && <Alert retry={() => setModal('discard')} label="Review drafts">Seat changed. Copy your unsaved edits before opening another file.</Alert>}
    <div className={'rg-body' + (layout.swapped ? ' rg-swapped' : '') + (preview ? ' rg-preview-resize' : '')}
      data-mobile={visibleMobile} data-mode={shownMode} style={style}>
      <Brief key={sheet.id} {...{ sheet, client, catalog, seat, profiles, files, checks, progress, verified, tab, setTab, evidence, sources, inspect, select, open }}
        reload={() => void change('reload')} locked={locked}
        browse={() => setModal('map')} showAsk={() => activate('Ask')} showCompare={() => activate('Compare')} />
      <Splitter axis="width" layout={layout} preview={setLayout} save={saveLayout} />
      <div className="rg-work" data-tour="layout">
        <section className="rg-pane rg-work-top" aria-label="Editor and evidence" data-tour="editor">
          <div className="rg-pane-head">
            <div data-tour="evidence"><Tabs options={['Editor', 'Ask', 'Compare', 'Corpus']} label="Workspace views" active={tool} select={activate} /></div>
            <div className="rg-row">
              <button className="rg-icon" title="Lab files" aria-label="Lab files" disabled={!showBuffers || !!files.saving}
                onClick={() => setModal('files')}><FolderOpen size={16} /></button>
              <button className="rg-icon" title="Open notebook" aria-label="Open notebook" disabled={!active || !!files.saving || files.detached}
                onClick={() => open('my_report.md')}><BookOpenText size={16} /></button>
              <button className="rg-icon" aria-label={mode === 'editor' ? 'Restore split view' : 'Expand editor'}
                onClick={() => setMode(mode === 'editor' ? 'split' : 'editor')}>{mode === 'editor' ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
            </div>
          </div>
          {!showBuffers ? <div className="rg-start rg-scroll rg-launch">
            <RagLabArt />
            <div>
              <h2>{starting ? 'Preparing your seat' : seat.status === 'failed' ? 'Seat could not start' : seat.status === 'stopping' ? 'Ending your seat' : 'Ready for ' + sheet.id + '?'}</h2>
              {(seat.message || starting || seat.status === 'stopping') &&
                <p role="status">{seat.message || (starting ? nice(seat.stage || seat.status) : seat.status === 'stopping' ? 'Waiting for confirmation…' : 'Start a seat to open your files and tools.')}</p>}
              {profiles && !starting && seat.status !== 'stopping' && <ProfilePicker menu={profiles}
                selected={selected} locked={locked} retry={() => void refresh()}
                choose={profile => setChoice({ profile, epoch: profiles.epoch })} />}
              {!starting && seat.status !== 'stopping' && start}
            </div>
          </div> : <>
            <div className="rg-tool" hidden={tool !== 'Editor'}><Suspense fallback={<p>Loading editor…</p>}>
              <SourceEditor files={files} sheet={sheet} browse={() => setModal('files')} open={open} />
            </Suspense></div>
            {active && <div key={seat.generation} className="rg-tool" hidden={tool === 'Editor'}>
              <div className="rg-tool" hidden={tool !== 'Ask'}>
                <Ask client={client} seat={seat} scope={scope} labId={sheet.id} selected={evidence} choose={setEvidence} review={reviewSource}
                  inspect={inspect} />
              </div>
              <div className="rg-tool" hidden={tool !== 'Compare'}><Compare client={client} active={tool === 'Compare'} seat={seat} files={files} labId={sheetId} /></div>
              <div className="rg-tool" hidden={tool !== 'Corpus'}>{seat.capabilities?.corpus === false || editorOnly ? <p className="rg-evidence">The corpus is unavailable in this seat.</p> : <Corpus client={client} active={tool === 'Corpus'} docId={doc} open={setDoc} sources={sources} review={reviewSource} />}</div>
            </div>}
          </>}
        </section>
        <Splitter axis="height" layout={layout} preview={setLayout} save={saveLayout} />
        <section className="rg-pane rg-terminal" data-tour="terminal" aria-label="Lab terminal">
          {active && seat.capabilities?.terminal && seat.generation ? <Suspense fallback={<p>Loading terminal…</p>}>
            <TerminalDock client={client} key={seat.generation} expanded={mode === 'terminal'} expand={() => setMode(mode === 'terminal' ? 'split' : 'terminal')} />
          </Suspense> : <>
            <div className="rg-pane-head"><h3><ShellIcon size={16} /> Terminal</h3></div>
            <div className="rg-terminal-prompt"><p>{active ? 'The isolated terminal is unavailable for this seat.' : starting ? 'Waiting for the seat…' : 'Start a seat to check terminal access.'}</p></div>
          </>}
        </section>
      </div>
    </div>
    {modal === 'intro' && <Introduction done={tourRequested => {
      remember({ intro_seen: true, tour_seen: !tourRequested })
      if (tourRequested) startTour()
      else close()
    }} />}
    {tour !== null && <Tour step={tour} move={setTour} done={exitTour} />}
    {modal === 'map' && <MapDialog {...{ catalog, sheet, verified, progress, seat, close }} choose={select} />}
    {modal === 'layout' && <LayoutDialog layout={layout} close={close} save={saveLayout} />}
    {modal === 'files' && <Suspense fallback={null}><FilePicker files={files} close={close} pick={open} /></Suspense>}
    {modal === 'model' && <ModelKeyDialog client={client} status={modelKey.status} update={modelKey.setStatus}
      close={close} changed={() => void refresh()} />}
    {modal === 'help' && <Dialog title="Lab help" close={close}>
      <p>Each brief opens into full instructions. Follow the modules in order and write down what each change did in <code>my_report.md</code>.</p>
      <p>Save with Ctrl or ⌘ + S. To leave the editor with the keyboard, press Escape, then Tab.</p>
      <p>Sample uses a small reading set. Curated uses a larger one. Both select passages instead of calling a model. Save your files, end your seat, then choose a reading set to switch. Earlier checks remain in Attempts.</p>
      <div className="rg-actions">
        <button className="rg-button" onClick={() => setModal('intro')}>Replay introduction</button>
        <button className="rg-button rg-primary" onClick={startTour}>Take the tour</button>
      </div>
    </Dialog>}
    {modal === 'end' && <Dialog title={starting ? 'Cancel seat startup?' : 'End this seat?'} close={close}>
      <p>Running commands and both terminals will stop. Save your work first. Your next seat opens the saved assignment files.</p>
      {!!files.dirty.length && <>
        <p>Open each draft to save or discard it first.</p>
        <div className="rg-scroll">{files.dirty.map(path => <button className="rg-file-row" key={path} onClick={() => open(path)}>{path}</button>)}</div>
      </>}
      {!!checks.pending && <p>A check is still in progress. Confirm the result in Attempts before ending your seat.{checks.error && ' Ending now may interrupt the check.'}</p>}
      <div className="rg-actions">
        <button className="rg-button" onClick={close}>Keep working</button>
        <button className="rg-button rg-danger" disabled={locked || !!files.saving || !!files.dirty.length || checks.sending || (!!checks.pending && !checks.error)}
          onClick={() => { close(); void change('end') }}>{seatLabel}</button>
      </div>
    </Dialog>}
    {modal === 'discard' && <Dialog title="Unsaved drafts" close={close}>
      <p>Your original seat is no longer attached. Open each draft and copy your work before discarding it.</p>
      {files.dirty.map(path => <button key={path} className="rg-file-row" onClick={() => open(path)}>{path}</button>)}
      <div className="rg-actions"><button className="rg-button" onClick={close}>Cancel</button>
        <button className="rg-button rg-danger" onClick={() => { files.discardDetached(); close() }}>Discard all drafts</button></div>
    </Dialog>}
    {modal === 'leave' && <Dialog title="Leave with unsaved changes?" close={close}>
      <p>Leaving the lab discards open drafts. Save your changes first if you want to keep them.</p>
      <div className="rg-actions"><button className="rg-button" onClick={close}>Keep editing</button>
        <button className="rg-button rg-danger" onClick={leave}>Leave lab</button></div>
    </Dialog>}
  </>
}
