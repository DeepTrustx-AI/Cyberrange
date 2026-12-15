import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Gamepad2, Loader2, Map as MapIcon } from 'lucide-react';

type DriveDir = 'up' | 'down' | 'left' | 'right';
type LinkState = 'idle' | 'connecting' | 'ready' | 'error';
type BlockState = '' | 'ahead' | 'behind' | 'turn';

const BLOCK_TEXT: Record<Exclude<BlockState, ''>, string> = {
  ahead: 'Blocked ahead. Back up or turn.',
  behind: 'Blocked behind. Drive forward.',
  turn: 'Too close to turn. Drive out first.',
};

export interface RoboticsDrivePadProps {
  enabled: boolean;
  blockedReason: string | null;
  mintTerminalWsUrl: () => Promise<string>;
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  stageRef: React.RefObject<HTMLDivElement | null>;
  onUserActivity?: () => void;
}

const LIN_SPEED = 0.18;
const ANG_SPEED = 0.8;
const SEND_EVERY_MS = 100;
const MIN_PRESS_MS = 400;
const READY_TIMEOUT_MS = 12_000;

const MAP_KEY: Array<{ swatch: React.ReactNode; text: string }> = [
  { swatch: <span className="h-2 w-2 rounded-sm bg-[#ffc857]" />, text: 'Walls found' },
  { swatch: <span className="h-2 w-2 rounded-sm bg-[#3a5c7a]" />, text: 'Floor mapped' },
  { swatch: <span className="h-2 w-2 rounded-sm bg-[#1c2129] ring-1 ring-slate-600" />, text: 'Not explored' },
  { swatch: <span className="h-1.5 w-1.5 rounded-full bg-[#ff4d6d]" />, text: 'Laser hits now' },
  { swatch: <span className="h-2 w-2 rounded-full border border-white bg-[#38bdf8]" />, text: 'Kavach-3' },
  { swatch: <span className="h-0.5 w-2.5 rounded bg-[#9be3c8]" />, text: 'Your path' },
  { swatch: <span className="h-0.5 w-2.5 rounded bg-[#00e5ff]" />, text: 'Nav2 path (checks)' },
  { swatch: <span className="h-2 w-2 rounded-full bg-[#F2A626]" />, text: 'Checkpoints' },
  { swatch: <span className="h-2 w-2 rounded-full border-2 border-[#52EB8C]" />, text: 'Explore here next' },
];

const KEY_TO_DIR: Record<string, DriveDir> = {
  w: 'up',
  arrowup: 'up',
  s: 'down',
  arrowdown: 'down',
  a: 'left',
  arrowleft: 'left',
  d: 'right',
  arrowright: 'right',
};

function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if ((el as HTMLElement).isContentEditable) return true;
  return Boolean(el.closest('.xterm'));
}

function velocityFor(dirs: Set<DriveDir>): [number, number] {
  let lin = 0;
  let ang = 0;
  if (dirs.has('up')) lin += LIN_SPEED;
  if (dirs.has('down')) lin -= LIN_SPEED;
  if (dirs.has('left')) ang += ANG_SPEED;
  if (dirs.has('right')) ang -= ANG_SPEED;
  if (lin < 0) ang = -ang;
  return [lin, ang];
}

