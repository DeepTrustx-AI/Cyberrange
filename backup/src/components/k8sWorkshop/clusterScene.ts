import {
  BoxGeometry, ConeGeometry, CylinderGeometry, DoubleSide, EdgesGeometry, ExtrudeGeometry, Group, InstancedMesh,
  LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Object3D, OrthographicCamera,
  PlaneGeometry, QuadraticBezierCurve3, Raycaster, Scene, ShadowMaterial, Shape, SphereGeometry, TorusGeometry,
  Vector2, Vector3, type WebGLRenderer,
} from 'three';
import { CLAY } from '../three/clay';
import { PLINTH_TOP as PT, block, clay, compileInParallel, cylinder, disposeTree, glow, lightScene, mesh, mixHex, studioEnvironment } from '../three/world/kit';
import type { AreaId } from './content';

// The lab as a clay model. Each building is a real part of the learner's seat: the
// Git server, the image registry, the public apps, the nodes, the API server, the
// guards and the AWS account. The four that live inside Kubernetes share one raised
// platform, the cluster. In front of each building stands one small block per
// module: an outline until the checker passes it, then solid mint.

type Step = (t: number) => void;
interface Part { group: Group; steps: Step[]; top: number }
export interface ScreenPoint { x: number; y: number }

const SLAB = 0.34;
const PLINTH = 4.4;
const U = (u: number, v: number): [number, number] => [(u + v) / Math.SQRT2, (v - u) / Math.SQRT2];

// Where every area stands: [x, z] on the ground, and whether it is on the platform.
const PLACES: Record<AreaId, { at: [number, number]; inside: boolean }> = {
  code: { at: U(-12.6, 1.9), inside: false },
  registry: { at: U(-9.9, -3.7), inside: false },
  nodes: { at: [-2.75, 2.75], inside: true },
  front: { at: [2.75, 2.75], inside: true },
  control: { at: [-2.75, -2.75], inside: true },
  guard: { at: [2.75, -2.75], inside: true },
  cloud: { at: U(10.9, -1.2), inside: false },
};

// How an intruder gets from one area to the next.
const PATHS: [AreaId, AreaId][] = [
  ['code', 'registry'], ['registry', 'nodes'], ['front', 'nodes'], ['nodes', 'control'], ['control', 'cloud'],
];

const tone = (color: string, dark: boolean, amount = 0.7) => (dark ? mixHex(color, '#2B241F', amount) : color);

function prism(width: number, height: number, depth: number, color: string, x: number, y: number, z: number) {
  const shape = new Shape();
  shape.moveTo(-depth / 2, 0);
  shape.lineTo(depth / 2, 0);
  shape.lineTo(-depth / 2, height);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
  geometry.translate(0, 0, -width / 2);
  geometry.rotateY(-Math.PI / 2);
  const m = mesh(geometry, color);
  m.position.set(x, y, z);
  return m;
}

function lamp(color: string, light: string, r = 0.07, intensity = 0.9) {
  const m = mesh(new SphereGeometry(r, 16, 12), color, 0.3);
  glow(m, light, intensity);
  return m;
}

function tree(x: number, z: number, s = 1) {
  const g = new Group();
  g.add(cylinder(0.07 * s, 0.35 * s, '#C9A98A', 0, 0, 0));
  const crown = mesh(new ConeGeometry(0.34 * s, 0.85 * s, 24), '#8FD3B8');
  crown.position.y = 0.72 * s;
  g.add(crown);
  g.position.set(x, 0, z);
  return g;
}

// ---- the seven buildings, each on its own plinth, facing the camera corner

