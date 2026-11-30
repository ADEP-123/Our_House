import type { Drawing, FrontPose, Limb, Pt, SidePose } from './figure-engine';

/**
 * Poses de cada ejercicio dibujado (ver figure-engine.ts para los ángulos y el lienzo).
 * De pie, la cadera está en y = 85 y el tobillo en y = 178.
 */

const ANKLE = 178;
const down: Limb = { a: 180, b: 180 };
const plantedAt = (x: number): Limb => ({ to: [x, ANKLE], bend: 'fwd' });

/** De lado y de pie, con los pies apoyados en x */
const stand = (x: number, more: Partial<SidePose> = {}): SidePose => ({
  hip: [x, 85],
  torso: 0,
  arm: down,
  leg: plantedAt(x + 3),
  ...more,
});

/** Acostado boca arriba sobre el banco plano (cabeza a la izquierda), pies en el piso */
const BENCH_FLAT = { type: 'bench' as const, x: 40, y: 132, w: 130 };
const onBench = (arm: Limb, more: Partial<SidePose> = {}): SidePose => ({
  hip: [140, 120],
  torso: -90,
  neck: -90,
  arm,
  leg: { to: [196, ANKLE], bend: 'up' },
  foot: 20,
  ...more,
});

/** De frente y de pie */
const front = (more: Partial<FrontPose> = {}): FrontPose => ({
  hip: [130, 85],
  torso: 0,
  armL: { a: 188, b: 182 },
  armR: { a: 172, b: 178 },
  legL: { a: 184, b: 180 },
  legR: { a: 176, b: 180 },
  ...more,
});

const at = (x: number, y: number): Pt => [x, y];