export const RoboticsDrivePad: React.FC<RoboticsDrivePadProps> = ({
  enabled,
  blockedReason,
  mintTerminalWsUrl,
  iframeRef,
  stageRef,
  onUserActivity,
}) => {
  const [keysOn, setKeysOn] = useState<boolean>(true);
  const [mapKeyOpen, setMapKeyOpen] = useState<boolean>(false);
  const [link, setLink] = useState<LinkState>('idle');
  const [active, setActive] = useState<Set<DriveDir>>(() => new Set());
  const [blocked, setBlocked] = useState<BlockState>('');

  const sockRef = useRef<WebSocket | null>(null);
  const readyRef = useRef<boolean>(false);
  const connectingRef = useRef<Promise<boolean> | null>(null);
  const dirsRef = useRef<Set<DriveDir>>(new Set());
  const keyDirsRef = useRef<Set<DriveDir>>(new Set());
  const padDirsRef = useRef<Set<DriveDir>>(new Set());
  const padPressedAtRef = useRef<Map<DriveDir, number>>(new Map());
  const timerRef = useRef<number | null>(null);
  const enabledRef = useRef<boolean>(enabled);
  const keysOnRef = useRef<boolean>(keysOn);
  const activityRef = useRef(onUserActivity);
  const disposedRef = useRef<boolean>(false);

  enabledRef.current = enabled && !blockedReason;
  keysOnRef.current = keysOn;
  activityRef.current = onUserActivity;

  const closeLink = useCallback(() => {
    const sock = sockRef.current;
    sockRef.current = null;
    readyRef.current = false;
    connectingRef.current = null;
    if (sock) {
      sock.onopen = null;
      sock.onmessage = null;
      sock.onclose = null;
      sock.onerror = null;
      try {
        if (sock.readyState === WebSocket.OPEN) sock.send('q\r');
        sock.close();
      } catch {
        return;
      }
    }
  }, []);

  const connect = useCallback((): Promise<boolean> => {
    if (readyRef.current && sockRef.current?.readyState === WebSocket.OPEN) return Promise.resolve(true);
    if (connectingRef.current) return connectingRef.current;
    setLink('connecting');
    const attempt = (async () => {
      let url: string;
      try {
        url = await mintTerminalWsUrl();
      } catch {
        if (!disposedRef.current) setLink('error');
        connectingRef.current = null;
        return false;
      }
      if (disposedRef.current) return false;
      return new Promise<boolean>((resolve) => {
        const sock = new WebSocket(url);
        sock.binaryType = 'arraybuffer';
        sockRef.current = sock;
        let seen = '';
        const decoder = new TextDecoder();
        const fail = () => {
          window.clearTimeout(timeout);
          if (sockRef.current === sock) {
            sockRef.current = null;
            readyRef.current = false;
          }
          connectingRef.current = null;
          if (!disposedRef.current) setLink('error');
          resolve(false);
        };
        const timeout = window.setTimeout(() => {
          try {
            sock.close();
          } catch {
            fail();
          }
        }, READY_TIMEOUT_MS);
        sock.onopen = () => {
          sock.send(JSON.stringify({ type: 'resize', rows: 24, cols: 120 }));
          sock.send(' stty -echo; exec robolab-drive\r');
        };
        sock.onmessage = (ev) => {
          seen += typeof ev.data === 'string' ? ev.data : decoder.decode(ev.data as ArrayBuffer);
          if (seen.length > 8192) seen = seen.slice(-4096);
          if (readyRef.current) {
            const lines = seen.split(/\r?\n/);
            seen = lines.pop() ?? '';
            for (const raw of lines) {
              const line = raw.trim();
              if (line === 'CLEAR') setBlocked('');
              else if (line === 'BLOCKED ahead' || line === 'BLOCKED behind' || line === 'BLOCKED turn') {
                setBlocked(line.slice(8) as BlockState);
              }
            }
            return;
          }
          if (seen.includes('DRIVE READY')) {
            seen = seen.slice(seen.indexOf('DRIVE READY') + 'DRIVE READY'.length);
            window.clearTimeout(timeout);
            readyRef.current = true;
            connectingRef.current = null;
            if (!disposedRef.current) setLink('ready');
            resolve(true);
          }
        };
        sock.onerror = () => {
          fail();
        };
        sock.onclose = () => {
          if (readyRef.current && sockRef.current === sock) {
            sockRef.current = null;
            readyRef.current = false;
            connectingRef.current = null;
            if (!disposedRef.current) setLink('idle');
            return;
          }
          fail();
        };
      });
    })();
    connectingRef.current = attempt;
    return attempt;
  }, [mintTerminalWsUrl]);

  const send = useCallback((line: string) => {
    const sock = sockRef.current;
    if (!readyRef.current || !sock || sock.readyState !== WebSocket.OPEN) return;
    try {
      sock.send(line);
    } catch {
      return;
    }
  }, []);

  const tick = useCallback(() => {
    const dirs = dirsRef.current;
    if (!dirs.size || !enabledRef.current) {
      setBlocked('');
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      send('s\r');
      return;
    }
    const [lin, ang] = velocityFor(dirs);
    send(`v ${lin.toFixed(3)} ${ang.toFixed(3)}\r`);
  }, [send]);

  const refreshDirs = useCallback(() => {
    const merged = new Set<DriveDir>([...keyDirsRef.current, ...padDirsRef.current]);
    dirsRef.current = merged;
    setActive(merged);
    if (merged.size && enabledRef.current) {
      activityRef.current?.();
      void connect().then((ok) => {
        if (!ok || !dirsRef.current.size) return;
        tick();
        if (timerRef.current === null) {
          timerRef.current = window.setInterval(tick, SEND_EVERY_MS);
        }
      });
    } else {
      tick();
    }
  }, [connect, tick]);

  const releaseAll = useCallback(() => {
    if (!keyDirsRef.current.size && !padDirsRef.current.size) return;
    keyDirsRef.current = new Set();
    padDirsRef.current = new Set();
    padPressedAtRef.current.clear();
    refreshDirs();
  }, [refreshDirs]);

  const handleKey = useCallback(
    (ev: KeyboardEvent, down: boolean): boolean => {
      if (!keysOnRef.current || ev.altKey || ev.ctrlKey || ev.metaKey) return false;
      const dir = KEY_TO_DIR[ev.key.toLowerCase()];
      if (!dir) return false;
      if (down && !enabledRef.current) return false;
      const next = new Set(keyDirsRef.current);
      if (down) next.add(dir);
      else next.delete(dir);
      const changed = next.size !== keyDirsRef.current.size;
      keyDirsRef.current = next;
      if (changed) refreshDirs();
      return true;
    },
    [refreshDirs],
  );

  useEffect(() => {
    const parentDown = (ev: KeyboardEvent) => {
      const focus = document.activeElement;
      const stage = stageRef.current;
      if (!stage || !focus || !stage.contains(focus) || isTypingTarget(focus)) return;
      if (focus === iframeRef.current) return;
      if (handleKey(ev, true)) ev.preventDefault();
    };
    const parentUp = (ev: KeyboardEvent) => {
      handleKey(ev, false);
    };
    window.addEventListener('keydown', parentDown);
    window.addEventListener('keyup', parentUp);
    window.addEventListener('blur', releaseAll);
    return () => {
      window.removeEventListener('keydown', parentDown);
      window.removeEventListener('keyup', parentUp);
      window.removeEventListener('blur', releaseAll);
    };
  }, [handleKey, iframeRef, releaseAll, stageRef]);

  useEffect(() => {
    let attached: Window | null = null;
    const frameDown = (ev: KeyboardEvent) => {
      const target = ev.target as Element | null;
      if (target && typeof target.closest === 'function' && isTypingTarget(target)) return;
      if (handleKey(ev, true)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
    };
    const frameUp = (ev: KeyboardEvent) => {
      if (handleKey(ev, false)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
    };
    const detach = () => {
      if (!attached) return;
      try {
        attached.removeEventListener('keydown', frameDown, true);
        attached.removeEventListener('keyup', frameUp, true);
        attached.removeEventListener('blur', releaseAll);
      } catch {
        attached = null;
        return;
      }
      attached = null;
    };
    const attach = () => {
      let win: Window | null = null;
      try {
        win = iframeRef.current?.contentWindow ?? null;
        if (win) void win.document;
      } catch {
        win = null;
      }
      if (win === attached) return;
      detach();
      if (!win) return;
      win.addEventListener('keydown', frameDown, true);
      win.addEventListener('keyup', frameUp, true);
      win.addEventListener('blur', releaseAll);
      attached = win;
    };
    attach();
    const poll = window.setInterval(attach, 1000);
    return () => {
      window.clearInterval(poll);
      detach();
    };
  }, [handleKey, iframeRef, releaseAll]);

  const warmUp = useCallback(() => {
    if (enabledRef.current) void connect();
  }, [connect]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.addEventListener('pointerenter', warmUp);
    stage.addEventListener('focusin', warmUp);
    return () => {
      stage.removeEventListener('pointerenter', warmUp);
      stage.removeEventListener('focusin', warmUp);
    };
  }, [stageRef, warmUp]);

  useEffect(() => {
    if (!enabled || blockedReason) releaseAll();
  }, [enabled, blockedReason, releaseAll]);

  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      timerRef.current = null;
      send('s\r');
      closeLink();
    };
  }, [closeLink, send]);

  useEffect(() => {
    if (!enabled) closeLink();
  }, [enabled, closeLink]);

  const setPadDir = (dir: DriveDir, down: boolean) => {
    const next = new Set(padDirsRef.current);
    if (down) next.add(dir);
    else next.delete(dir);
    padDirsRef.current = next;
    refreshDirs();
  };

  const pressPad = (dir: DriveDir, down: boolean) => {
    if (down) {
      padPressedAtRef.current.set(dir, performance.now());
      setPadDir(dir, true);
      return;
    }
    const pressedAt = padPressedAtRef.current.get(dir);
    if (pressedAt === undefined) return;
    padPressedAtRef.current.delete(dir);
    const finish = () => {
      if (padPressedAtRef.current.has(dir) || !padDirsRef.current.has(dir)) return;
      setPadDir(dir, false);
    };
    if (!readyRef.current) {
      void connect().then((ok) => {
        if (ok) window.setTimeout(finish, MIN_PRESS_MS);
        else finish();
      });
      return;
    }
    const left = MIN_PRESS_MS - (performance.now() - pressedAt);
    if (left > 0) window.setTimeout(finish, left);
    else finish();
  };

  const padButton = (dir: DriveDir, label: string, Icon: typeof ArrowUp, area: string) => {
    const pressed = active.has(dir);
    const stopped = (blocked === 'ahead' && dir === 'up') || (blocked === 'behind' && dir === 'down') || (blocked === 'turn' && (dir === 'left' || dir === 'right'));
    return (
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        disabled={!enabled || Boolean(blockedReason)}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          pressPad(dir, true);
        }}
        onPointerUp={() => pressPad(dir, false)}
        onPointerCancel={() => pressPad(dir, false)}
        onLostPointerCapture={() => {
          if (padDirsRef.current.has(dir)) pressPad(dir, false);
        }}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            pressPad(dir, true);
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            pressPad(dir, false);
          }
        }}
        onBlur={() => {
          if (padDirsRef.current.has(dir)) pressPad(dir, false);
        }}
        style={{ gridArea: area, touchAction: 'none' }}
        className={`inline-flex h-6 w-6 items-center justify-center rounded border [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 transition-[transform,background-color] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F6C6A6] active:scale-95 disabled:opacity-40 ${
          stopped
            ? 'border-[#FF4D6D] bg-[#FF4D6D]/25 text-[#FFB3C1]'
            : pressed
              ? 'border-[#F6C6A6] bg-[#F6C6A6] text-[#1A1614]'
              : 'border-[#2B2724] bg-[#211D1B] text-slate-200 hover:bg-white/10'
        }`}
      >
        <Icon className="h-3 w-3" aria-hidden="true" />
      </button>
    );
  };

  const status =
    blockedReason ??
    (blocked && active.size ? BLOCK_TEXT[blocked] : null) ??
    (link === 'connecting'
      ? 'Connecting...'
      : link === 'error'
        ? 'Link failed. Press an arrow.'
        : keysOn
          ? 'Hold an arrow, or click 3D and hold W A S D'
          : 'Keys move the camera');

  return (
    <div
      className="pointer-events-none absolute left-2 z-10 flex select-none flex-col items-start gap-1 text-[10px] leading-[14px] text-slate-300"
      style={{ bottom: 'calc(20% + 10px)' }}
    >
      {mapKeyOpen && (
        <ul
          id="robolab-map-key"
          aria-label="Map key"
          className="pointer-events-auto space-y-px rounded-lg border border-[#2B2724] bg-[#191716]/90 px-1.5 py-1 shadow-sm"
        >
          {MAP_KEY.map((item) => (
            <li key={item.text} className="flex items-center gap-1">
              <span className="inline-flex w-2.5 shrink-0 items-center justify-center" aria-hidden="true">
                {item.swatch}
              </span>
              <span>{item.text}</span>
            </li>
          ))}
        </ul>
      )}
    <div
      role="group"
      aria-label="Drive Kavach-3"
      className="pointer-events-auto flex items-end gap-1 rounded-lg border border-[#2B2724] bg-[#191716]/90 p-1 shadow-sm"
    >
      <div
        className="grid gap-0.5"
        style={{
          gridTemplateAreas: '". up ." "left down right"',
          gridTemplateColumns: 'repeat(3, auto)',
        }}
      >
        {padButton('up', 'Drive forward', ArrowUp, 'up')}
        {padButton('left', 'Turn left', ArrowLeft, 'left')}
        {padButton('down', 'Drive backward', ArrowDown, 'down')}
        {padButton('right', 'Turn right', ArrowRight, 'right')}
      </div>
      <div className="flex max-w-[7rem] flex-col gap-0.5">
        <button
          type="button"
          onClick={() => {
            releaseAll();
            setKeysOn((v) => !v);
          }}
          aria-pressed={keysOn}
          title={keysOn ? 'W A S D and arrow keys drive Kavach-3' : 'W A S D and arrow keys move the 3D camera'}
          className={`relative inline-flex items-center gap-1 self-start rounded-full after:absolute after:-inset-1 after:content-[''] px-1.5 py-px font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F6C6A6] ${
            keysOn ? 'bg-[#9BE3C8] text-[#191716]' : 'bg-white/[0.07] text-slate-200 hover:bg-white/15'
          }`}
        >
          {link === 'connecting' ? (
            <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
          ) : (
            <Gamepad2 className="h-2.5 w-2.5" aria-hidden="true" />
          )}
          <span>{keysOn ? 'Keys drive' : 'Keys: camera'}</span>
        </button>
        <button
          type="button"
          onClick={() => setMapKeyOpen((v) => !v)}
          aria-expanded={mapKeyOpen}
          aria-controls="robolab-map-key"
          className="relative inline-flex items-center gap-1 self-start rounded-full after:absolute after:-inset-1 after:content-[''] bg-white/[0.07] px-1.5 py-px font-medium text-slate-200 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F6C6A6]"
        >
          <MapIcon className="h-2.5 w-2.5" aria-hidden="true" />
          <span>{mapKeyOpen ? 'Hide key' : 'Key'}</span>
        </button>
        <span role="status" className={`text-[10px] leading-3 ${blocked && active.size && !blockedReason ? 'text-[#FFB3C1]' : 'text-slate-400'}`}>
          {status}
        </span>
      </div>
    </div>
    </div>
  );
};