function buildYard(): Part {
  const group = new Group();
  const steps: Step[] = [];
  group.add(block(2.5, 1.45, 1.9, CLAY.cream, -0.35, PT, -0.7, 0.12));
  for (let i = 0; i < 3; i++) group.add(prism(2.5, 0.55, 0.6, CLAY.peach, -0.35, PT + 1.45, -1.33 + i * 0.63));
  group.add(cylinder(0.17, 1.25, '#E7B08F', 0.55, PT + 1.45, -1.35));
  const puffs = [0, 1, 2].map(() => {
    const puff = mesh(new SphereGeometry(0.17, 20, 14), CLAY.white, 0.8);
    puff.castShadow = false;
    group.add(puff);
    return puff;
  });
  // The code on the wall: one line keeps blinking out, like the deleted file.
  group.add(block(1.55, 0.95, 0.06, CLAY.ink, -0.55, PT + 0.28, 0.28, 0.05));
  const lines: [number, string, number, number][] = [
    [0.7, CLAY.mint, 1.02, 0], [0.95, CLAY.white, 0.85, 0.12], [0.6, CLAY.butter, 0.68, 0.12], [0.85, CLAY.white, 0.51, 0],
  ];
  const drawn = lines.map(([w, color, y, indent]) => {
    const line = block(w, 0.07, 0.03, color, -1.15 + indent + w / 2, PT + y, 0.33, 0.02);
    glow(line, color, 0.25);
    group.add(line);
    return line;
  });
  // A door on the right side and a belt that carries finished builds away.
  group.add(block(0.06, 0.95, 0.9, '#D9C7B0', 0.93, PT, -0.7, 0.03));
  group.add(block(1.15, 0.24, 0.72, '#BFC5CF', 1.5, PT, -0.7, 0.07));
  const builds = [0, 1, 2].map((i) => {
    const cube = block(0.32, 0.32, 0.32, [CLAY.sky, CLAY.butter, CLAY.blush][i], 0, PT + 0.24, -0.7, 0.07);
    group.add(cube);
    return cube;
  });
  steps.push((t) => {
    puffs.forEach((puff, i) => {
      const p = (t * 0.28 + i / 3) % 1;
      puff.position.set(0.55 + p * 0.35, PT + 2.8 + p * 1.1, -1.35);
      puff.scale.setScalar(0.35 + Math.sin(p * Math.PI) * 0.9);
    });
    drawn[2].visible = Math.floor(t * 0.8) % 3 !== 0;
    builds.forEach((cube, i) => {
      const p = (t * 0.2 + i / 3) % 1;
      cube.position.x = 1.02 + p * 0.95;
      cube.scale.setScalar(Math.min(1, p * 8, (1 - p) * 8));
    });
  });
  return { group, steps, top: 3.2 };
}

function buildRegistry(): Part {
  const group = new Group();
  const steps: Step[] = [];
  group.add(block(3.2, 2.95, 0.5, CLAY.cream, 0, PT, -1.5, 0.12));
  [-1.52, 1.52].forEach((x) => group.add(block(0.16, 2.95, 1.15, CLAY.cream, x, PT, -0.95, 0.06)));
  const colors = [CLAY.sky, CLAY.peach, CLAY.mint, CLAY.butter, CLAY.blush, CLAY.sky, CLAY.white, CLAY.peach, CLAY.mint, CLAY.sky, CLAY.butter, CLAY.blush];
  let pulled: Mesh | null = null;
  for (let row = 0; row < 3; row++) {
    group.add(block(3.0, 0.1, 1.1, '#D9C7B0', 0, PT + 0.1 + row * 0.92, -0.95, 0.04));
    for (let col = 0; col < 4; col++) {
      const cube = block(0.56, 0.56, 0.56, colors[row * 4 + col], -1.08 + col * 0.72, PT + 0.2 + row * 0.92, -0.88, 0.1);
      // Stripes on the side of each box: the layers an image is made of.
      [0.16, 0.34].forEach((y) => group.add(block(0.4, 0.035, 0.02, '#FFFFFF', -1.08 + col * 0.72, PT + 0.2 + row * 0.92 + y, -0.595, 0.01)));
      group.add(cube);
      if (row === 1 && col === 2) pulled = cube;
    }
  }
  group.add(block(1.7, 0.42, 0.22, CLAY.ink, 0, PT + 2.98, -1.4, 0.08));
  const open = lamp(CLAY.peach, '#FF9C66', 0.09);
  open.position.set(-0.6, PT + 3.19, -1.26);
  group.add(open);
  group.add(block(0.8, 0.08, 0.03, CLAY.white, 0.15, PT + 3.15, -1.28, 0.02));
  // The lock that nobody closed.
  const lock = new Group();
  lock.add(block(0.5, 0.42, 0.24, CLAY.butter, 0, 0, 0, 0.08));
  const shackle = mesh(new TorusGeometry(0.16, 0.045, 12, 28, Math.PI), '#BFC5CF', 0.35);
  shackle.position.set(0.16, 0.44, 0);
  shackle.rotation.z = 0.5;
  lock.add(shackle);
  lock.position.set(1.35, PT, 0.45);
  group.add(lock);
  steps.push((t) => {
    const out = Math.max(0, Math.sin(t * 0.9));
    if (pulled) pulled.position.z = -0.88 + out * 0.75;
    (open.material as MeshPhysicalMaterial).emissiveIntensity = 0.5 + 0.5 * Math.max(0, Math.sin(t * 2.4));
  });
  return { group, steps, top: 3.7 };
}

