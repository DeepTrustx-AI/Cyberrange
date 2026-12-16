import { useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpenText, ChevronRight, CircleCheck, Clock3, FileCode2, ListTree, RefreshCw } from 'lucide-react'
import { SegmentedBar } from '../ui/SegmentedBar'
import { nice, publishedScore, shortName, type Check, type Client, type Catalog, type Progress, type Seat, type Sheet } from './contract'
import { Alert, Dialog, GuideText, Inline, Tabs } from './Primitives'
import type { Checks } from './useChecks'
import { SourceForm } from './SourcePractice'
import type { Sources } from './useSources'
import { newPaths, type Files } from './useFiles'
import { notebookEnabled, practiceKind, practiceSummary, preflights, studyNames } from './practice'
import { ReferenceStudy } from './Studies'
import { NotebookLinks } from './Notebook'
import { GradePanel } from './GradePanel'
import { PracticeLab } from './PracticeLab'
import { offersPracticeLab } from './practiceAvailability'
import type { ProfileMenu } from './contract'
import { hasPracticeHistory, isProfile, profileHint, sameSeat, titleOf } from './profiles'

export function MapDialog({ catalog, sheet, verified, progress, seat, close, choose }: {
  catalog: Catalog; sheet: Sheet; verified: ReadonlySet<string>; progress: Progress; seat: Seat; close: () => void; choose: (id: string) => void
}) {
  const practiced = new Set(progress.exercises.filter(hasPracticeHistory).map(row => row.exercise_id))
  return <Dialog title="Lab map" close={close} variant="rg-map">
    {seat.status === 'running' && seat.profile === 'sample' && <p className="rg-caption">{practiceSummary(seat, catalog.labs.map(lab => lab.id))}. A check covers the listed criteria, not the entire lab.</p>}
    <div className="rg-scroll">{catalog.modules.map(module => {
      const lessons = catalog.labs.filter(lab => lab.module === module.id)
      const done = lessons.filter(lab => verified.has(lab.id)).length
      return <details key={module.id} open={module.id === sheet.module}>
        <summary><ChevronRight size={16} /><span>{module.id} · {module.title}</span>
          {seat.profile !== 'model' ? <small>{lessons.filter(lab => practiced.has(lab.id)).length} practiced</small> : <small>{done} / {lessons.length}</small>}
        </summary>
        {seat.profile === 'model' && <SegmentedBar done={done} total={lessons.length} label={module.title + ' progress'} />}
        {lessons.map(lab => {
          const completed = verified.has(lab.id)
          const available = practiceKind(seat, lab.id) ?? (notebookEnabled(seat, lab.id) ? 'Notebook' : undefined)
          return <button className="rg-sheet-link" key={lab.id} aria-current={lab.id === sheet.id ? 'step' : undefined} onClick={() => choose(lab.id)}>
            <span>{lab.id}</span><span>{lab.title}</span>
            {completed ? <CircleCheck aria-label="Verified" size={16} /> : <small data-practiced={practiced.has(lab.id)}>{practiced.has(lab.id) ? 'Practiced' : available ?? lab.minutes + 'm'}</small>}
          </button>
        })}
      </details>
    })}</div>
  </Dialog>
}

