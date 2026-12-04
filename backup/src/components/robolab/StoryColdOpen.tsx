import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Mascot } from '../mascot/Mascot';
import { CLAY } from '../three/clay';
import {
  ROBOLAB_BAY_ROLES,
  ROBOLAB_HARDWARE_SUBSYSTEMS,
  ROBOLAB_STORY_BEATS,
  ROBOLAB_WORKFLOW_STEPS,
} from './content/story';
import type { RobolabHardwareSubsystemId, StoryColdOpenProps } from './types';

function DigitalTwinBayBlueprint() {
  return (
    <div className="rounded-2xl border border-white/12 bg-[#161311] p-4">
      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
        <span className="font-mono font-semibold text-[#9BE3C8]">map -&gt; odom -&gt; base_footprint</span>
        <span className="rounded-full border border-[#F6C6A6]/30 bg-[#F6C6A6]/12 px-2.5 py-0.5 font-medium text-[#F6C6A6]">
          Seeded per attempt
        </span>
      </div>
      <svg
        viewBox="0 0 420 236"
        className="h-[244px] w-full"
        role="img"
        aria-label="Digital twin calibration hall showing Kavach-3 with LiDAR scan ring, server racks, and seeded waypoints"
      >
        <defs>
          <linearGradient id="rl-bay-floor" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#26211d" />
            <stop offset="100%" stopColor="#181512" />
          </linearGradient>
        </defs>
        <polygon points="210,18 394,108 210,198 26,108" fill="url(#rl-bay-floor)" stroke="#493f37" strokeWidth="1.4" />
        <g stroke="#39312b" strokeWidth="1" opacity="0.75">
          <line x1="118" y1="63" x2="302" y2="153" />
          <line x1="164" y1="40" x2="348" y2="130" />
          <line x1="72" y1="86" x2="256" y2="176" />
          <line x1="118" y1="153" x2="302" y2="63" />
          <line x1="72" y1="130" x2="256" y2="40" />
          <line x1="164" y1="176" x2="348" y2="86" />
        </g>

        <ellipse
          cx="188"
          cy="120"
          rx="76"
          ry="34"
          fill="none"
          stroke={CLAY.mint}
          strokeWidth="1.6"
          strokeDasharray="5 5"
          opacity="0.78"
        />
        <path
          d="M 188 120 L 252 104 A 76 34 0 0 1 244 138 Z"
          fill={CLAY.mint}
          opacity="0.16"
        />

        <g transform="translate(96,50)">
          <polygon points="22,0 48,12 26,24 0,12" fill={CLAY.cream} />
          <polygon points="0,12 26,24 26,64 0,52" fill={CLAY.ink} />
          <polygon points="26,24 48,12 48,52 26,64" fill="#1e222e" />
          <line x1="6" y1="25" x2="20" y2="31" stroke={CLAY.mint} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="6" y1="35" x2="20" y2="41" stroke={CLAY.mint} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="6" y1="45" x2="17" y2="50" stroke={CLAY.butter} strokeWidth="2.4" strokeLinecap="round" />
        </g>

        <g transform="translate(248,44)">
          <polygon points="22,0 48,12 26,24 0,12" fill={CLAY.cream} />
          <polygon points="0,12 26,24 26,64 0,52" fill={CLAY.ink} />
          <polygon points="26,24 48,12 48,52 26,64" fill="#1e222e" />
          <line x1="6" y1="25" x2="20" y2="31" stroke={CLAY.sky} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="6" y1="35" x2="20" y2="41" stroke={CLAY.peach} strokeWidth="2.4" strokeLinecap="round" />
        </g>

        <g transform="translate(168,94)">
          <rect x="6" y="16" width="28" height="16" rx="6" fill={CLAY.cream} stroke="#c8beb2" strokeWidth="1.2" />
          <rect x="11" y="9" width="18" height="9" rx="4" fill={CLAY.ink} stroke={CLAY.mint} strokeWidth="1.2" />
          <circle cx="9" cy="31" r="5" fill={CLAY.ink} stroke={CLAY.peach} strokeWidth="1.5" />
          <circle cx="31" cy="31" r="5" fill={CLAY.ink} stroke={CLAY.peach} strokeWidth="1.5" />
          <path d="M 24 14 L 34 4 L 44 10" fill="none" stroke={CLAY.peach} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </g>

        <g transform="translate(268,108)">
          <polygon points="15,0 32,8 17,16 0,8" fill={CLAY.butter} />
          <polygon points="0,8 17,16 17,34 0,26" fill="#dfb95d" />
          <polygon points="17,16 32,8 32,26 17,34" fill="#c19d47" />
        </g>

        <path
          d="M 196 126 Q 236 146 276 128"
          fill="none"
          stroke={CLAY.peach}
          strokeWidth="2"
          strokeDasharray="4 4"
        />
        <circle cx="284" cy="124" r="4.5" fill={CLAY.peach} />

        <g fontSize="12" fontFamily="Inter Variable, Inter, sans-serif" fontWeight="600">
          <rect x="30" y="198" width="118" height="24" rx="12" fill="#231e1a" stroke="#4b4037" />
          <text x="89" y="214" textAnchor="middle" fill={CLAY.mint}>Live LiDAR sweep</text>
          <rect x="272" y="198" width="122" height="24" rx="12" fill="#231e1a" stroke="#4b4037" />
          <text x="333" y="214" textAnchor="middle" fill={CLAY.butter}>Waypoint target</text>
        </g>
      </svg>
    </div>
  );
}