function buildFront(): Part {
  const group = new Group();
  const steps: Step[] = [];
  group.add(block(3.0, 1.95, 1.9, CLAY.cream, -0.1, PT, -0.75, 0.12));
  group.add(block(3.2, 0.2, 2.1, CLAY.sky, -0.1, PT + 1.95, -0.75, 0.08));
  // A shop window that is a browser window.
  group.add(block(1.55, 1.1, 0.07, CLAY.ink, -0.65, PT + 0.32, 0.22, 0.05));
  group.add(block(1.55, 0.2, 0.04, '#4A5162', -0.65, PT + 1.22, 0.26, 0.03));
  [CLAY.peach, CLAY.butter, CLAY.mint].forEach((c, i) => {
    const dot = lamp(c, c, 0.045, 0.5);
    dot.position.set(-1.3 + i * 0.14, PT + 1.32, 0.3);
    group.add(dot);
  });
  const loading = block(1.2, 0.09, 0.03, CLAY.mint, -0.65, PT + 0.75, 0.28, 0.03);
  glow(loading, CLAY.mint, 0.6);
  group.add(loading);
  group.add(block(0.62, 1.2, 0.07, CLAY.peach, 0.85, PT, 0.22, 0.05));
  const knob = lamp(CLAY.butter, CLAY.butter, 0.05, 0.4);
  knob.position.set(1.04, PT + 0.6, 0.28);
  group.add(knob);
  for (let i = 0; i < 7; i++) {
    const stripe = block(0.43, 0.07, 0.8, i % 2 ? CLAY.white : CLAY.peach, -1.39 + i * 0.43, 0, 0, 0.03);
    stripe.position.set(-1.39 + i * 0.43, PT + 1.68, 0.5);
    stripe.rotation.x = 0.42;
    group.add(stripe);
  }
  // The dish that fetches anything it is asked to.
  const dish = new Group();
  const bowl = mesh(new SphereGeometry(0.42, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2.6), CLAY.white, 0.4);
  (bowl.material as MeshPhysicalMaterial).side = DoubleSide;
  bowl.rotation.x = Math.PI;
  bowl.position.y = 0.42;
  dish.add(bowl);
  const tip = lamp(CLAY.peach, '#FF9C66', 0.07);
  tip.position.y = 0.4;
  dish.add(tip);
  const holder = new Group();
  holder.add(dish);
  dish.rotation.x = 0.75;
  holder.position.set(0.75, PT + 2.4, -1.0);
  group.add(cylinder(0.06, 0.35, '#BFC5CF', 0.75, PT + 2.12, -1.0), holder);
  steps.push((t) => {
    holder.rotation.y = 0.6 + Math.sin(t * 0.6) * 0.7;
    const p = (t * 0.45) % 1;
    loading.scale.x = Math.max(0.02, p);
    loading.position.x = -0.65 - 0.6 * (1 - p);
    (tip.material as MeshPhysicalMaterial).emissiveIntensity = 0.4 + 0.8 * Math.max(0, Math.sin(t * 3));
  });
  return { group, steps, top: 3.2 };
}