function CheckReceipt({ entry, seat, revision }: { entry: Check; seat: Seat; revision?: string }) {
  const scoped = (isProfile(entry.retrieval_profile) && Number.isSafeInteger(entry.profile_epoch) &&
    (entry.profile_epoch ?? 0) > 0 && typeof entry.workspace_revision === 'string' && !!entry.workspace_revision &&
    (entry.mode === 'practice' || (entry.mode === 'submit' && entry.exercise_id === '8.2')))
  const same = sameSeat(entry, seat) && !!revision && entry.workspace_revision === revision
  const recorded = isProfile(entry.retrieval_profile) && entry.proof_verified === true && scoped
    ? titleOf(entry.retrieval_profile) : null
  const time = new Date(entry.created_at)
  const criteria = Array.isArray(entry.criteria) ? entry.criteria : []
  const unverified = entry.status === 'passed' && (!scoped || entry.proof_verified !== true || !criteria.length || !criteria.every(item => item?.passed === true))
  const label = entry.exercise_id in studyNames ? 'Reference study' :
    entry.exercise_id in preflights ? (entry.criteria?.some(item => item.id === 'development') ? 'Public development check' : 'Preflight') : 'Practice'
  const status = unverified ? 'not_graded' : entry.status
  return <article className="rg-receipt" data-scope={!same ? 'previous' : 'saved'}>
    {recorded && <div className="rg-history">
      {recorded} · {same ? 'Saved version checked in this seat' : 'Earlier result, not a check of your current files'}
    </div>}
    <div className="rg-between">
      <strong>{entry.mode === 'practice' ? label : entry.mode === 'verify' ? 'Verification' : 'Submission'}</strong>
      <span data-result={status}>{nice(status)}</span>
    </div>
    {unverified ? <p>This result is missing its proof or criteria. Refresh attempts before continuing.</p> : entry.message && <p>{entry.message}</p>}
    {!unverified && !!criteria.length && <ul>{criteria.map(item => <li key={item.id}>
      <b>{item.passed ? 'Met' : 'Pending'}:</b> {item.message || nice(item.id)}
    </li>)}</ul>}
    {!unverified && entry.mode === 'submit' && entry.proof_verified === true && typeof entry.score === 'number' && typeof entry.max_score === 'number' &&
      <p><b>Score {entry.score} of {entry.max_score}</b>{typeof entry.awarded === 'number' && ` · ${entry.awarded} points`}</p>}
    {!unverified && scoped && entry.proof_verified === true && <p className="rg-caption">Receipt signature verified.{entry.mode === 'practice' && ''}</p>}
    <small>{Number.isNaN(time.valueOf()) ? '' : time.toLocaleString()} · {entry.check_id.slice(0, 12)}</small>
  </article>
}

