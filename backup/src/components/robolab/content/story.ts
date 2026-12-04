import { CLAY } from '../../three/clay';
import type { RobolabHardwareSubsystem, RobolabStoryBeat } from '../types';

export const ROBOLAB_STORY_BEATS: readonly RobolabStoryBeat[] = [
  {
    id: 'bay',
    label: '1. The Bay',
    kicker: 'Digital twin · ROS 2 Jazzy + Gazebo Harmonic',
    title: 'Commission Kavach-3 for an ever-changing server hall',
    body: 'You are the robotics software engineer bringing a TurtleBot3 Lime mobile manipulator online in a simulated Bengaluru data centre hall. Racks and floor crates shift between every run, so hardcoded coordinates fail: your robot must sense, localize, plan, and manipulate from live ROS 2 topics.',
    visual: 'bay',
  },
  {
    id: 'hardware',
    label: '2. Hardware',
    kicker: 'Interactive inspection · TurtleBot3 Lime',
    title: 'Inspect Kavach-3 subsystems and ROS 2 topics',
    body: 'Select any subsystem on the rover schematic to preview its sensor streams, actuators, and the missions where you will wire it up.',
    visual: 'hardware',
  },
  {
    id: 'workflow',
    label: '3. Workflow',
    kicker: '10 Missions · 5 Foundation (s1-s5) + 5 Advanced (a1-a5)',
    title: 'Four steps from starter file to signed marks',
    body: 'Every mission runs in your own isolated browser seat with live 3D telemetry, an in-browser code editor, unlimited practice runs, and automated physics grading.',
    visual: 'workflow',
  },
];

export const ROBOLAB_BAY_ROLES: ReadonlyArray<{ title: string; detail: string }> = [
  {
    title: 'Your role',
    detail: 'Write ROS 2 Python nodes, Xacro/SDF configs, and navigation or manipulation logic.',
  },
  {
    title: 'Your testbench',
    detail: 'Every seat runs an isolated headless Gazebo world streamed live into the 3D pane.',
  },
  {
    title: 'Your grader',
    detail: 'Automated physics checks verify real motion, tolerances, and obstacle clearance.',
  },
];

export const ROBOLAB_HARDWARE_SUBSYSTEMS: readonly RobolabHardwareSubsystem[] = [
  {
    id: 'lidar',
    label: '2D LiDAR Turret',
    shortLabel: '2D LiDAR',
    accentHex: CLAY.mint,
    topics: '/scan (sensor_msgs/LaserScan)',
    specLine: '360 rays · 0.12 to 3.5 m range · 5 Hz',
    purpose: 'Measures 360-degree distances to surrounding racks and crates for SLAM mapping, AMCL localization, and obstacle avoidance.',
    usedIn: ['s4', 's5', 'a4'],
  },
  {
    id: 'rgbd',
    label: 'Stereo RGB-D + IMU',
    shortLabel: 'RGB-D + IMU',
    accentHex: CLAY.sky,
    topics: '/camera/.../image_raw, /aligned_depth_to_color, /imu',
    specLine: '640x480 color + depth (12 Hz) · 6-axis IMU (50 Hz)',
    purpose: 'Streams color frames, aligned depth, camera intrinsics, gravity, and angular spin for perception and YOLOX object detection.',
    usedIn: ['s4', 'a1'],
  },
  {
    id: 'arm',
    label: '6-DOF Arm & Gripper',
    shortLabel: '6-DOF Arm',
    accentHex: CLAY.peach,
    topics: '/move_action, /arm_controller, /gripper_controller',
    specLine: '6 revolute joints + parallel gripper',
    purpose: 'Plans collision-aware trajectories with MoveIt 2 and executes top-down grasps without bumping nearby mugs or bottles.',
    usedIn: ['s2', 'a2', 'a3', 'a5'],
  },
  {
    id: 'base',
    label: 'Differential Drive Base',
    shortLabel: 'Drive Base',
    accentHex: CLAY.butter,
    topics: '/cmd_vel, /odom, /tf, /joint_states',
    specLine: 'DiffDrive wheels + frictionless casters · TF2 frames',
    purpose: 'Executes closed-loop linear travel, curved turns, and Nav2 autonomous patrols driven by wheel odometry and TF transforms.',
    usedIn: ['s1', 's2', 's3', 's5', 'a3', 'a4', 'a5'],
  },
];

export const ROBOLAB_WORKFLOW_STEPS: ReadonlyArray<{
  step: string;
  title: string;
  tag: string;
  detail: string;
}> = [
  {
    step: '1',
    title: 'Read & Edit',
    tag: 'Mission + Editor',
    detail: 'Follow the Brief on the left and click any Edit file chip to modify Python, YAML, or Xacro with Ctrl+S save.',
  },
  {
    step: '2',
    title: 'Run & Watch',
    tag: 'Terminal + 3D',
    detail: 'Run ROS 2 commands in the shell and inspect Kavach-3, LiDAR scans, and camera feeds live in Lichtblick 3D.',
  },
  {
    step: '3',
    title: 'Practice Free',
    tag: 'seat-check --practice',
    detail: 'Test your code against live Gazebo physics as often as you like with zero cooldown and zero impact on marks.',
  },
  {
    step: '4',
    title: 'Submit Graded',
    tag: 'seat-check',
    detail: 'Automated physics grading records signed marks (60 s cooldown) and advances your 0/10 mission progress bar.',
  },
];