function buildNodes(): Part {
  const group = new Group();
  const steps: Step[] = [];
  const leds: { m: MeshPhysicalMaterial; phase: number; hot: boolean }[] = [];
  [-1.28, 0, 1.28].forEach((x, r) => {
    group.add(block(1.08, 2.0, 1.3, r === 1 ? '#EFE7DA' : CLAY.cream, x, PT, -0.8, 0.11));
    for (let i = 0; i < 4; i++) {
      group.add(block(0.86, 0.3, 0.05, i === 3 ? '#4A5162' : CLAY.ink, x, PT + 0.2 + i * 0.43, -0.13, 0.04));
      for (let j = 0; j < 3; j++) {
        const hot = r === 2 && i < 2;
        const led = lamp(hot ? CLAY.peach : CLAY.mint, hot ? '#FF7A4D' : '#5FD3A8', 0.042);
        led.position.set(x + 0.3 - j * 0.14, PT + 0.35 + i * 0.43, -0.09);
        leds.push({ m: led.material as MeshPhysicalMaterial, phase: r * 2.1 + i * 1.3 + j, hot });
        group.add(led);
      }
    }
  });
  // The pods, sitting on the machines that run them. One of them is mining.
  const pods: [number, number, string][] = [[-1.5, -1.05, CLAY.mint], [-1.02, -0.6, CLAY.sky], [-0.22, -1.0, CLAY.butter], [0.24, -0.55, CLAY.mint], [1.06, -1.1, CLAY.sky]];
  pods.forEach(([x, z, c]) => group.add(block(0.42, 0.42, 0.42, c, x, PT + 2.0, z, 0.09)));
  const miner = block(0.52, 0.52, 0.52, '#F08A6C', 1.46, PT + 2.0, -0.55, 0.11);
  const heat = glow(miner, '#FF5A33', 0.5);
  group.add(miner);
  const sparks = [0, 1, 2].map((i) => {
    const spark = block(0.11, 0.11, 0.11, CLAY.butter, 0, 0, 0, 0.03);
    glow(spark, '#FFC45C', 0.9);
    spark.castShadow = false;
    spark.userData.phase = i / 3;
    group.add(spark);
    return spark;
  });
  steps.push((t) => {
    leds.forEach((led) => {
      led.m.emissiveIntensity = led.hot
        ? (Math.floor(t * 6 + led.phase * 3) % 3 === 0 ? 0.1 : 1.3)
        : 0.35 + 0.5 * Math.max(0, Math.sin(t * 2 + led.phase));
    });
    miner.rotation.z = Math.sin(t * 13) * 0.035;
    heat.emissiveIntensity = 0.45 + 0.35 * Math.sin(t * 5);
    sparks.forEach((spark) => {
      const p = (t * 0.7 + spark.userData.phase) % 1;
      const a = spark.userData.phase * Math.PI * 2 + 0.6;
      spark.position.set(1.46 + Math.cos(a) * p * 0.55, PT + 2.6 + p * 0.95 - p * p * 0.3, -0.55 + Math.sin(a) * p * 0.55);
      spark.scale.setScalar(1 - p);
      spark.rotation.set(t * 4, t * 3, 0);
    });
  });
  return { group, steps, top: 3.4 };
}

function buildControl(): Part {
  const group = new Group();
  const steps: Step[] = [];
  group.add(cylinder(1.6, 0.25, '#D9C7B0', 0, PT, -0.35));
  group.add(cylinder(1.35, 1.55, CLAY.cream, 0, PT + 0.25, -0.35));
  group.add(cylinder(1.38, 0.42, CLAY.ink, 0, PT + 1.0, -0.35));
  const panes: MeshPhysicalMaterial[] = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const pane = block(0.26, 0.24, 0.05, CLAY.butter, 0, 0, 0, 0.03);
    pane.position.set(Math.sin(a) * 1.39, PT + 1.21, -0.35 + Math.cos(a) * 1.39);
    pane.rotation.y = a;
    panes.push(glow(pane, '#FFC45C', 0.6));
    group.add(pane);
  }
  group.add(cylinder(1.58, 0.2, CLAY.peach, 0, PT + 1.8, -0.35));
  const dome = mesh(new SphereGeometry(1.28, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), CLAY.sky);
  dome.position.set(0, PT + 2.0, -0.35);
  dome.scale.y = 0.82;
  group.add(dome);
  // Requests going round the API server.
  const ring = new Group();
  const band = mesh(new TorusGeometry(1.62, 0.045, 12, 72), CLAY.white, 0.35);
  band.rotation.x = Math.PI / 2;
  ring.add(band);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const bead = lamp([CLAY.mint, CLAY.butter, CLAY.peach][i], ['#5FD3A8', '#FFC45C', '#FF9C66'][i], 0.13);
    bead.position.set(Math.cos(a) * 1.62, 0, Math.sin(a) * 1.62);
    ring.add(bead);
  }
  ring.position.set(0, PT + 2.75, -0.35);
  ring.rotation.z = 0.2;
  group.add(ring);
  const tip = lamp(CLAY.butter, '#FFC45C', 0.15);
  tip.position.set(0, PT + 3.2, -0.35);
  group.add(cylinder(0.05, 0.3, '#BFC5CF', 0, PT + 2.95, -0.35), tip);
  group.add(block(0.62, 0.85, 0.12, CLAY.peach, 0, PT + 0.1, 1.02, 0.05));
  const spin = new Group();
  spin.add(ring);
  group.add(spin);
  steps.push((t) => {
    ring.rotation.y = t * 0.7;
    panes.forEach((p, i) => { p.emissiveIntensity = Math.sin(t * 0.9 + i * 2.4) > -0.5 ? 0.75 : 0.12; });
    (tip.material as MeshPhysicalMaterial).emissiveIntensity = 0.5 + 0.5 * Math.sin(t * 2);
  });
  return { group, steps, top: 4.0 };
}