function Verification({ sheet, seat, files, client, checks, progress, verified, evidence, showAsk, sources, inspect, locked }: BriefProps) {
  const [confirm, setConfirm] = useState(false)
  const [development, setDevelopment] = useState(false)
  const hasSeat = seat.status === 'running'
  const entries = checks.checks.filter(item => item.exercise_id === sheet.id)
  const activeEntry = entries.find(item => sameSeat(item, seat))
  const revision = files.dirty.length || files.detached ? undefined : files.index?.workspace_revision
  const blocked = !hasSeat || locked || files.detached || !!files.dirty.length || !!files.saving || checks.sending || !!checks.pending || checks.uncertain
  const requiresSource = sheet.id === '0.2' || sheet.id === '1.1'
  const kind = practiceKind(seat, sheet.id)
  const practice = !!kind && (!requiresSource || !!sources.enabled)
  const preflight = kind === 'Preflight'
  const stale = seat.active_config === 'final' && seat.config_reloaded === false
  const configured = sheet.id === '1.3' || (seat.active_config === 'final' && !stale)
  const canEvaluate = preflight && sheet.id === '8.2' && seat.retrieval_profile === 'sample' && seat.capabilities.dev_evaluation === true
  const notebook = notebookEnabled(seat, sheet.id)
  const scope = [seat.generation, seat.retrieval_profile, seat.workspace_revision, files.index?.workspace_revision].join(':')
  const final = sheet.id === '8.2'
  const report = sheet.id === '8.3'
  const graded = !final && !report && seat.profile === 'model' && !!seat.capabilities?.verify
  const selectEvidence = sheet.id === '0.1'
  const submit = final && !!seat.capabilities?.submit
  const verifiedFinal = verified.has('8.2')
  const grade = (final || report) && verifiedFinal ? publishedScore(progress) : ''
  const canRun = hasSeat && (practice || graded || submit || notebook)
  return <>
    <h3>What to show</h3>
    <ul className="rg-list">{sheet.checklist?.map((item, i) => <li key={i}><Inline text={item} /></li>)}</ul>
    {selectEvidence && <div className="rg-note">
      <p>{evidence ? 'Selected passage: ' + evidence : 'Use Ask to inspect a result, then choose the passage that supports it.'}</p>
      <button className="rg-button" onClick={showAsk}>{evidence ? 'Review selection' : 'Open Ask'}</button>
    </div>}
    {practice && requiresSource && <SourceForm model={sources} inspect={inspect} />}
    {report && <>
      <p>Write your own report in <code>my_report.md</code>. Manual review is separate from the automated score.</p>
    </>}
    {final && <p>Submit runs the hidden questions and security probes against your saved configuration. Your best score counts.</p>}
    <PracticeLab key={'practice:' + scope} id={sheet.id} {...{client, seat, files, blocked}} />
    <h3>{report ? 'Report review' : 'Check your work'}</h3>
    {hasSeat && ['2.1', '6.4', '8.3'].includes(sheet.id) &&
      <GradePanel key={'review:' + sheet.id + ':' + scope} id={sheet.id} {...{client, seat, files, blocked}} />}
    {!hasSeat ? !report && <p>Start a seat to see the available practice checks.</p> :
      !canRun ? !report && <p>{offersPracticeLab(sheet.id, seat) ? 'There is no scored check for this step. Record your observations in the notebook.' : 'No check is available in this seat. Nothing has been graded.'}</p> :
        <>
          {kind === 'Practice' && <p>When every check in a module passes, its points are added to your score.</p>}
          {graded && <p>Verification records your work for this exercise.</p>}
          {!!files.dirty.length && <p>Save every draft before you request a check.</p>}
          {checks.pending && <p role="status">Checking lab {checks.pending.exercise_id}. You can keep reading.</p>}
          {kind === 'Study' && <ReferenceStudy key={scope} id={sheet.id} {...{ client, seat, files, blocked, checks }} />}
          {notebook && <NotebookLinks key={seat.generation + ':' + seat.retrieval_profile} id={sheet.id} {...{ client, seat, files, blocked }} />}
          {preflight && <>
            <p>{preflights[sheet.id]}</p>
            {!configured && <p>{stale ? 'Your files changed after the last reload. Choose Reload configuration in Brief, then run the preflight.' : <>Save <code>config/final.yaml</code> and choose Reload configuration in Brief first.</>}</p>}
            <button className="rg-button rg-primary" disabled={blocked || !configured} onClick={() => void checks.run(sheet.id, 'practice')}>Run preflight</button>
            {canEvaluate && <div className="rg-note">
              <strong>Optional public evaluation</strong>
              <p>Run 44 public questions against this sample seat. Answers are selected passages, not model output. This does not test safety or assign a grade.</p>
              <button className="rg-button" disabled={blocked || !configured} onClick={() => setDevelopment(true)}>Evaluate 44 questions</button>
            </div>}
          </>}
          <div className="rg-row rg-wrap">
            {practice && kind === 'Practice' && <button className="rg-button" disabled={blocked || (selectEvidence && !evidence) || (sources.enabled && !sources.submission)} onClick={() => void checks.run(sheet.id, 'practice', evidence, sources.submission)}>Run practice</button>}
            {graded && <button className="rg-button rg-primary" disabled={blocked || (selectEvidence && !evidence)} onClick={() => void checks.run(sheet.id, 'verify', evidence)}>Verify work</button>}
            {submit && <button className="rg-button rg-primary" disabled={blocked} onClick={() => setConfirm(true)}>Submit for grading</button>}
          </div>
        </>}
    {checks.error && <Alert retry={() => void checks.refresh()} label="Refresh attempts">{checks.uncertain && 'Receipt not confirmed. '}{checks.error}</Alert>}
    {checks.sending && <p role="status">Requesting a check…</p>}
    {activeEntry && <div aria-live="polite"><CheckReceipt entry={activeEntry} seat={seat} revision={revision} /></div>}
    {!activeEntry && entries.length > 0 && <p className="rg-caption">Earlier results are in Attempts. No check has run in this seat.</p>}
    {grade && <p>{grade}</p>}
    {development && canEvaluate && <Dialog title="Run all 44 questions?" close={() => setDevelopment(false)}>
      <p>The questions share a 60-second budget after setup. Leave the seat running and avoid editing files. An incomplete run gives no partial results.</p>
      <div className="rg-actions">
        <button className="rg-button" onClick={() => setDevelopment(false)}>Cancel</button>
        <button className="rg-button rg-primary" disabled={blocked || !configured} onClick={() => {
          setDevelopment(false)
          void checks.run(sheet.id, 'practice', undefined, { evaluation: 'public44' })
        }}>Start public evaluation</button>
      </div>
    </Dialog>}
    {confirm && <Dialog title="Submit your saved work?" close={() => setConfirm(false)}>
      <p>The grader will evaluate your saved code and <code>config/final.yaml</code>. Unsaved edits and command-line overrides are not included.</p>
      <div className="rg-actions">
        <button className="rg-button" onClick={() => setConfirm(false)}>Keep working</button>
        <button className="rg-button rg-primary" disabled={blocked || !submit} onClick={() => {
          setConfirm(false)
          void checks.run(sheet.id, 'submit')
        }}>Submit saved work</button>
      </div>
    </Dialog>}
  </>
}