function InteractiveKavachBlueprint({
  selected,
  onSelect,
}: {
  selected: RobolabHardwareSubsystemId;
  onSelect: (id: RobolabHardwareSubsystemId) => void;
}) {
  const ring = (id: RobolabHardwareSubsystemId) => selected === id;
  return (
    <div className="space-y-3">
      <div className="robolab-plinth rounded-2xl border border-white/12 bg-[#161311] p-3">
        <svg
          viewBox="0 0 460 264"
          className="h-[230px] w-full"
          role="img"
          aria-label="Interactive Kavach-3 hardware schematic with selectable 2D LiDAR, RGB-D and IMU, 6-DOF arm, and drive base"
        >
          <ellipse cx="226" cy="222" rx="164" ry="22" fill="#28221d" stroke="#4d4137" strokeWidth="1.2" />
          <ellipse cx="226" cy="218" rx="126" ry="13" fill="#14110f" opacity="0.72" />

          <path
            d="M 118 118 A 112 30 0 0 1 334 118"
            fill="none"
            stroke={CLAY.mint}
            strokeWidth={ring('lidar') ? '2.6' : '1.5'}
            strokeDasharray="5 4"
            opacity={ring('lidar') ? '0.95' : '0.45'}
          />

          <g
            onClick={() => onSelect('base')}
            className="cursor-pointer"
          >
            {ring('base') && (
              <rect
                x="146"
                y="156"
                width="160"
                height="62"
                rx="20"
                fill={CLAY.butter}
                opacity="0.14"
                stroke={CLAY.butter}
                strokeWidth="2"
              />
            )}
            <rect x="156" y="168" width="26" height="40" rx="11" fill={CLAY.ink} stroke={ring('base') ? CLAY.butter : '#575f74'} strokeWidth="2" />
            <rect x="270" y="168" width="26" height="40" rx="11" fill={CLAY.ink} stroke={ring('base') ? CLAY.butter : '#575f74'} strokeWidth="2" />
            <rect x="166" y="142" width="120" height="48" rx="16" fill={CLAY.cream} stroke="#cfc5b8" strokeWidth="1.5" />
          </g>

          <g
            onClick={() => onSelect('rgbd')}
            className="cursor-pointer"
          >
            {ring('rgbd') && (
              <rect
                x="166"
                y="148"
                width="120"
                height="32"
                rx="12"
                fill={CLAY.sky}
                opacity="0.16"
                stroke={CLAY.sky}
                strokeWidth="2"
              />
            )}
            <rect x="176" y="154" width="100" height="20" rx="8" fill={CLAY.ink} />
            <circle cx="196" cy="164" r="5" fill={CLAY.sky} />
            <circle cx="212" cy="164" r="5" fill={CLAY.sky} />
            <rect x="228" y="160" width="36" height="8" rx="4" fill={CLAY.mint} />
          </g>

          <rect x="176" y="122" width="100" height="18" rx="7" fill="#d9d1c7" />

          <g
            onClick={() => onSelect('lidar')}
            className="cursor-pointer"
          >
            {ring('lidar') && (
              <ellipse
                cx="226"
                cy="108"
                rx="46"
                ry="26"
                fill={CLAY.mint}
                opacity="0.16"
                stroke={CLAY.mint}
                strokeWidth="2"
              />
            )}
            <rect x="198" y="96" width="56" height="24" rx="10" fill={CLAY.ink} stroke={CLAY.mint} strokeWidth="2" />
            <rect x="212" y="104" width="28" height="6" rx="3" fill={CLAY.mint} />
          </g>

          <g
            onClick={() => onSelect('arm')}
            className="cursor-pointer"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {ring('arm') && (
              <path
                d="M 248 124 L 288 86 L 340 68 L 368 92"
                fill="none"
                stroke={CLAY.peach}
                strokeWidth="22"
                opacity="0.22"
              />
            )}
            <path d="M 248 124 L 288 86 L 340 68 L 368 92" fill="none" stroke={CLAY.peach} strokeWidth="12" />
            <path d="M 248 124 L 288 86 L 340 68 L 368 92" fill="none" stroke="#fff3ea" strokeWidth="2.5" opacity="0.45" />
            <circle cx="248" cy="124" r="8" fill={CLAY.ink} stroke={CLAY.cream} strokeWidth="2" />
            <circle cx="288" cy="86" r="8" fill={CLAY.ink} stroke={CLAY.cream} strokeWidth="2" />
            <circle cx="340" cy="68" r="7" fill={CLAY.ink} stroke={CLAY.cream} strokeWidth="2" />
            <path d="M 368 92 L 382 82 M 368 92 L 380 105" stroke={CLAY.cream} strokeWidth="4.5" />
          </g>

          <g fontSize="12" fontFamily="Inter Variable, Inter, sans-serif" fontWeight="600">
            <g onClick={() => onSelect('lidar')} className="cursor-pointer">
              <rect
                x="18"
                y="46"
                width="96"
                height="28"
                rx="14"
                fill={ring('lidar') ? '#1e352d' : '#241f1b'}
                stroke={ring('lidar') ? CLAY.mint : '#52463c'}
                strokeWidth={ring('lidar') ? '1.8' : '1.2'}
              />
              <text x="66" y="64" textAnchor="middle" fill={CLAY.mint}>2D LiDAR</text>
              <line x1="114" y1="60" x2="198" y2="104" stroke={ring('lidar') ? CLAY.mint : '#6b5c50'} strokeWidth="1.3" />
            </g>

            <g onClick={() => onSelect('rgbd')} className="cursor-pointer">
              <rect
                x="14"
                y="148"
                width="108"
                height="28"
                rx="14"
                fill={ring('rgbd') ? '#1b2c38' : '#241f1b'}
                stroke={ring('rgbd') ? CLAY.sky : '#52463c'}
                strokeWidth={ring('rgbd') ? '1.8' : '1.2'}
              />
              <text x="68" y="166" textAnchor="middle" fill={CLAY.sky}>RGB-D + IMU</text>
              <line x1="122" y1="162" x2="176" y2="164" stroke={ring('rgbd') ? CLAY.sky : '#6b5c50'} strokeWidth="1.3" />
            </g>

            <g onClick={() => onSelect('arm')} className="cursor-pointer">
              <rect
                x="336"
                y="18"
                width="108"
                height="28"
                rx="14"
                fill={ring('arm') ? '#3b261c' : '#241f1b'}
                stroke={ring('arm') ? CLAY.peach : '#52463c'}
                strokeWidth={ring('arm') ? '1.8' : '1.2'}
              />
              <text x="390" y="36" textAnchor="middle" fill={CLAY.peach}>6-DOF Arm</text>
              <line x1="364" y1="46" x2="340" y2="68" stroke={ring('arm') ? CLAY.peach : '#6b5c50'} strokeWidth="1.3" />
            </g>

            <g onClick={() => onSelect('base')} className="cursor-pointer">
              <rect
                x="334"
                y="174"
                width="108"
                height="28"
                rx="14"
                fill={ring('base') ? '#382f18' : '#241f1b'}
                stroke={ring('base') ? CLAY.butter : '#52463c'}
                strokeWidth={ring('base') ? '1.8' : '1.2'}
              />
              <text x="388" y="192" textAnchor="middle" fill={CLAY.butter}>Drive Base</text>
              <line x1="334" y1="188" x2="296" y2="188" stroke={ring('base') ? CLAY.butter : '#6b5c50'} strokeWidth="1.3" />
            </g>
          </g>
        </svg>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Select Kavach-3 subsystem">
        {ROBOLAB_HARDWARE_SUBSYSTEMS.map((sub) => {
          const active = selected === sub.id;
          return (
            <button
              key={sub.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(sub.id)}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[#F6C6A6]/60 bg-[#F6C6A6]/15 text-white'
                  : 'border-white/12 bg-white/[0.04] text-[#D8CEC3] hover:bg-white/[0.09] hover:text-white'
              }`}
            >
              <span
                className="mr-1.5 inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: sub.accentHex }}
                aria-hidden="true"
              />
              {sub.shortLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function StoryColdOpen({ open, onStartTour, onExploreOwn, onSkip }: StoryColdOpenProps) {
  const [stageIndex, setStageIndex] = useState(0);
  const [selectedSubsystem, setSelectedSubsystem] = useState<RobolabHardwareSubsystemId>('lidar');
  const skipBtnRef = useRef<HTMLButtonElement>(null);
  const startTourBtnRef = useRef<HTMLButtonElement>(null);

  const selectStage = useCallback((nextIndex: number) => {
    const clamped = Math.max(0, Math.min(ROBOLAB_STORY_BEATS.length - 1, nextIndex));
    setStageIndex(clamped);
  }, []);

  useEffect(() => {
    if (!open) return;
    setStageIndex(0);
    setSelectedSubsystem('lidar');
    const raf = window.requestAnimationFrame(() => {
      skipBtnRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (stageIndex === ROBOLAB_STORY_BEATS.length - 1) {
      startTourBtnRef.current?.focus();
    }
  }, [open, stageIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onSkip();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        setStageIndex((curr) => Math.min(ROBOLAB_STORY_BEATS.length - 1, curr + 1));
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        setStageIndex((curr) => Math.max(0, curr - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onSkip]);

  if (!open) return null;

  const activeStage = ROBOLAB_STORY_BEATS[stageIndex] ?? ROBOLAB_STORY_BEATS[0];
  const activeSub =
    ROBOLAB_HARDWARE_SUBSYSTEMS.find((item) => item.id === selectedSubsystem) ??
    ROBOLAB_HARDWARE_SUBSYSTEMS[0];
  const isFirst = stageIndex === 0;
  const isLast = stageIndex === ROBOLAB_STORY_BEATS.length - 1;

  return (
    <div
      className="robolab-cinema px-4 py-5 sm:px-8 sm:py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`robolab-story-title-${activeStage.id}`}
    >
      <div className="mx-auto flex w-full max-w-[960px] flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full border border-[#F6C6A6]/30 bg-[#F6C6A6]/12 px-3 py-1 text-xs font-semibold text-[#F6C6A6]">
            Kavach-3 Robotics Lab
          </span>
          <div
            className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] p-1"
            role="tablist"
            aria-label="Commissioning briefing stages"
          >
            {ROBOLAB_STORY_BEATS.map((stage, idx) => {
              const selected = idx === stageIndex;
              return (
                <button
                  key={stage.id}
                  id={`robolab-story-tab-${stage.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`robolab-story-panel-${stage.id}`}
                  onClick={() => selectStage(idx)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-[#F6C6A6] text-[#1A1613]'
                      : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {stage.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          ref={skipBtnRef}
          type="button"
          onClick={onSkip}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-[#F6F1E9] hover:bg-white/12"
        >
          Skip briefing
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mx-auto my-5 w-full max-w-[960px] rounded-[28px] border border-white/12 bg-[#1c1815]/95 p-6 shadow-2xl sm:p-8">
        {ROBOLAB_STORY_BEATS.map((stage, idx) => {
          const active = idx === stageIndex;
          if (!active) return null;
          return (
            <section
              key={stage.id}
              id={`robolab-story-panel-${stage.id}`}
              role="tabpanel"
              aria-labelledby={`robolab-story-tab-${stage.id}`}
              className="robolab-cinema-panel min-h-[400px]"
            >
              {stage.visual === 'bay' && (
                <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1.05fr_0.95fr]">
                  <div className="text-left">
                    <span className="inline-block rounded-full border border-[#9BE3C8]/30 bg-[#9BE3C8]/12 px-3 py-1 text-xs font-semibold text-[#9BE3C8]">
                      {stage.kicker}
                    </span>
                    <h1
                      id={`robolab-story-title-${stage.id}`}
                      className="mt-3 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
                    >
                      {stage.title}
                    </h1>
                    <p className="mt-3 text-sm leading-6 text-[#E4DBD0]">
                      {stage.body}
                    </p>
                    <div className="mt-5 grid grid-cols-1 gap-2.5">
                      {ROBOLAB_BAY_ROLES.map((item) => (
                        <div
                          key={item.title}
                          className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-left"
                        >
                          <p className="text-xs font-semibold text-[#F6C6A6]">{item.title}</p>
                          <p className="mt-0.5 text-sm leading-5 text-[#EFE7DE]">{item.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <DigitalTwinBayBlueprint />
                </div>
              )}

              {stage.visual === 'hardware' && (
                <div className="space-y-5">
                  <div className="text-left">
                    <span className="inline-block rounded-full border border-[#F6C6A6]/30 bg-[#F6C6A6]/12 px-3 py-1 text-xs font-semibold text-[#F6C6A6]">
                      {stage.kicker}
                    </span>
                    <h1
                      id={`robolab-story-title-${stage.id}`}
                      className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
                    >
                      {stage.title}
                    </h1>
                    <p className="mt-1.5 text-sm leading-6 text-[#D8CEC3]">
                      {stage.body}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1.1fr_0.9fr]">
                    <InteractiveKavachBlueprint
                      selected={selectedSubsystem}
                      onSelect={setSelectedSubsystem}
                    />

                    <div
                      role="region"
                      aria-live="polite"
                      aria-label="Selected subsystem specifications"
                      className="flex h-full flex-col justify-between rounded-2xl border border-white/12 bg-white/[0.04] p-5 text-left"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="font-display text-lg font-bold text-white">
                            {activeSub.label}
                          </h2>
                          <span
                            className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-[#181411]"
                            style={{ backgroundColor: activeSub.accentHex }}
                          >
                            Active inspection
                          </span>
                        </div>

                        <dl className="mt-4 space-y-3 text-sm">
                          <div className="rounded-xl border border-white/8 bg-[#151210] px-3.5 py-2.5">
                            <dt className="text-xs font-medium text-white/60">ROS 2 topics</dt>
                            <dd className="mt-1 font-mono text-xs text-[#9BE3C8]">
                              {activeSub.topics}
                            </dd>
                            <dd className="mt-1 text-xs tabular text-white/75">
                              {activeSub.specLine}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-white/60">What it solves</dt>
                            <dd className="mt-1 text-sm leading-6 text-[#EFE7DE]">
                              {activeSub.purpose}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-white/60">Used in missions</dt>
                            <dd className="mt-1.5 flex flex-wrap gap-1.5">
                              {activeSub.usedIn.map((code) => (
                                <span
                                  key={code}
                                  className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#F6C6A6]"
                                >
                                  {code}
                                </span>
                              ))}
                            </dd>
                          </div>
                        </dl>
                      </div>

                      <p className="mt-4 border-t border-white/10 pt-3 text-xs text-white/60">
                        Click any subsystem on Kavach-3 to inspect its sensors and ROS 2 topics.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {stage.visual === 'workflow' && (
                <div className="space-y-6">
                  <div className="text-left">
                    <span className="inline-block rounded-full border border-[#9BE3C8]/30 bg-[#9BE3C8]/12 px-3 py-1 text-xs font-semibold text-[#9BE3C8]">
                      {stage.kicker}
                    </span>
                    <h1
                      id={`robolab-story-title-${stage.id}`}
                      className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
                    >
                      {stage.title}
                    </h1>
                    <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[#D8CEC3]">
                      {stage.body}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {ROBOLAB_WORKFLOW_STEPS.map((item) => (
                      <article
                        key={item.step}
                        className="flex flex-col justify-between rounded-2xl border border-white/12 bg-white/[0.04] p-4 text-left sm:p-5"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F6C6A6] font-display text-xs font-extrabold tabular text-[#1a1613]">
                              {item.step}
                            </span>
                            <h2 className="font-display text-base font-bold text-white">
                              {item.title}
                            </h2>
                          </div>
                          <span className="mt-2.5 inline-block whitespace-nowrap rounded-full border border-[#9BE3C8]/25 bg-[#9BE3C8]/10 px-2.5 py-0.5 font-mono text-xs text-[#9BE3C8]">
                            {item.tag}
                          </span>
                          <p className="mt-2.5 text-xs leading-5 text-[#E0D6CB]">{item.detail}</p>
                        </div>
                      </article>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/14 bg-white/[0.06] p-4 sm:p-5">
                    <div className="flex min-w-0 flex-1 items-center gap-3.5 text-left">
                      <div className="shrink-0 rounded-2xl bg-white/10 p-1.5">
                        <Mascot pose="wave" size={48} interactive={false} />
                      </div>
                      <p className="text-sm leading-6 text-[#F6F1E9]">
                        Ready to enter your Kavach-3 workbench? Start with a 60-second interactive tour or dive straight into Lab s1.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={onExploreOwn}
                        className="rounded-full border border-white/20 bg-white/[0.06] px-4 py-2 text-sm font-medium text-[#F6F1E9] hover:bg-white/12"
                      >
                        Enter workbench
                      </button>
                      <button
                        ref={startTourBtnRef}
                        type="button"
                        onClick={onStartTour}
                        className="inline-flex items-center gap-2 rounded-full bg-[#e0723b] px-5 py-2 text-sm font-semibold text-white hover:bg-[#eb814c]"
                      >
                        Start 60-sec tour
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>

      <div className="mx-auto flex w-full max-w-[960px] items-center justify-between gap-3">
        <button
          type="button"
          disabled={isFirst}
          onClick={() => selectStage(stageIndex - 1)}
          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-[#F6F1E9] hover:bg-white/12 disabled:opacity-35"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back
        </button>

        <span className="text-xs tabular text-white/60">
          Stage {stageIndex + 1} of {ROBOLAB_STORY_BEATS.length} · Use arrow keys or Esc to skip
        </span>

        {!isLast ? (
          <button
            type="button"
            onClick={() => selectStage(stageIndex + 1)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F6C6A6] px-4 py-1.5 text-xs font-semibold text-[#1a1613] hover:bg-[#f2b890]"
          >
            Continue
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : (
          <span className="text-xs font-medium text-[#9BE3C8]">
            Replay anytime from Help
          </span>
        )}
      </div>
    </div>
  );
}