function buildGuard(dark: boolean): Part {
  const group = new Group();
  const steps: Step[] = [];
  group.add(block(1.5, 1.7, 1.5, CLAY.cream, -0.2, PT, -0.8, 0.12));
  group.add(block(1.8, 0.2, 1.8, CLAY.mint, -0.2, PT + 1.7, -0.8, 0.08));
  group.add(block(1.05, 0.5, 0.06, CLAY.ink, -0.2, PT + 0.95, -0.03, 0.05));
  const eye = lamp(CLAY.mint, '#5FD3A8', 0.08);
  eye.position.set(-0.2, PT + 1.2, 0.03);
  group.add(eye);
  // A wall with a gap in it: the network rules that are missing.
  [-1.75, -1.2, 1.0, 1.55].forEach((x, i) => {
    group.add(block(0.48, 0.72, 0.36, i % 2 ? CLAY.blush : '#EFE7DA', x, PT, 0.72, 0.08));
    group.add(block(0.48, 0.14, 0.42, '#D9C7B0', x, PT + 0.72, 0.72, 0.05));
  });
  const shield = new Shape();
  shield.moveTo(0, 0.42);
  shield.bezierCurveTo(0.14, 0.34, 0.26, 0.31, 0.36, 0.31);
  shield.bezierCurveTo(0.36, -0.05, 0.22, -0.28, 0, -0.42);
  shield.bezierCurveTo(-0.22, -0.28, -0.36, -0.05, -0.36, 0.31);
  shield.bezierCurveTo(-0.26, 0.31, -0.14, 0.34, 0, 0.42);
  const plaque = mesh(new ExtrudeGeometry(shield, { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }), CLAY.mint);
  plaque.position.set(0.58, PT + 1.0, -0.8);
  plaque.rotation.y = Math.PI / 2;
  group.add(plaque);
  // The search light that sweeps the platform.
  group.add(cylinder(0.1, 0.75, '#BFC5CF', -0.2, PT + 1.9, -0.8));
  const head = new Group();
  head.add(block(0.62, 0.4, 0.46, CLAY.ink, 0, -0.2, 0, 0.1));
  const lens = lamp(CLAY.butter, '#FFD68A', 0.17, 1.2);
  lens.position.set(0, 0, 0.25);
  head.add(lens);
  const beam = new Mesh(
    new ConeGeometry(1.05, 3.6, 40, 1, true),
    new MeshBasicMaterial({ color: '#FFE0A3', transparent: true, opacity: dark ? 0.13 : 0.28, side: DoubleSide, depthWrite: false }),
  );
  beam.rotation.x = -Math.PI / 2;
  beam.position.z = 2.05;
  head.add(beam);
  head.position.set(-0.2, PT + 2.85, -0.8);
  head.rotation.order = 'YXZ';
  head.rotation.x = 0.24;
  group.add(head);
  steps.push((t) => {
    head.rotation.y = -0.5 + Math.sin(t * 0.55) * 1.15;
    (eye.material as MeshPhysicalMaterial).emissiveIntensity = Math.floor(t * 1.6) % 4 === 0 ? 0.1 : 0.9;
  });
  return { group, steps, top: 3.6 };
}