export type BriefTab = 'Brief' | 'Checks' | 'Attempts'
type BriefProps = {
  sheet: Sheet; client: Client; catalog: Catalog; seat: Seat; profiles?: ProfileMenu; files: Files; checks: Checks; progress: Progress
  verified: ReadonlySet<string>; sources: Sources; inspect: (id: string) => void; reload: () => void; locked: boolean
  evidence?: string; tab: BriefTab; setTab: (t: BriefTab) => void
  showAsk: () => void; showCompare: () => void; browse: () => void; select: (id: string) => void; open: (p: string) => void
}
export function Brief(props: BriefProps) {
  const { sheet, catalog, seat, tab, setTab, files, checks, browse, open, select } = props
  const kind = practiceKind(seat, sheet.id)
  const position = catalog.labs.findIndex(lab => lab.id === sheet.id)
  const module = catalog.modules.find(item => item.id === sheet.module)
  const attempts = checks.checks.filter(entry => entry.exercise_id === sheet.id)
  const history = props.progress.exercises.find(row => row.exercise_id === sheet.id)
  const practiceCount = history?.practice_attempts ?? 0
  const pastProfiles = history && hasPracticeHistory(history) ? history.practice_profiles?.filter(isProfile).map(titleOf) ?? [] : []
  const hint = profileHint(sheet, seat, props.profiles)
  const create: Record<string, string> = {
    '0.1': 'my_report.md', '2.1': 'my_report.md', '6.4': 'my_report.md', '3.4': 'config/my_module03.yaml', '6.2': 'evaluation/datasets/my_questions.jsonl',
    '8.1': 'config/final.yaml', '8.2': 'config/final.yaml', '8.3': 'my_report.md',
  }
  const paths = [...new Set([create[sheet.id], ...(sheet.exercises ?? []).map(item => item.path), ...(sheet.files ?? [])].filter(Boolean))]
  const [full, setFull] = useState(Boolean(sheet.markdown))
  const [reader, setReader] = useState(false)
  return <section className="rg-pane rg-brief" data-tour="brief" aria-label="Exercise guide">
    <div className="rg-pane-head" data-tour="checks">
      <Tabs label="Exercise views" options={['Brief', 'Checks', 'Attempts']} active={tab} select={setTab} />
      <button className="rg-icon" aria-label="Lab map" title="Lab map" onClick={browse}><ListTree size={18} /></button>
    </div>
    <div key={tab + sheet.id} className="rg-scroll rg-brief-body">
      <div className="rg-section">Module {sheet.module} · {module?.title}</div>
      <h2>{sheet.id} {sheet.title}</h2>
      <div className="rg-meta"><Clock3 size={14} /> {sheet.minutes}{sheet.id === '8.1' ? '+' : ''} min · {sheet.type}</div>
      {hint && tab !== 'Attempts' && <p className="rg-caption rg-scope">{hint}</p>}
      {tab === 'Brief' && <>
        {sheet.markdown && <div className="rg-row rg-wrap rg-full-toggle">
          <button className="rg-button" aria-expanded={full} onClick={() => setFull(!full)}>
            <BookOpenText size={15} />{full ? 'Brief overview' : 'Full instructions'}
          </button>
          <button className="rg-action-link" onClick={() => setReader(true)}>Expand guide</button>
        </div>}
        {!full && <GuideText source={sheet.brief || ''} />}
        {!hint && !full && (sheet.profile === 'gateway' || sheet.profile === 'model') && seat.profile === 'sample' && <p className="rg-note">{seat.capabilities?.model ? 'This exercise uses the lab model. Run its commands in the terminal; model calls count toward your allowance.' : 'This exercise includes model work. Label sample observations as practice and leave model results pending.'}</p>}
        {sheet.id === '1.3' && !/\bcurrent\b.*\b(manifest|folder|generation|pointer)\b/i.test(sheet.markdown) && <div className="rg-note">
          <strong>Find the active index</strong>
          <p>In Terminal B, run <code>pgrag indexes</code> to find the fingerprint. In <code>data/indexes/&lt;fingerprint&gt;/</code>, read <code>current</code> first. Open <code>manifest.json</code> and <code>chunks.jsonl</code> in the subfolder it names.</p>
        </div>}
        {(sheet.id === '8.2' || sheet.id === '8.1') && seat.status === 'running' && <div className="rg-note">
          <strong>Active configuration</strong>
          {catalog.version !== '1.0.0' && seat.active_config ? <>
            <p>{seat.stage === 'runtime_error' || seat.stage === 'configuration_unavailable' ? 'No configuration is ready.' : 'Seat reports config/' + seat.active_config + '.yaml.'} Save your edits, then reload to use the latest settings.</p>
            {seat.message && <p role="status">{seat.message}</p>}
            <button className="rg-button" disabled={props.locked || !!files.saving || !!files.dirty.length || files.detached} onClick={props.reload}>Reload configuration</button>
          </> : <p>This seat cannot confirm a configuration change. Saving <code>config/final.yaml</code> does not submit your work.</p>}
        </div>}
        {kind === 'Study' && <button className="rg-button rg-primary" onClick={() => setTab('Checks')}>Compare reference settings</button>}
        {offersPracticeLab(sheet.id, seat) && <button className="rg-button" onClick={() => setTab('Checks')}>Open guided experiment</button>}
        {kind === 'Preflight' && <button className="rg-button" onClick={() => setTab('Checks')}>Open preflight</button>}
        {notebookEnabled(seat, sheet.id) && <button className="rg-button" onClick={() => setTab('Checks')}>Check notebook links</button>}
        {props.sources.enabled && <button className="rg-button rg-primary" onClick={() => setTab('Checks')}>Collect source evidence</button>}
        {sheet.id === '2.3' && kind === 'Practice' && <button className="rg-button rg-primary" onClick={props.showCompare}>Open top-k experiment</button>}
        {sheet.id === '0.1' && seat.capabilities?.ask && <button className="rg-button rg-primary" onClick={props.showAsk}>Open Ask</button>}
        {!!paths.length && <div className="rg-row rg-wrap">
          {paths.map(path => {
            const available = newPaths.includes(path) || files.index?.files.some(f => f.path === path) || files.dirty.includes(path)
            return available && seat.status === 'running' ? <button className="rg-file-chip" key={path} title={path} disabled={!!files.saving} onClick={() => open(path)}>
              <FileCode2 size={14} />{newPaths.includes(path) && files.index && !files.index.files.some(item => item.path === path) && !files.dirty.includes(path) && 'Create '}{shortName(path)}
            </button> : <code key={path}>{path}</code>
          })}
        </div>}
        {full && <GuideText source={sheet.markdown} />}
        {!full && !!sheet.objectives?.length && <><h3>Goal</h3><ul className="rg-list">{sheet.objectives.map((item, i) => <li key={i}><Inline text={item} /></li>)}</ul></>}
        {!full && !!sheet.steps?.length && <>
          <h3>Steps</h3>
          <ol className="rg-steps">{sheet.steps.map((item, i) => <li key={i}><GuideText source={item.replace(/^\d+\.\s+/, '')} /></li>)}</ol>
        </>}
        <button className="rg-action-link" onClick={() => setTab('Checks')}>See what to check <ChevronRight size={14} /></button>
      </>}
      {tab === 'Checks' && <Verification {...props} />}
      {tab === 'Attempts' && <>
        <div className="rg-between"><h3>Attempt history</h3>
          <button className="rg-icon" onClick={() => void checks.refresh()} aria-label="Refresh attempts"><RefreshCw size={15} /></button>
        </div>
        {checks.error && <Alert retry={() => void checks.refresh()}>{checks.error}</Alert>}
        {practiceCount > 0 && <p className="rg-caption">
          {pastProfiles.length > 0 && 'Past practice passed: ' + pastProfiles.join(', ') + '. '}{practiceCount} practice {practiceCount === 1 ? 'attempt' : 'attempts'} recorded.
        </p>}
        {!attempts.length && <p>{practiceCount || history?.attempts ? 'No recent receipts for this exercise.' : 'No attempts recorded for this exercise yet.'}</p>}
        {attempts.map(item => <CheckReceipt key={item.check_id} entry={item} seat={seat} revision={files.dirty.length || files.detached ? undefined : files.index?.workspace_revision} />)}
      </>}
    </div>
    <div className="rg-foot">
      <button className="rg-icon" disabled={!position} onClick={() => select(catalog.labs[position - 1].id)} aria-label="Previous lab"><ArrowLeft size={16} /></button>
      <span>Lab {position + 1} of {catalog.labs.length}</span>
      {position + 1 < catalog.labs.length
        ? <button className="rg-button" onClick={() => select(catalog.labs[position + 1].id)}>Next lab <ArrowRight size={15} /></button>
        : <button className="rg-button" onClick={browse}>View map</button>}
    </div>
    {reader && <Dialog title={sheet.id + ' · ' + sheet.title} close={() => setReader(false)} variant="rg-reader">
      <div className="rg-scroll"><GuideText source={sheet.markdown} /></div>
    </Dialog>}
  </section>
}
