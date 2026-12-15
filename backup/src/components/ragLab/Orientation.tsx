import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, FileText, Search, X } from 'lucide-react'
import { SegmentedBar } from '../ui/SegmentedBar'
import { clamp, stops } from './contract'
import { RagLabArt } from './RagLabArt'

const slides = [
  ['PostgresExpert', 'Build a system that answers questions from the PostgreSQL 18 manual. You’ll work on how it finds and cites evidence. No database experience needed.'],
  ['Start with a question', 'Try asking without the manual first. Then retrieve a passage, follow the citation and check which words support the answer.'],
  ['Trace a wrong answer', 'Was the right page missing, ranked too low or ignored? Change one setting, name the experiment and compare it with your baseline.'],
  ['Keep a lab notebook', 'Record the change, the result and what you learned. Your saved code, configuration and notes carry you through 34 labs and the final report.'],
]
const labels = ['The lab', 'Retrieval', 'Experiments', 'Evidence']
function StoryScene({ index }: { index: number }) {
  if (!index) return <RagLabArt className="rg-hero-art" alive />
  return <div className="rg-story-example" aria-hidden="true">
    {index === 1 && <>
      <div className="rg-question"><Search size={19} /> What does VACUUM do?</div>
      <div className="rg-excerpt"><BookOpen size={22} /><small>PostgreSQL 18 · SQL commands</small>
        <p>VACUUM <mark>reclaims storage</mark> occupied by dead tuples.</p>
      </div>
    </>}
    {index === 2 && <>
      <div className="rg-example-run"><span>Baseline</span><b>Retrieve 5 passages</b><div>{[1, 2, 3, 4, 5].map(n => <i key={n} />)}</div></div>
      <div className="rg-example-run"><span>Next run</span><b>Retrieve 8 passages</b><div>{[1, 2, 3, 4, 5, 6, 7, 8].map(n => <i key={n} />)}</div></div>
    </>}
    {index === 3 && <div className="rg-sheet-art">
      <FileText size={26} /><b>my_report.md</b>
      <span>What changed?</span><i /><span>Did retrieval improve?</span><i /><span>What took longer?</span><i />
    </div>}
  </div>
}

export function Introduction({ done }: { done: (tour: boolean) => void }) {
  const [index, setIndex] = useState(0)
  const ref = useRef<HTMLDialogElement>(null)
  const first = index === 0
  const last = index === slides.length - 1
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className="rg-opening" aria-labelledby="rg-slide-heading"
    onCancel={e => { e.preventDefault(); done(false) }}
    onKeyDown={e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        setIndex(i => clamp(i + (e.key === 'ArrowLeft' ? -1 : 1), 0, slides.length - 1))
      }
    }}>
    <div className="rg-opening-top">
      <span>CyberRange <span>/</span> Advanced RAG Engineering</span>
      <button onClick={() => done(false)}>Skip intro <X size={15} /></button>
    </div>
    <div className="rg-opening-body" key={index}>
      <div aria-live="polite">
        <span className="rg-opening-label">{labels[index]} · {index + 1} of {slides.length}</span>
        <h1 id="rg-slide-heading">{slides[index][0]}</h1>
        <p>{slides[index][1]}</p>
      </div>
      <StoryScene index={index} />
    </div>
    <div className="rg-opening-bottom">
      <div className="rg-story-track" aria-label="Intro chapters">
        {labels.map((label, i) => <button key={label} aria-current={i === index ? 'step' : undefined}
          aria-label={label} onClick={() => setIndex(i)}><span className={i <= index ? 'rg-covered' : ''} /><small>{label}</small></button>)}
      </div>
      <div className="rg-row">
        {!first && <button className="rg-story-back" onClick={() => setIndex(i => i - 1)}><ArrowLeft size={15} /> Back</button>}
        <button className="rg-story-next" onClick={() => last ? done(true) : setIndex(i => i + 1)}>
          {last ? 'Show me around' : 'Next'} <ArrowRight size={16} />
        </button>
      </div>
    </div>
  </dialog>
}

export function Tour({ step, move, done }: { step: number; move: (n: number) => void; done: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const [target, title, body] = stops[step]
  useLayoutEffect(() => {
    const element = dialog.current!
    const prior = document.activeElement
    element.showModal()
    return () => {
      element.close()
      if (prior instanceof HTMLElement && prior.isConnected) prior.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    const marker = ring.current!
    const card = bubble.current!
    const anchor = document.querySelector<HTMLElement>('[data-tour="' + target + '"]')
    let frame = 0
    const align = () => {
      const width = window.innerWidth
      const height = window.innerHeight
      const area = anchor?.getBoundingClientRect()
      const box = card.getBoundingClientRect()
      const valid = !!area?.width && !!area.height
      marker.hidden = !valid
      let left = (width - box.width) / 2
      let top = (height - box.height) / 2
      if (valid) {
        const margin = 16
        Object.assign(marker.style, {
          left: area.left - 4 + 'px', top: area.top - 4 + 'px', width: area.width + 8 + 'px', height: area.height + 8 + 'px',
        })
        left = area.left + (area.width - box.width) / 2
        if (area.bottom + margin + box.height < height) top = area.bottom + margin
        else if (area.top > box.height + margin) top = area.top - box.height - margin
        else if (area.right + box.width + margin < width) left = area.right + margin
        else if (area.left > box.width + margin) left = area.left - box.width - margin
        else top = height - box.height - margin
      }
      card.style.left = clamp(left, 10, width - box.width - 10) + 'px'
      card.style.top = clamp(top, 10, height - box.height - 10) + 'px'
    }
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(align) }
    const observer = new ResizeObserver(update)
    observer.observe(card)
    if (anchor) observer.observe(anchor)
    window.addEventListener('resize', update)
    align()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', update)
    }
  }, [target])

  return <dialog className="rg-tour" data-target={target} ref={dialog} aria-labelledby="rg-tour-heading" onCancel={event => { event.preventDefault(); done() }}>
    <div ref={ring} className="rg-tour-ring" />
    <div ref={bubble} className="rg-tour-card">
      <div className="rg-between">
        <span className="rg-section">Tour · {step + 1} of {stops.length}</span>
        <button className="rg-action-link" onClick={done}>Skip tour</button>
      </div>
      <SegmentedBar done={step + 1} total={stops.length} label="Tour progress" />
      <div aria-live="polite"><h2 id="rg-tour-heading">{title}</h2><p>{body}</p></div>
      <div className="rg-actions">
        {step > 0 && <button className="rg-button" onClick={() => move(step - 1)}>Back</button>}
        <button className="rg-button rg-primary" onClick={() => step === stops.length - 1 ? done() : move(step + 1)}>
          {step === stops.length - 1 ? 'Finish tour' : 'Next'} <ArrowRight size={15} />
        </button>
      </div>
    </div>
  </dialog>
}