function buildCloud(): Part {
  const group = new Group();
  const steps: Step[] = [];
  group.add(block(1.6, 1.5, 1.5, CLAY.cream, -0.75, PT, -0.65, 0.12));
  group.add(block(1.15, 1.0, 1.15, CLAY.sky, 0.95, PT, -0.45, 0.12));
  const door = mesh(new CylinderGeometry(0.52, 0.52, 0.12, 48), CLAY.ink, 0.4);
  door.rotation.x = Math.PI / 2;
  door.position.set(-0.75, PT + 0.75, 0.13);
  group.add(door);
  const wheel = new Group();
  wheel.add(mesh(new TorusGeometry(0.27, 0.05, 12, 40), CLAY.butter, 0.35));
  [0, 1, 2].forEach((i) => {
    const spoke = block(0.54, 0.06, 0.06, CLAY.butter, 0, -0.03, 0, 0.02);
    const arm = new Group();
    arm.add(spoke);
    arm.rotation.z = (i / 3) * Math.PI;
    wheel.add(arm);
  });
  wheel.position.set(-0.75, PT + 0.75, 0.25);
  group.add(wheel);
  [0.25, 0.55].forEach((y) => group.add(block(0.75, 0.09, 0.04, CLAY.white, 0.95, PT + y, 0.14, 0.02)));
  const puffs = new Group();
  const shapes: [number, number, number, number][] = [[-1.0, 2.75, -0.3, 0.6], [-0.15, 3.1, -0.5, 0.82], [0.8, 2.82, -0.35, 0.62], [0.1, 2.66, 0.15, 0.6], [-0.45, 2.7, -0.9, 0.55]];
  shapes.forEach(([x, y, z, r]) => {
    const puff = mesh(new SphereGeometry(r, 32, 24), CLAY.white, 0.75);
    puff.position.set(x, y, z);
    puff.scale.y = 0.82;
    puffs.add(puff);
  });
  group.add(puffs);
  const key = new Group();
  const bow = mesh(new TorusGeometry(0.17, 0.055, 12, 28), CLAY.peach, 0.35);
  glow(bow, '#FF9C66', 0.4);
  key.add(bow, block(0.5, 0.09, 0.09, CLAY.peach, 0.42, -0.045, 0, 0.03), block(0.08, 0.18, 0.09, CLAY.peach, 0.6, -0.2, 0, 0.02));
  key.position.set(0.95, PT + 1.55, -0.1);
  group.add(key);
  steps.push((t) => {
    puffs.position.y = Math.sin(t * 0.8) * 0.1;
    wheel.rotation.z = Math.sin(t * 0.5) * 1.6;
    key.position.y = PT + 1.45 + Math.sin(t * 1.5) * 0.1;
    key.rotation.y = t * 0.9;
  });
  return { group, steps, top: 4.1 };
}

// ---- the scene

export interface AreaState { ids: string[]; done: Set<string> }

export interface ClusterSceneOptions {
  renderer: WebGLRenderer;
  dark: boolean;
  still: boolean;
  modules: Record<AreaId, string[]>;
}

export class ClusterScene {
  readonly areas = Object.keys(PLACES) as AreaId[];
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
  private steps: Step[] = [];
  private parts = new Map<AreaId, { holder: Group; top: number; plinth: Mesh; base: string }>();
  private slots = new Map<string, { slot: Group; solid: Mesh; outline: LineSegments; area: AreaId; landed: number }>();
  private arcs: { from: AreaId; to: AreaId; dashes: InstancedMesh; curve: QuadraticBezierCurve3; packet: Mesh }[] = [];
  private dark: boolean;
  private still: boolean;
  private width = 1;
  private height = 1;
  private look = new Vector3(0, 1, 0);
  private lookGoal = new Vector3(0, 1, 0);
  private half = 9;
  private halfGoal = 9;
  private lift = 0;
  private shift = 0;
  private sway = { x: 0, y: 0, gx: 0, gy: 0 };
  private focusArea: AreaId | null = null;
  private current = '';
  private ready = false;
  private last = 0;

  constructor({ renderer, dark, still, modules }: ClusterSceneOptions) {
    this.renderer = renderer;
    this.dark = dark;
    this.still = still;
    this.ground();
    const builders: Record<AreaId, () => Part> = {
      code: buildYard, registry: buildRegistry, front: buildFront, nodes: buildNodes,
      control: buildControl, guard: () => buildGuard(dark), cloud: buildCloud,
    };
    const base: Record<AreaId, string> = {
      code: CLAY.peach, registry: CLAY.sky, front: CLAY.butter, nodes: CLAY.mint, control: CLAY.peach, guard: CLAY.blush, cloud: CLAY.sky,
    };
    for (const id of this.areas) {
      const { at, inside } = PLACES[id];
      const holder = new Group();
      holder.position.set(at[0], inside ? SLAB : 0, at[1]);
      holder.userData.area = id;
      const plinth = block(PLINTH, PT, PLINTH, tone(base[id], dark), 0, 0, 0, 0.14);
      holder.add(plinth);
      const part = builders[id]();
      holder.add(part.group);
      this.steps.push(...part.steps);
      this.addSlots(holder, id, modules[id]);
      this.scene.add(holder);
      this.parts.set(id, { holder, top: part.top + (inside ? SLAB : 0), plinth, base: base[id] });
    }
    PATHS.forEach(([from, to]) => this.addArc(from, to));
  }

