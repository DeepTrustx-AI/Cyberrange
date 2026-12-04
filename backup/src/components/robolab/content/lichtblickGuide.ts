export type LichtblickGuideAction =
  | 'clean-3d'
  | 'presets'
  | 'toggle-2d'
  | 'open-inspect'
  | 'open-settings'
  | 'open-topics'
  | 'status-feed';

export interface LichtblickGuideStep {
  id: string;
  title: string;
  body: string;
  tip: string;
  action: LichtblickGuideAction;
  liveBadge?: string;
  pose: 'wave' | 'point' | 'hop' | 'nod';
}

export const LICHTBLICK_GUIDE_STEPS: readonly LichtblickGuideStep[] = [
  {
    id: 'orbit-3d',
    title: 'Move around Kavach-3',
    body: 'Left-drag to spin around the robot, right-drag to slide sideways, and scroll to zoom. Every command you run in ROS 2 shows up live here.',
    tip: 'Drag: Orbit · Right-drag: Pan · Scroll: Zoom',
    action: 'clean-3d',
    pose: 'wave',
  },
  {
    id: 'view-presets',
    title: 'Pick a ready-made view',
    body: 'Switch between Base 3D, Camera, Nav Map, Vision, and Arm & Grip instead of building panels from scratch. A small mint dot marks the best view for your current mission.',
    tip: 'Top bar presets · Instant switch per lab',
    action: 'presets',
    pose: 'point',
  },
  {
    id: 'toggle-2d',
    title: 'Flip between 3D and top-down 2D',
    body: 'Click the 3D button on the right edge to switch to a flat top-down map view for checking robot paths. Click it again anytime to tilt back to 3D.',
    tip: 'Right edge "3D" icon · Great for navigation maps',
    action: 'toggle-2d',
    liveBadge: 'Clicked live: switched to 2D top-down view',
    pose: 'hop',
  },
  {
    id: 'inspect-measure',
    title: 'Inspect objects & measure distance',
    body: 'Use the pointer icon to click any part of Kavach-3 or a LiDAR dot and see its exact position. Use the ruler right below it to click two floor spots and measure meters.',
    tip: 'Pointer = inspect values · Ruler = measure meters',
    action: 'open-inspect',
    liveBadge: 'Clicked live: opened Inspect panel',
    pose: 'point',
  },
  {
    id: 'panel-settings',
    title: 'Turn 3D layers on or off',
    body: 'Click the gear icon in the 3D panel header to open Settings on the left. Change camera follow mode or toggle layers like the floor grid, LiDAR scan, and robot model.',
    tip: 'Gear icon -> Frame, Scene, and Topics toggles',
    action: 'open-settings',
    liveBadge: 'Clicked live: opened 3D Settings sidebar',
    pose: 'point',
  },
  {
    id: 'live-topics',
    title: 'Check live ROS 2 topics',
    body: 'Open the Topics tab to see every live sensor and signal streaming from Kavach-3. If the robot looks still, check /clock and /tf here first.',
    tip: 'Topics tab -> live /clock, /tf, /scan & status',
    action: 'open-topics',
    liveBadge: 'Clicked live: opened live Topics list',
    pose: 'point',
  },
  {
    id: 'status-and-pause',
    title: 'Live status bar & battery saver',
    body: 'The bottom strip streams live /robolab/check_status messages, and you can type any topic name there to inspect raw data. Click Pause 3D or Reset in the top bar anytime while coding.',
    tip: 'Bottom strip = live messages · Pause 3D saves CPU',
    action: 'status-feed',
    liveBadge: 'Restored clean 3D workspace',
    pose: 'nod',
  },
];
