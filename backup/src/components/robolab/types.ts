import type { ReactNode } from 'react';

export type RobolabModuleCode =
  | 's1'
  | 's2'
  | 's3'
  | 's4'
  | 's5'
  | 'a1'
  | 'a2'
  | 'a3'
  | 'a4'
  | 'a5';

export const ROBOLAB_MODULE_CODES: readonly RobolabModuleCode[] = [
  's1',
  's2',
  's3',
  's4',
  's5',
  'a1',
  'a2',
  'a3',
  'a4',
  'a5',
] as const;

export type RobolabTrack = 'foundation' | 'advanced';

export type LichtblickLayoutFile =
  | 'base.json'
  | 'camera.json'
  | 'nav.json'
  | 'explore.json'
  | 'room.json'
  | 'detection.json'
  | 'manip.json';

export const LICHTBLICK_LAYOUT_FILES: readonly LichtblickLayoutFile[] = [
  'base.json',
  'camera.json',
  'nav.json',
  'explore.json',
  'room.json',
  'detection.json',
  'manip.json',
] as const;

export function resolveLabLayout(file: LichtblickLayoutFile, lab: string): LichtblickLayoutFile {
  if (file !== 'nav.json') return file;
  if (lab === 's5') return 'explore.json';
  if (lab === 'a3' || lab === 'a4' || lab === 'a5') return 'room.json';
  return file;
}

export const ROBOLAB_DEFAULT_LAYOUT: Record<RobolabModuleCode, LichtblickLayoutFile> = {
  s1: 'base.json',
  s2: 'base.json',
  s3: 'base.json',
  s4: 'camera.json',
  s5: 'nav.json',
  a1: 'detection.json',
  a2: 'base.json',
  a3: 'manip.json',
  a4: 'nav.json',
  a5: 'manip.json',
};

export const ROBOLAB_ALLOWED_FILES: Record<RobolabModuleCode, readonly string[]> = {
  s1: ['labs/s1/drop_cube.sdf', 'labs/s1/first_scene.py'],
  s2: ['labs/s2/lime_tuned.urdf.xacro', 'labs/s2/move_robot.py'],
  s3: ['labs/s3/bridge.yaml', 'labs/s3/drive_bridge.py'],
  s4: ['labs/s4/sensors.urdf.xacro', 'labs/s4/sensor_bridge.yaml', 'labs/s4/inspect_sensors.py'],
  s5: ['labs/s5/patrol.py', 'labs/s5/slam_params.yaml'],
  a1: ['labs/a1/detect.py'],
  a2: ['labs/a2/move_arm.py'],
  a3: ['labs/a3/pick_place.py'],
  a4: ['labs/a4/patrol_bt.py'],
  a5: ['labs/a5/tidy_room.py'],
};

export function isRobolabModuleCode(value: string | null | undefined): value is RobolabModuleCode {
  if (!value) return false;
  return (ROBOLAB_MODULE_CODES as readonly string[]).includes(value.trim().toLowerCase());
}

export function normalizeRobolabModuleCode(value: string | null | undefined): RobolabModuleCode {
  const cleaned = (value ?? '').trim().toLowerCase().replace(/^robolab-lime_/, '');
  return isRobolabModuleCode(cleaned) ? cleaned : 's1';
}

export function isAllowedLichtblickLayout(value: string | null | undefined): value is LichtblickLayoutFile {
  if (!value) return false;
  return (LICHTBLICK_LAYOUT_FILES as readonly string[]).includes(value);
}