  private ground() {
    const floor = new Mesh(new PlaneGeometry(90, 90), new ShadowMaterial({ opacity: this.dark ? 0.36 : 0.13 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const slab = block(11.4, SLAB, 11.4, this.dark ? '#4A3E35' : '#F2E9DC', 0, 0, 0, 0.16);
    this.scene.add(slab);
    const road = this.dark ? '#6A594B' : '#E2D3BF';
    this.scene.add(block(10.9, 0.03, 0.62, road, 0, SLAB, 0, 0.01), block(0.62, 0.03, 10.9, road, 0, SLAB, 0, 0.01));
    const spots: [number, number, number][] = [[-8.1, 7.0, 1.15], [-7.1, 7.9, 0.85], [8.2, -6.0, 1.1], [7.2, 4.2, 0.95], [6.9, 5.4, 0.75], [-6.6, -5.2, 0.9], [-5.2, -7.2, 1.15], [3.0, -8.4, 0.9]];
    spots.forEach(([x, z, s]) => this.scene.add(tree(x, z, s)));
  }

  private addSlots(holder: Group, area: AreaId, ids: string[]) {
    const size = 0.38;
    const gap = Math.min(0.56, 3.8 / ids.length);
    ids.forEach((id, i) => {
      const slot = new Group();
      slot.position.set((i - (ids.length - 1) / 2) * gap, PT, 1.72);
      const solid = block(size, size, size, CLAY.mint, 0, 0, 0, 0.08);
      glow(solid, '#4FD39E', 0.28);
      solid.visible = false;
      const outline = new LineSegments(
        new EdgesGeometry(new BoxGeometry(size, size, size)),
        new LineBasicMaterial({ color: this.dark ? '#E9DCCB' : '#8A745C', transparent: true, opacity: this.dark ? 0.6 : 0.7 }),
      );
      outline.position.y = size / 2;
      slot.add(solid, outline);
      holder.add(slot);
      this.slots.set(id, { slot, solid, outline, area, landed: -1 });
    });
  }

  private anchor(id: AreaId, lift = 0) {
    const part = this.parts.get(id)!;
    return new Vector3(part.holder.position.x, part.top + lift, part.holder.position.z);
  }

  private addArc(from: AreaId, to: AreaId) {
    const a = this.anchor(from, -0.5);
    const b = this.anchor(to, -0.5);
    const middle = a.clone().add(b).multiplyScalar(0.5);
    middle.y = Math.max(a.y, b.y) + 1.2 + a.distanceTo(b) * 0.2;
    const curve = new QuadraticBezierCurve3(a, middle, b);
    const count = Math.round(curve.getLength() / 0.52);
    const material = clay('#F4A77C', 0.5);
    material.emissive.set('#FF8A5C');
    material.emissiveIntensity = this.dark ? 0.55 : 0.2;
    const dashes = new InstancedMesh(new CylinderGeometry(0.065, 0.065, 0.28, 10), material, count);
    const place = new Object3D();
    const up = new Vector3(0, 1, 0);
    for (let i = 0; i < count; i++) {
      const p = (i + 0.5) / count;
      place.position.copy(curve.getPointAt(p));
      place.quaternion.setFromUnitVectors(up, curve.getTangentAt(p).normalize());
      place.updateMatrix();
      dashes.setMatrixAt(i, place.matrix);
    }
    const packet = block(0.34, 0.34, 0.34, CLAY.butter, 0, 0, 0, 0.08);
    glow(packet, '#FFC45C', 0.8);
    this.scene.add(dashes, packet);
    this.arcs.push({ from, to, dashes, curve, packet });
  }

  async prepare() {
    const environment = await studioEnvironment(this.renderer);
    lightScene(this.scene, environment, this.dark, 19);
    await compileInParallel(this.renderer, this.scene, this.camera);
    this.ready = true;
  }

  /** `lift` and `shift` move the model up and to the left by a share of the view, to leave room for text. */
  resize(width: number, height: number, lift = 0, shift = 0) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.lift = lift;
    this.shift = shift;
    this.renderer.setSize(this.width, this.height, false);
    this.aim(this.half === this.halfGoal);
  }

  focus(area: AreaId | null, instant = false) {
    this.focusArea = area;
    this.aim(instant || this.still);
  }

  private aim(instant: boolean) {
    const aspect = this.width / this.height;
    if (this.focusArea) {
      const part = this.parts.get(this.focusArea)!;
      this.lookGoal.copy(part.holder.position).setY(part.holder.position.y + 1.55);
      this.halfGoal = Math.max(3.5 / Math.min(1, aspect), 3.5) * (1 + this.lift * 1.1);
    } else {
      this.lookGoal.set(-0.6, 1.25, 0.6);
      this.halfGoal = Math.max(16.6 / aspect, 7.3) * (1 + this.lift * 0.6);
    }
    if (instant) {
      this.look.copy(this.lookGoal);
      this.half = this.halfGoal;
    }
  }

  point(x: number, y: number) {
    this.sway.gx = x;
    this.sway.gy = y;
  }

  setState(done: Set<string>, current: string, now: number) {
    this.current = current;
    for (const [id, entry] of this.slots) {
      const finished = done.has(id);
      if (finished && entry.landed < 0) entry.landed = this.ready && !this.still ? now : 0;
      if (!finished) entry.landed = -1;
      entry.solid.visible = finished;
      entry.outline.visible = !finished;
    }
    for (const arc of this.arcs) {
      // A path closes once everything at its start has been dealt with.
      const here = [...this.slots.entries()].filter(([, e]) => e.area === arc.from);
      const closed = here.every(([id]) => done.has(id));
      const material = arc.dashes.material as MeshPhysicalMaterial;
      material.color.set(closed ? CLAY.mint : '#F4A77C');
      material.emissive.set(closed ? '#4FD39E' : '#FF8A5C');
      arc.packet.visible = !closed;
    }
  }

  areaAt(x: number, y: number): AreaId | null {
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera);
    for (const hit of ray.intersectObjects([...this.parts.values()].map((p) => p.holder), true)) {
      for (let o: Object3D | null = hit.object; o; o = o.parent) if (o.userData.area) return o.userData.area as AreaId;
    }
    return null;
  }

  /** Where each area's label belongs, in canvas pixels. */
  labels(): Record<AreaId, ScreenPoint> {
    const out = {} as Record<AreaId, ScreenPoint>;
    for (const id of this.areas) {
      const p = this.anchor(id, 0.55).project(this.camera);
      out[id] = { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
    }
    return out;
  }

  render(seconds: number) {
    if (!this.ready) return;
    const dt = Math.min(0.1, Math.max(0, seconds - this.last));
    this.last = seconds;
    const t = this.still ? 1.2 : seconds;
    const ease = this.still ? 1 : 1 - Math.exp(-dt * 3.6);
    this.look.lerp(this.lookGoal, ease);
    this.half += (this.halfGoal - this.half) * ease;
    this.sway.x += (this.sway.gx - this.sway.x) * ease;
    this.sway.y += (this.sway.gy - this.sway.y) * ease;

    this.steps.forEach((step) => step(t));
    this.arcs.forEach((arc, i) => {
      const p = (t * 0.17 + i * 0.23) % 1;
      arc.packet.position.copy(arc.curve.getPointAt(p));
      arc.packet.rotation.set(t, t * 1.3, 0);
      arc.packet.scale.setScalar(Math.min(1, p * 9, (1 - p) * 9));
    });
    for (const [id, entry] of this.slots) {
      if (entry.landed > 0) {
        const p = Math.min(1, (seconds - entry.landed) / 0.7);
        const fall = 1 - Math.pow(1 - p, 3);
        entry.solid.position.y = 0.19 + (1 - fall) * 3.2 + (p >= 1 ? 0 : Math.sin(p * Math.PI) * 0.1);
      } else entry.solid.position.y = 0.19;
      const active = id === this.current && !entry.solid.visible;
      const line = entry.outline.material as LineBasicMaterial;
      line.color.set(active ? '#FF9C66' : this.dark ? '#E9DCCB' : '#8A745C');
      line.opacity = active ? 1 : this.dark ? 0.6 : 0.7;
      entry.outline.scale.setScalar(active ? 1.12 + Math.sin(t * 4) * 0.1 : 1);
    }

    const aspect = this.width / this.height;
    const halfW = this.half * aspect;
    const down = this.lift * this.half;
    const side = this.shift * halfW;
    this.camera.left = -halfW + side;
    this.camera.right = halfW + side;
    this.camera.top = this.half - down;
    this.camera.bottom = -this.half - down;
    const a = Math.PI / 4 + this.sway.x * 0.07;
    const reach = 40;
    const tilt = 0.594 + this.sway.y * 0.03;
    this.camera.position.set(
      this.look.x + Math.sin(a) * reach, this.look.y + tilt * reach, this.look.z + Math.cos(a) * reach,
    );
    this.camera.lookAt(this.look);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.ready = false;
    for (const arc of this.arcs) arc.dashes.dispose();
    this.scene.traverse((o) => {
      if (o instanceof LineSegments) {
        o.geometry.dispose();
        (o.material as LineBasicMaterial).dispose();
      }
    });
    disposeTree(this.scene);
  }
}