export const DRAWINGS: Record<string, Drawing> = {
  // ---------- Peso corporal ----------
  squat: {
    view: 'side',
    work: ['thigh'],
    poses: [
      stand(120, { arm: { a: 90, b: 90 }, leg: plantedAt(124) }),
      { hip: [98, 128], torso: 40, neck: 30, arm: { a: 92, b: 92 }, leg: plantedAt(124) },
    ],
  },
  lunge: {
    view: 'side',
    work: ['thigh'],
    poses: [
      {
        hip: [108, 92],
        torso: 0,
        arm: down,
        leg: { to: [145, ANKLE], bend: 'fwd' },
        farLeg: { to: [70, 170], bend: 'down' },
        farFoot: 135,
      },
      {
        hip: [108, 128],
        torso: 2,
        arm: down,
        leg: { to: [145, ANKLE], bend: 'fwd' },
        farLeg: { to: [70, 170], bend: 'down' },
        farFoot: 135,
      },
    ],
  },
  bulgarian_split_squat: {
    view: 'side',
    work: ['thigh'],
    equipment: [{ type: 'bench', x: 20, y: 140, w: 62 }],
    poses: [
      {
        hip: [114, 95],
        torso: 8,
        arm: down,
        leg: { to: [142, ANKLE], bend: 'fwd' },
        farLeg: { to: [58, 131], bend: 'down' },
        farFoot: -110,
      },
      {
        hip: [108, 128],
        torso: 14,
        arm: down,
        leg: { to: [142, ANKLE], bend: 'fwd' },
        farLeg: { to: [58, 131], bend: 'down' },
        farFoot: -110,
      },
    ],
  },
  glute_bridge: {
    view: 'side',
    work: ['thigh'],
    poses: [
      {
        hip: [120, 168],
        torso: -95,
        neck: -85,
        arm: { a: 95, b: 90 },
        leg: { to: [170, ANKLE], bend: 'up' },
      },
      {
        hip: [118, 140],
        torso: -120,
        neck: -100,
        arm: { a: 100, b: 92 },
        leg: { to: [170, ANKLE], bend: 'up' },
      },
    ],
  },
  push_up: {
    view: 'side',
    work: ['torso', 'ua'],
    poses: [
      {
        hip: [126, 142],
        torso: 68,
        neck: 76,
        arm: { to: [180, 180], bend: 'up' },
        leg: { to: [40, 174], bend: 'up' },
        foot: 150,
      },
      {
        hip: [132, 159],
        torso: 80,
        neck: 86,
        arm: { to: [180, 180], bend: 'up' },
        leg: { to: [40, 174], bend: 'up' },
        foot: 160,
      },
    ],
  },
  bench_dip: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'bench', x: 10, y: 132, w: 70 }],
    poses: [
      {
        hip: [84, 124],
        torso: -6,
        neck: 4,
        arm: { to: [72, 130], bend: 'back' },
        leg: { to: [205, ANKLE], bend: 'up' },
        foot: 20,
      },
      {
        hip: [86, 158],
        torso: -6,
        neck: 4,
        arm: { to: [72, 130], bend: 'back' },
        leg: { to: [205, ANKLE], bend: 'up' },
        foot: 20,
      },
    ],
  },
  plank: {
    view: 'side',
    work: ['torso'],
    poses: [
      {
        hip: [132, 156],
        torso: 78,
        neck: 84,
        arm: { a: 180, b: 92 },
        leg: { to: [40, 174], bend: 'up' },
        foot: 160,
      },
      {
        hip: [132, 152],
        torso: 76,
        neck: 84,
        arm: { a: 180, b: 92 },
        leg: { to: [40, 174], bend: 'up' },
        foot: 160,
      },
    ],
  },
  crunch: {
    view: 'side',
    work: ['torso'],
    poses: [
      {
        hip: [112, 170],
        torso: -94,
        neck: -86,
        arm: { a: 100, b: 98 },
        leg: { to: [165, ANKLE], bend: 'up' },
      },
      {
        hip: [112, 170],
        torso: -62,
        neck: -45,
        arm: { a: 110, b: 100 },
        leg: { to: [165, ANKLE], bend: 'up' },
      },
    ],
  },
  leg_raise: {
    view: 'side',
    work: ['torso'],
    poses: [
      {
        hip: [118, 170],
        torso: -92,
        neck: -86,
        arm: { a: 95, b: 92 },
        leg: { a: 88, b: 88 },
        foot: 0,
      },
      {
        hip: [118, 170],
        torso: -92,
        neck: -86,
        arm: { a: 95, b: 92 },
        leg: { a: 8, b: 8 },
        foot: 90,
      },
    ],
  },
  superman: {
    view: 'side',
    work: ['torso'],
    poses: [
      {
        hip: [112, 170],
        torso: 90,
        neck: 90,
        arm: { a: 90, b: 90 },
        leg: { a: -90, b: -90 },
        foot: -95,
      },
      {
        hip: [112, 170],
        torso: 78,
        neck: 74,
        arm: { a: 70, b: 72 },
        leg: { a: -76, b: -78 },
        foot: -85,
      },
    ],
  },
  calf_raise: {
    view: 'side',
    work: ['shin'],
    poses: [stand(120, { leg: down }), stand(120, { hip: [120, 75], leg: down, foot: 125 })],
  },
  mountain_climber: {
    view: 'side',
    work: ['torso'],
    poses: [
      {
        hip: [126, 142],
        torso: 68,
        neck: 76,
        arm: { to: [180, 180], bend: 'up' },
        leg: { to: [40, 174], bend: 'fwd' },
        foot: 150,
      },
      {
        hip: [124, 140],
        torso: 70,
        neck: 76,
        arm: { to: [180, 180], bend: 'up' },
        leg: { to: [128, 166], bend: 'fwd' },
        farLeg: { to: [40, 174], bend: 'fwd' },
        foot: 150,
      },
    ],
  },
  pull_up: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [{ type: 'bar', at: at(132, -32) }],
    poses: [
      {
        hip: [126, 82],
        torso: 2,
        arm: { to: [132, -32], bend: 'down' },
        leg: { a: 172, b: 196 },
        foot: 160,
      },
      {
        hip: [123, 44],
        torso: 4,
        neck: 0,
        arm: { to: [132, -32], bend: 'down' },
        leg: { a: 168, b: 196 },
        foot: 160,
      },
    ],
  },
  jumping_jack: {
    view: 'front',
    work: ['shin', 'shoulders', 'ua'],
    poses: [
      front(),
      front({
        hip: [130, 89],
        armL: { a: -30, b: -14 },
        armR: { a: 30, b: 14 },
        legL: { a: 200, b: 198 },
        legR: { a: 160, b: 162 },
      }),
    ],
  },
  lateral_lunge: {
    view: 'front',
    work: ['thigh'],
    poses: [
      front({
        hip: [130, 92],
        legL: { to: [92, ANKLE], bend: 'back' },
        legR: { to: [168, ANKLE], bend: 'fwd' },
      }),
      front({
        hip: [150, 124],
        torso: 8,
        legL: { to: [92, ANKLE], bend: 'back' },
        legR: { to: [168, ANKLE], bend: 'fwd' },
        armL: { a: 196, b: 190 },
        armR: { a: 180, b: 186 },
      }),
    ],
  },
  sumo_squat: {
    view: 'front',
    work: ['thigh'],
    equipment: [{ type: 'dumbbell', at: 'hand' }],
    poses: [
      front({
        hip: [130, 90],
        legL: { to: [88, ANKLE], bend: 'back' },
        legR: { to: [172, ANKLE], bend: 'fwd' },
        armL: { to: [127, 92], bend: 'back' },
        armR: { to: [133, 92], bend: 'fwd' },
      }),
      front({
        hip: [130, 128],
        legL: { to: [88, ANKLE], bend: 'back' },
        legR: { to: [172, ANKLE], bend: 'fwd' },
        armL: { to: [127, 130], bend: 'back' },
        armR: { to: [133, 130], bend: 'fwd' },
      }),
    ],
  },

  // ---------- Mancuernas ----------
  dumbbell_curl: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'dumbbell' }],
    poses: [stand(120, { arm: { a: 178, b: 178 } }), stand(120, { arm: { a: 172, b: 25 } })],
  },
  dumbbell_shoulder_press: {
    view: 'front',
    work: ['shoulders', 'ua'],
    equipment: [{ type: 'dumbbell' }],
    poses: [
      front({ armL: { a: -98, b: -4 }, armR: { a: 98, b: 4 } }),
      front({ armL: { a: -18, b: -8 }, armR: { a: 18, b: 8 } }),
    ],
  },
  lateral_raise: {
    view: 'front',
    work: ['shoulders', 'ua'],
    equipment: [{ type: 'dumbbell' }],
    poses: [front(), front({ armL: { a: -96, b: -92 }, armR: { a: 96, b: 92 } })],
  },
  dumbbell_row: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [{ type: 'dumbbell' }],
    poses: [
      { hip: [100, 98], torso: 70, neck: 74, arm: down, leg: plantedAt(110) },
      { hip: [100, 98], torso: 70, neck: 74, arm: { a: 235, b: 172 }, leg: plantedAt(110) },
    ],
  },
  dumbbell_bench_press: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [BENCH_FLAT, { type: 'dumbbell' }],
    poses: [onBench({ to: [88, 102], bend: 'down' }), onBench({ to: [85, 62], bend: 'down' })],
  },
  overhead_triceps_extension: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'dumbbell' }],
    poses: [stand(120, { arm: { a: -6, b: -162 } }), stand(120, { arm: { a: -4, b: -2 } })],
  },
  triceps_kickback: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'dumbbell' }],
    poses: [
      { hip: [100, 100], torso: 60, neck: 70, arm: { a: 240, b: 180 }, leg: plantedAt(106) },
      { hip: [100, 100], torso: 60, neck: 70, arm: { a: 240, b: 240 }, leg: plantedAt(106) },
    ],
  },
  goblet_squat: {
    view: 'side',
    work: ['thigh'],
    equipment: [{ type: 'dumbbell' }],
    poses: [
      stand(120, { arm: { a: 160, b: 10 }, leg: plantedAt(124) }),
      { hip: [98, 128], torso: 32, neck: 22, arm: { a: 170, b: 30 }, leg: plantedAt(124) },
    ],
  },
  romanian_deadlift: {
    view: 'side',
    work: ['thigh'],
    equipment: [{ type: 'dumbbell' }],
    poses: [
      stand(115, { leg: plantedAt(120) }),
      { hip: [98, 90], torso: 74, neck: 66, arm: down, leg: plantedAt(120) },
    ],
  },
  shrug: {
    view: 'front',
    work: ['shoulders', 'neck'],
    equipment: [{ type: 'dumbbell' }],
    poses: [front(), front({ shrug: 7 })],
  },
  wrist_curl: {
    view: 'side',
    work: ['fa'],
    equipment: [{ type: 'bench', x: 50, y: 140, w: 90 }, { type: 'dumbbell' }],
    poses: [
      {
        hip: [105, 130],
        torso: 28,
        neck: 20,
        arm: { to: [168, 126], bend: 'down' },
        leg: { a: 92, b: 180 },
      },
      {
        hip: [105, 130],
        torso: 28,
        neck: 20,
        arm: { to: [166, 112], bend: 'down' },
        leg: { a: 92, b: 180 },
      },
    ],
  },
  pullover: {
    view: 'side',
    work: ['torso'],
    equipment: [BENCH_FLAT, { type: 'dumbbell' }],
    poses: [onBench({ a: -80, b: -84 }), onBench({ a: -2, b: 4 })],
  },
  side_bend: {
    view: 'front',
    work: ['torso'],
    equipment: [{ type: 'dumbbell', at: 'hand' }],
    poses: [
      front({ armR: { a: 160, b: 235 } }),
      front({ torso: -14, armL: { a: 194, b: 188 }, armR: { a: 145, b: 222 } }),
    ],
  },

  // ---------- Barra ----------
  back_squat: {
    view: 'side',
    work: ['thigh'],
    equipment: [{ type: 'barbell', at: 'shoulder' }],
    poses: [
      stand(120, { arm: { a: -160, b: -20 }, leg: plantedAt(124) }),
      { hip: [98, 128], torso: 40, neck: 30, arm: { a: -120, b: 20 }, leg: plantedAt(124) },
    ],
  },
  deadlift: {
    view: 'side',
    work: ['thigh', 'torso'],
    equipment: [{ type: 'barbell', at: 'hand' }],
    poses: [
      { hip: [96, 140], torso: 50, neck: 60, arm: down, leg: plantedAt(124) },
      stand(120, { leg: plantedAt(124) }),
    ],
  },
  bench_press: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [BENCH_FLAT, { type: 'barbell', at: 'hand' }],
    poses: [onBench({ to: [88, 104], bend: 'down' }), onBench({ to: [85, 62], bend: 'down' })],
  },
  overhead_press: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'barbell', at: 'hand' }],
    poses: [stand(120, { arm: { a: 150, b: -6 } }), stand(120, { arm: { a: 6, b: 0 } })],
  },
  barbell_row: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [{ type: 'barbell', at: 'hand' }],
    poses: [
      { hip: [100, 98], torso: 70, neck: 74, arm: down, leg: plantedAt(110) },
      { hip: [100, 98], torso: 70, neck: 74, arm: { a: 235, b: 172 }, leg: plantedAt(110) },
    ],
  },
  barbell_curl: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'barbell', at: 'hand' }],
    poses: [stand(120, { arm: { a: 176, b: 176 } }), stand(120, { arm: { a: 170, b: 24 } })],
  },
  good_morning: {
    view: 'side',
    work: ['thigh', 'torso'],
    equipment: [{ type: 'barbell', at: 'shoulder' }],
    poses: [
      stand(120, { arm: { a: -160, b: -20 }, leg: plantedAt(124) }),
      { hip: [102, 90], torso: 78, neck: 70, arm: { a: -82, b: 58 }, leg: plantedAt(124) },
    ],
  },
  skull_crusher: {
    view: 'side',
    work: ['ua'],
    equipment: [BENCH_FLAT, { type: 'barbell', at: 'hand' }],
    poses: [onBench({ a: -12, b: -110 }), onBench({ a: -10, b: -8 })],
  },
  hip_thrust: {
    view: 'side',
    work: ['thigh'],
    equipment: [
      { type: 'bench', x: 4, y: 128, w: 64 },
      { type: 'barbell', at: 'hip' },
    ],
    poses: [
      {
        hip: [112, 160],
        torso: -52,
        neck: -40,
        arm: { to: [114, 146], bend: 'up' },
        leg: { to: [168, ANKLE], bend: 'up' },
      },
      {
        hip: [118, 124],
        torso: -90,
        neck: -75,
        arm: { to: [120, 112], bend: 'up' },
        leg: { to: [168, ANKLE], bend: 'up' },
      },
    ],
  },
  upright_row: {
    view: 'front',
    work: ['shoulders', 'ua'],
    equipment: [{ type: 'barbell', at: 'hand' }],
    poses: [
      front({ armL: { a: 176, b: 176 }, armR: { a: 184, b: 184 } }),
      front({ armL: { a: -118, b: 100 }, armR: { a: 118, b: -100 } }),
    ],
  },
  incline_bench_press: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [
      { type: 'bench', x: 100, y: 142, w: 50 },
      { type: 'bench', x: 110, y: 142, w: 88, incline: 150 },
      { type: 'barbell', at: 'hand' },
    ],
    poses: [
      {
        hip: [122, 130],
        torso: -60,
        neck: -55,
        arm: { to: [84, 86], bend: 'down' },
        leg: { to: [178, ANKLE], bend: 'up' },
        foot: 80,
      },
      {
        hip: [122, 130],
        torso: -60,
        neck: -55,
        arm: { to: [100, 48], bend: 'down' },
        leg: { to: [178, ANKLE], bend: 'up' },
        foot: 80,
      },
    ],
  },
  // ---------- Poleas ----------
  lat_pulldown: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [
      { type: 'bench', x: 82, y: 142, w: 56 },
      { type: 'cable', pulley: [124, -44], to: 'hand', column: 52 },
      { type: 'roller', at: 'knee', dx: -6, dy: -12 },
    ],
    poses: [
      { hip: [110, 132], torso: 0, arm: { a: 8, b: 4 }, leg: { a: 90, b: 180 } },
      { hip: [110, 132], torso: -10, neck: -4, arm: { a: 168, b: 22 }, leg: { a: 90, b: 180 } },
    ],
  },
  seated_cable_row: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [
      { type: 'bench', x: 56, y: 160, w: 66 },
      { type: 'cable', pulley: [222, 128], to: 'hand' },
      { type: 'platform', incline: -80, w: 30 },
    ],
    poses: [
      {
        hip: [92, 150],
        torso: 16,
        arm: { to: [172, 130], bend: 'back' },
        leg: { to: [176, 160], bend: 'up' },
        foot: 10,
      },
      {
        hip: [92, 150],
        torso: -8,
        neck: 0,
        arm: { to: [118, 126], bend: 'back' },
        leg: { to: [176, 160], bend: 'up' },
        foot: 10,
      },
    ],
  },
  cable_crossover: {
    view: 'front',
    work: ['torso'],
    equipment: [
      { type: 'cable', pulley: [14, -30], to: 'hand' },
      { type: 'cable', pulley: [246, -30], to: 'hand2' },
    ],
    poses: [
      front({ armL: { to: [62, 2], bend: 'up' }, armR: { to: [198, 2], bend: 'up' } }),
      front({ armL: { to: [123, 84], bend: 'up' }, armR: { to: [137, 84], bend: 'up' } }),
    ],
  },
  triceps_pushdown: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'cable', pulley: [176, -40], to: 'hand' }],
    poses: [
      stand(118, { torso: 8, arm: { a: 175, b: 22 } }),
      stand(118, { torso: 8, arm: { a: 175, b: 176 } }),
    ],
  },
  face_pull: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'cable', pulley: [232, 22], to: 'hand' }],
    poses: [
      stand(108, { torso: -5, arm: { a: 86, b: 88 } }),
      stand(108, { torso: -5, arm: { a: -75, b: 60 } }),
    ],
  },
  cable_curl: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'cable', pulley: [182, 176], to: 'hand' }],
    poses: [stand(118, { arm: { a: 176, b: 172 } }), stand(118, { arm: { a: 170, b: 24 } })],
  },
  cable_glute_kickback: {
    view: 'side',
    work: ['thigh'],
    equipment: [{ type: 'cable', pulley: [204, 176], to: 'foot' }],
    poses: [
      {
        hip: [112, 88],
        torso: 35,
        neck: 50,
        arm: { to: [203, 52], bend: 'down' },
        leg: { a: 182, b: 182 },
        farLeg: plantedAt(116),
        foot: 110,
      },
      {
        hip: [112, 88],
        torso: 38,
        neck: 50,
        arm: { to: [203, 52], bend: 'down' },
        leg: { a: -128, b: -122 },
        farLeg: plantedAt(116),
        foot: -40,
      },
    ],
  },
  cable_woodchop: {
    view: 'front',
    work: ['torso'],
    equipment: [{ type: 'cable', pulley: [238, -35], to: 'hands' }],
    poses: [
      front({
        torso: 14,
        armL: { to: [190, -14], bend: 'up' },
        armR: { to: [198, -10], bend: 'up' },
      }),
      front({
        torso: -14,
        armL: { to: [78, 118], bend: 'up' },
        armR: { to: [86, 122], bend: 'up' },
      }),
    ],
  },
  cable_lateral_raise: {
    view: 'front',
    work: ['shoulders', 'ua'],
    equipment: [{ type: 'cable', pulley: [34, 176], to: 'hand2' }],
    poses: [
      front({ armL: { a: 200, b: 205 }, armR: { a: 178, b: 182 } }),
      front({ armL: { a: 200, b: 205 }, armR: { a: 96, b: 92 } }),
    ],
  },
  straight_arm_pulldown: {
    view: 'side',
    work: ['torso'],
    equipment: [{ type: 'cable', pulley: [206, -40], to: 'hand' }],
    poses: [
      { hip: [104, 88], torso: 22, neck: 30, arm: { a: 42, b: 42 }, leg: plantedAt(112) },
      { hip: [104, 88], torso: 22, neck: 30, arm: { a: 168, b: 168 }, leg: plantedAt(112) },
    ],
  },
  cable_hip_adduction: {
    view: 'front',
    work: ['thigh'],
    equipment: [{ type: 'cable', pulley: [30, 174], to: 'foot' }],
    poses: [
      front({
        armL: { to: [42, 62], bend: 'down' },
        legL: { a: 204, b: 204 },
        legR: { a: 178, b: 180 },
      }),
      front({
        armL: { to: [42, 62], bend: 'down' },
        legL: { a: 172, b: 172 },
        legR: { a: 178, b: 180 },
      }),
    ],
  },

  // ---------- Máquinas ----------
  leg_press: {
    view: 'side',
    work: ['thigh'],
    equipment: [
      { type: 'bench', x: 70, y: 152, w: 56 },
      { type: 'bench', x: 80, y: 152, w: 78, incline: 150 },
      { type: 'platform', incline: -52, w: 40 },
    ],
    poses: [
      {
        hip: [100, 140],
        torso: -60,
        neck: -50,
        arm: { a: 150, b: 120 },
        leg: { to: [154, 100], bend: 'up' },
        foot: 40,
      },
      {
        hip: [100, 140],
        torso: -60,
        neck: -50,
        arm: { a: 150, b: 120 },
        leg: { to: [172, 78], bend: 'up' },
        foot: 40,
      },
    ],
  },
  leg_extension: {
    view: 'side',
    work: ['thigh'],
    equipment: [
      { type: 'bench', x: 70, y: 142, w: 62 },
      { type: 'bench', x: 74, y: 142, w: 72, incline: 100 },
      { type: 'roller', at: 'ankle', side: -1 },
    ],
    poses: [
      { hip: [100, 132], torso: -8, arm: { a: 176, b: 160 }, leg: { a: 90, b: 180 }, foot: 90 },
      { hip: [100, 132], torso: -8, arm: { a: 176, b: 160 }, leg: { a: 90, b: 94 }, foot: 10 },
    ],
  },
  lying_leg_curl: {
    view: 'side',
    work: ['thigh'],
    equipment: [
      { type: 'bench', x: 40, y: 152, w: 158 },
      { type: 'roller', at: 'ankle', side: 1 },
    ],
    poses: [
      {
        hip: [110, 141],
        torso: 90,
        neck: 84,
        arm: { a: 125, b: 150 },
        leg: { a: -90, b: -90 },
        foot: -95,
      },
      {
        hip: [110, 141],
        torso: 90,
        neck: 84,
        arm: { a: 125, b: 150 },
        leg: { a: -90, b: -2 },
        foot: -85,
      },
    ],
  },
  chest_press_machine: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [
      { type: 'bench', x: 66, y: 142, w: 62 },
      { type: 'bench', x: 70, y: 142, w: 86, incline: 95 },
      { type: 'stack', x: 196, y: 40, w: 26, h: 144 },
    ],
    poses: [
      {
        hip: [92, 132],
        torso: -3,
        neck: 0,
        arm: { to: [130, 68], bend: 'down' },
        leg: { to: [150, ANKLE], bend: 'up' },
      },
      {
        hip: [92, 132],
        torso: -3,
        neck: 0,
        arm: { to: [150, 68], bend: 'down' },
        leg: { to: [150, ANKLE], bend: 'up' },
      },
    ],
  },
  shoulder_press_machine: {
    view: 'side',
    work: ['ua'],
    equipment: [
      { type: 'bench', x: 66, y: 142, w: 62 },
      { type: 'bench', x: 70, y: 142, w: 86, incline: 95 },
    ],
    poses: [
      {
        hip: [92, 132],
        torso: -3,
        neck: 0,
        arm: { a: 158, b: -4 },
        leg: { to: [150, ANKLE], bend: 'up' },
      },
      {
        hip: [92, 132],
        torso: -3,
        neck: 0,
        arm: { a: 8, b: 2 },
        leg: { to: [150, ANKLE], bend: 'up' },
      },
    ],
  },
  calf_raise_machine: {
    view: 'side',
    work: ['shin'],
    equipment: [
      { type: 'stack', x: 112, y: 172, w: 34, h: 12 },
      { type: 'roller', at: 'shoulder', dx: -2, dy: -9 },
    ],
    poses: [
      stand(120, { hip: [120, 78], arm: { a: 150, b: 20 }, leg: down, foot: 100 }),
      stand(120, { hip: [120, 68], arm: { a: 150, b: 20 }, leg: down, foot: 128 }),
    ],
  },
  back_extension: {
    view: 'side',
    work: ['torso', 'thigh'],
    equipment: [
      { type: 'bench', x: 106, y: 106, w: 38, incline: 35 },
      { type: 'stack', x: 22, y: 155, w: 40, h: 8 },
      { type: 'roller', at: 'ankle', side: 1 },
    ],
    poses: [
      {
        hip: [120, 88],
        torso: 160,
        neck: 170,
        arm: { a: 200, b: 60 },
        leg: { to: [44, 148], bend: 'down' },
        foot: -100,
      },
      {
        hip: [120, 88],
        torso: 62,
        neck: 70,
        arm: { a: 130, b: -20 },
        leg: { to: [44, 148], bend: 'down' },
        foot: -100,
      },
    ],
  },
  knee_raise: {
    view: 'side',
    work: ['torso'],
    equipment: [
      { type: 'bench', x: 96, y: 18, w: 96, incline: -90 },
      { type: 'bench', x: 106, y: 51, w: 40 },
    ],
    poses: [
      { hip: [110, 72], torso: 0, arm: { a: 180, b: 90 }, leg: { a: 180, b: 180 }, foot: 140 },
      { hip: [110, 72], torso: 0, arm: { a: 180, b: 90 }, leg: { a: 88, b: 178 }, foot: 140 },
    ],
  },
  assisted_pull_up: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [
      { type: 'bar', at: [132, -32] },
      { type: 'roller', at: 'knee', dx: -14, dy: 9 },
    ],
    poses: [
      {
        hip: [126, 82],
        torso: 2,
        arm: { to: [132, -32], bend: 'down' },
        leg: { a: 180, b: -90 },
        foot: -90,
      },
      {
        hip: [123, 44],
        torso: 4,
        neck: 0,
        arm: { to: [132, -32], bend: 'down' },
        leg: { a: 180, b: -90 },
        foot: -90,
      },
    ],
  },

  // ---------- Bandas ----------
  band_pull_apart: {
    view: 'front',
    work: ['shoulders', 'ua'],
    equipment: [{ type: 'band', between: 'hands' }],
    poses: [
      front({ armL: { to: [121, 46], bend: 'down' }, armR: { to: [139, 46], bend: 'down' } }),
      front({ armL: { to: [56, 30], bend: 'down' }, armR: { to: [204, 30], bend: 'down' } }),
    ],
  },
  band_row: {
    view: 'side',
    work: ['torso', 'ua'],
    equipment: [{ type: 'band', from: 'foot', to: 'hand' }],
    poses: [
      {
        hip: [70, 170],
        torso: 12,
        arm: { to: [150, 142], bend: 'back' },
        leg: { a: 92, b: 92 },
        foot: 10,
      },
      {
        hip: [70, 170],
        torso: -10,
        neck: -4,
        arm: { to: [92, 140], bend: 'back' },
        leg: { a: 92, b: 92 },
        foot: 10,
      },
    ],
  },
  band_lateral_walk: {
    view: 'front',
    work: ['thigh'],
    equipment: [{ type: 'band', between: 'feet' }],
    poses: [
      front({
        hip: [128, 94],
        legL: { to: [114, ANKLE], bend: 'back' },
        legR: { to: [142, ANKLE], bend: 'fwd' },
      }),
      front({
        hip: [140, 94],
        legL: { to: [114, ANKLE], bend: 'back' },
        legR: { to: [170, ANKLE], bend: 'fwd' },
      }),
    ],
  },
  band_curl: {
    view: 'side',
    work: ['ua'],
    equipment: [{ type: 'band', from: 'foot', to: 'hand' }],
    poses: [stand(120, { arm: { a: 178, b: 178 } }), stand(120, { arm: { a: 172, b: 25 } })],
  },
  band_squat: {
    view: 'side',
    work: ['thigh'],
    equipment: [{ type: 'band', from: 'foot', to: 'hand' }],
    poses: [
      stand(120, { arm: { a: 160, b: 10 }, leg: plantedAt(124) }),
      { hip: [98, 128], torso: 32, neck: 22, arm: { a: 170, b: 30 }, leg: plantedAt(124) },
    ],
  },
};