export function isAllowedRobolabWorkspaceFile(lab: RobolabModuleCode, relPath: string): boolean {
  const normalized = relPath.trim().replace(/^~\//, '');
  return ROBOLAB_ALLOWED_FILES[lab].includes(normalized);
}

export type RobolabNormalizedStatus =
  | 'IDLE'
  | 'QUEUED'
  | 'PROVISIONING'
  | 'RUNNING'
  | 'FROZEN'
  | 'STOPPING'
  | 'STOPPED'
  | 'FAILED';

export type FrozenByRole = 'student' | 'instructor' | null;

export interface RobolabSessionUrls {
  foxglove_ws?: string;
  terminal_ws?: string;
  download_work?: string;
}

export interface RobolabSessionInfo {
  status: string;
  lab_module_code?: RobolabModuleCode | string;
  module_id?: RobolabModuleCode | string;
  generation?: string;
  assignment_id?: number | null;
  seat_id?: string;
  download_enabled?: boolean;
  frozen?: boolean;
  frozen_by?: FrozenByRole;
  lease_expires_at?: string | null;
  remaining_seconds?: number | null;
  preview_standin?: boolean;
  stopped_unexpectedly?: boolean;
  error_message?: string | null;
  urls?: RobolabSessionUrls;
  session?: {
    assignment_id?: number | null;
    generation?: string;
    module_id?: RobolabModuleCode | string;
    lab_module_code?: RobolabModuleCode | string;
    seat_id?: string;
    download_enabled?: boolean;
    frozen_by?: FrozenByRole;
    lease_expires_at?: string | null;
    remaining_seconds?: number | null;
    preview_standin?: boolean;
  };
  passed_modules?: string[];
}

export interface RobolabWsTicketResponse {
  ticket: string;
  expires_in?: number;
  scope?: 'foxglove' | 'terminal';
}

export interface RobolabCheckItem {
  name: string;
  ok: boolean;
  detail: string;
}

export interface RobolabLimitItem {
  check: string;
  metric: string;
  value: number;
  limit: number;
  op: string;
  unit: string;
}

export interface RobolabResultRecord {
  result_id: string;
  lab: RobolabModuleCode | string;
  module_id?: string;
  attempt: number;
  passed: boolean;
  score: number;
  max_score: number;
  duration_s?: number;
  message?: string;
  image_digest?: string;
  recorded_at: string;
  ingested_at?: string;
  checks: RobolabCheckItem[];
  limits: RobolabLimitItem[];
}

export interface RobolabResultsResponse {
  results: RobolabResultRecord[];
  passed_modules?: string[];
  best_scores?: Record<string, number>;
}

export interface RobolabSyncResultsResponse {
  fetched?: number;
  inserted?: number;
  duplicates?: number;
  invalid?: number;
  acked?: string[];
  results?: RobolabResultRecord[];
  passed_modules?: string[];
  latest?: RobolabResultRecord | null;
}

export type RobolabLayoutPreset = 'mission-left' | 'wide-top' | 'three-col';
export type RobolabFocusMode = '3d' | 'split' | 'terminal';
export type RobolabSlotId = 'slot-a' | 'slot-b' | 'slot-c';
export type RobolabPaneId = 'mission' | 'stage' | 'terminal';
export type RobolabSlotMap = Record<RobolabSlotId, RobolabPaneId>;
export type RobolabMissionTab = 'brief' | 'checks' | 'attempts';
export type RobolabTerminalTab = 'terminal' | 'editor';

export interface RobolabPreferences {
  tour_seen: boolean;
  intro_seen: boolean;
  layout_preset: RobolabLayoutPreset | string;
  notes_text?: string;
}

export interface RobolabPracticeVerdict {
  lab: RobolabModuleCode;
  passed: boolean;
  inconclusive?: boolean;
  score: number;
  maxScore: number;
  durationS?: number;
  checks: RobolabCheckItem[];
  message: string;
  recordedAt: string;
}

export interface RobolabGradingState {
  active: boolean;
  practice: boolean;
  lab: RobolabModuleCode;
  startedAt: number | null;
  lastPracticeVerdict: RobolabPracticeVerdict | null;
  cooldownUntil: number | null;
}

export interface RobolabClearedBanner {
  lab: RobolabModuleCode;
  score: number;
  maxScore: number;
  firstTry: boolean;
  isNewClear: boolean;
}

export interface FlipGridHandle {
  cancelFlip: () => void;
  previewSwap: () => void;
  restorePreviewSwap: () => void;
}

export type RobolabRunKind = 'practice' | 'graded' | 'shell';

export interface RobolabLabStep {
  title: string;
  body: string;
  details?: string[];
  file?: string;
  command?: string;
  shell?: string;
}

export interface RobolabLabContent {
  code: RobolabModuleCode;
  moduleId: string;
  track: RobolabTrack;
  trackLabel: string;
  tutorialRef: string;
  title: string;
  shortTitle: string;
  minutes: number;
  defaultLayout: LichtblickLayoutFile;
  dispatch: {
    speaker: string;
    role: string;
    message: string;
  };
  goal: string;
  steps: RobolabLabStep[];
  files: string[];
  keyTerms: string[];
  hints: string[];
  checkRules?: string[];
  passSummary: string;
  practiceNote: string;
}

export type RobolabGlossaryCategory =
  | 'platform'
  | 'simulation'
  | 'navigation'
  | 'perception'
  | 'manipulation'
  | 'grading';

export interface RobolabGlossaryTerm {
  id: string;
  term: string;
  fullForm: string;
  category: RobolabGlossaryCategory;
  plainEnglish: string;
  usedIn: RobolabModuleCode[];
}

export type RobolabHardwareSubsystemId = 'lidar' | 'rgbd' | 'arm' | 'base';

export interface RobolabHardwareSubsystem {
  id: RobolabHardwareSubsystemId;
  label: string;
  shortLabel: string;
  accentHex: string;
  topics: string;
  specLine: string;
  purpose: string;
  usedIn: RobolabModuleCode[];
}

export interface RobolabStoryBeat {
  id: 'bay' | 'hardware' | 'workflow';
  label: string;
  kicker: string;
  title: string;
  body: string;
  visual: 'bay' | 'hardware' | 'workflow';
}

export interface RobolabTourStop {
  id: string;
  title: string;
  body: string;
  target: string;
  pose: 'point' | 'hop' | 'nod' | 'wave';
  dir?: 'left' | 'right' | 'up' | 'down';
  placement: 'bottom' | 'right' | 'left' | 'top' | 'safe-left';
  action?: 'swap-preview' | 'help-finale';
}

export interface StoryColdOpenProps {
  open: boolean;
  onStartTour: () => void;
  onExploreOwn: () => void;
  onSkip: () => void;
}

export interface RoboticsTourProps {
  open: boolean;
  onClose: (completed: boolean) => void;
  onArriveHelpDock: () => void;
  cancelFlip: () => void;
  onPreviewSwap: () => void;
  onRestorePreviewSwap: () => void;
  onWorkspaceInertChange: (inert: boolean) => void;
}

export interface RoboticsGlossaryProps {
  open: boolean;
  highlightTermId: string | null;
  onClose: () => void;
}

export interface HelpMascotDockProps {
  beaconActive: boolean;
  arrivalNotice: string | null;
  onDismissArrival?: () => void;
  onOpenGlossary: () => void;
  graphicsChoice: 'auto' | 'lite' | 'full';
  onToggleGraphics: () => void;
  seatStatus: RobolabNormalizedStatus;
  freezing: boolean;
  onFreezeBreak: () => void;
  downloadEnabled: boolean;
  downloadFeatureEnabled?: boolean;
  downloadUrl: string | null;
  onDownloadWork?: () => void;
  downloadingWork?: boolean;
  onReplayStory: () => void;
  onReplayTour: () => void;
  onOpen3dGuide?: () => void;
  registerPopover?: (el: HTMLElement | null) => void;
}

export interface MissionPanelProps {
  labCode: RobolabModuleCode;
  activeTab: RobolabMissionTab;
  onTabChange: (tab: RobolabMissionTab) => void;
  seatStatus: RobolabNormalizedStatus;
  frozenBy: FrozenByRole;
  thawing: boolean;
  onThawSeat: () => void;
  onStartSeat?: () => void;
  startingSeat?: boolean;
  grading: RobolabGradingState;
  results: RobolabResultRecord[];
  passedModules: string[];
  clearedBanner: RobolabClearedBanner | null;
  onDismissCleared: () => void;
  onNextLab: (next: RobolabModuleCode) => void;
  onOpenGlossaryTerm: (termId: string) => void;
  onRunCommand: (command: string, kind: RobolabRunKind) => void;
  onOpenFileInEditor: (relPath: string) => void;
  onSyncResults: () => void;
  syncingResults: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  dragHandle?: ReactNode;
}
