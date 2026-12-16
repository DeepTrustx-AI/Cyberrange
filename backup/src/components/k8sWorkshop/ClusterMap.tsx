import { useEffect, useMemo, useRef, useState } from 'react';
import { borrowRenderer } from '../three/world/kit';
import { webglAvailable } from '../../utils/webgl';
import { ClusterScene } from './clusterScene';
import { AREAS, MODULES, type AreaId } from './content';

interface ClusterMapProps {
  dark: boolean;
  focus: AreaId | null;
  done: Set<string>;
  /** The module the learner has open: its block pulses. */
  current?: string;
  onPick?: (area: AreaId) => void;
  labels?: boolean;
  /** Narrow screens: the area names sit in a row below the model instead of on it. */
  chips?: boolean;
  /** Share of the height to keep free below the model. */
  lift?: number;
  /** Share of the width to move the model to the left. */
  shift?: number;
  className?: string;
}

const byArea = Object.fromEntries(AREAS.map((a) => [a.id, MODULES.filter((m) => m.area === a.id).map((m) => m.id)])) as Record<AreaId, string[]>;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function ClusterMap({ dark, focus, done, current = '', onPick, labels = true, chips = false, lift = 0, shift = 0, className = '' }: ClusterMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ClusterScene | null>(null);
  const labelRefs = useRef(new Map<AreaId, HTMLButtonElement>());
  const live = useRef({ focus, done, current, lift, shift, chips });
  live.current = { focus, done, current, lift, shift, chips };
  const [shown, setShown] = useState(false);
  const [flat, setFlat] = useState(false);
  const currentArea = useMemo(() => MODULES.find((m) => m.id === current)?.area, [current]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!webglAvailable()) {
      setFlat(true);
      return;
    }
    const still = reducedMotion();
    const { renderer, giveBack } = borrowRenderer('cluster');
    const canvas = renderer.domElement;
    canvas.className = 'absolute inset-0 h-full w-full';
    canvas.setAttribute('aria-hidden', 'true');
    el.prepend(canvas);
    const scene = new ClusterScene({ renderer, dark, still, modules: byArea });
    sceneRef.current = scene;
    let frame = 0;
    let gone = false;
    let onScreen = true;
    const start = performance.now();
    const seconds = () => (performance.now() - start) / 1000;

    const draw = () => {
      scene.render(seconds());
      if (live.current.chips) return;
      const spots = scene.labels();
      const box = { w: el.clientWidth, h: el.clientHeight };
      for (const [id, node] of labelRefs.current) {
        const half = node.offsetWidth / 2 + 6;
        const inView = spots[id].x > -20 && spots[id].x < box.w + 20 && spots[id].y > -30 && spots[id].y < box.h + 10;
        const x = Math.min(Math.max(spots[id].x, half), box.w - half);
        const y = Math.max(spots[id].y, node.offsetHeight + 6);
        node.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
        node.style.visibility = inView ? 'visible' : 'hidden';
      }
    };
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (onScreen && !document.hidden) draw();
    };
    const fit = () => {
      scene.resize(el.clientWidth, el.clientHeight, live.current.lift, live.current.shift);
      if (still) draw();
    };
    const size = new ResizeObserver(fit);
    const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; });
    fit();
    scene.focus(live.current.focus, true);
    scene.setState(live.current.done, live.current.current, 0);
    void scene.prepare().then(() => {
      if (gone) return;
      draw();
      setShown(true);
      if (!still) loop();
      size.observe(el);
      seen.observe(el);
    }).catch(() => setFlat(true));

    const move = (event: PointerEvent) => {
      if (still || event.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      scene.point(((event.clientX - r.left) / r.width) * 2 - 1, ((event.clientY - r.top) / r.height) * 2 - 1);
    };
    const leave = () => scene.point(0, 0);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    // Lets state changes redraw a still scene, and tells setState what time it is.
    const refresh = () => {
      scene.setState(live.current.done, live.current.current, seconds());
      if (still) draw();
    };
    el.addEventListener('cluster:refresh', refresh);

    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('cluster:refresh', refresh);
      scene.dispose();
      sceneRef.current = null;
      canvas.remove();
      giveBack();
      setShown(false);
    };
  }, [dark]);

  useEffect(() => {
    const el = host.current;
    if (el) sceneRef.current?.resize(el.clientWidth, el.clientHeight, lift, shift);
    sceneRef.current?.focus(focus);
    host.current?.dispatchEvent(new Event('cluster:refresh'));
  }, [focus, lift, shift]);

  useEffect(() => {
    host.current?.dispatchEvent(new Event('cluster:refresh'));
  }, [done, current]);

  return (
    <div
      ref={host}
      className={`@container relative overflow-hidden ${className}`}
      onClick={(event) => {
        if (!onPick || (event.target as HTMLElement).closest('button')) return;
        const r = event.currentTarget.getBoundingClientRect();
        const area = sceneRef.current?.areaAt(event.clientX - r.left, event.clientY - r.top);
        if (area) onPick(area);
      }}
    >
      {!flat && <div className={`pointer-events-none absolute inset-0 kw-stage transition-opacity duration-500 ${shown ? 'opacity-0' : 'opacity-100'}`} />}
      {labels && (
        <div className={flat ? 'flex h-full flex-wrap content-center justify-center gap-2 p-4' : chips ? 'absolute inset-x-0 bottom-0 flex flex-wrap justify-center gap-2 p-4' : `absolute inset-0 transition-opacity duration-500 ${shown ? 'opacity-100' : 'opacity-0'} pointer-events-none`}>
          {AREAS.map((area) => {
            const ids = byArea[area.id];
            const cleared = ids.filter((id) => done.has(id)).length;
            const complete = cleared === ids.length;
            const here = area.id === currentArea;
            return (
              <button
                key={area.id}
                type="button"
                ref={(node) => { if (node) labelRefs.current.set(area.id, node); else labelRefs.current.delete(area.id); }}
                onClick={() => onPick?.(area.id)}
                aria-label={`${area.name}: ${cleared} of ${ids.length} modules cleared`}
                className={`pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium shadow-sm ring-1 backdrop-blur-sm transition-colors ${flat || chips ? 'h-10 px-3.5' : 'absolute left-0 top-0'} ${
                  here
                    ? 'bg-brand-600 text-white ring-brand-600 hover:bg-brand-700'
                    : 'bg-white/90 text-slate-700 ring-slate-200/70 hover:bg-white dark:bg-slate-950/80 dark:text-slate-200 dark:ring-slate-700/70 dark:hover:bg-slate-900'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${complete ? 'bg-emerald-500' : here ? 'bg-brand-200' : 'bg-amber-500'}`} />
                {area.name}
                <span className={`tabular ${flat || chips ? '' : '@max-[700px]:hidden'} ${here ? 'text-white/75' : 'text-slate-500 dark:text-slate-400'}`}>{cleared}/{ids.length}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
