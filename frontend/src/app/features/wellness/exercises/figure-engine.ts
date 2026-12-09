/**
 * Motor de la figura articulada de los ejercicios (estilo "silueta rellena").
 * Cada ejercicio es una lista de 2 a 4 poses; una pose da la cadera y los ángulos de cada segmento
 * (o el punto al que llega una mano o un pie, resuelto con cinemática inversa de dos huesos).
 * Todo es puro: devuelve formas (segmentos, círculos, rectángulos) que el componente dibuja en SVG.
 *
 * Ángulos en grados: 0 = hacia arriba, 90 = hacia adelante (derecha), 180 = hacia abajo, −90 = atrás.
 * Lienzo: 260 × 200, piso en y = 184. De lado la figura mira a la derecha.
 */

export type Pt = [number, number];
export type Bend = 'up' | 'down' | 'fwd' | 'back';

/** Un brazo o una pierna: por ángulos (a = hueso de arriba, b = de abajo) o hasta un punto (cinemática inversa) */
export type Limb = { a: number; b: number } | { to: Pt; bend: Bend };

export interface SidePose {
  hip: Pt;
  /** Cadera → hombros */
  torso: number;
  /** Hombros → cabeza (por defecto, como el torso) */
  neck?: number;
  arm: Limb;
  farArm?: Limb;
  leg: Limb;
  farLeg?: Limb;
  /** Tobillo → punta del pie (por defecto 90: apoyado) */
  foot?: number;
  farFoot?: number;
}

export interface FrontPose {
  /** Centro de la cadera */
  hip: Pt;
  /** Inclinación del tronco (0 = derecho) */
  torso: number;
  /** Brazo y pierna de la izquierda de la pantalla (L) y de la derecha (R) */
  armL: Limb;
  armR: Limb;
  legL: Limb;
  legR: Limb;
  /** Hombros arriba (encogimientos), en px */
  shrug?: number;
}

export type Segment =
  'torso' | 'neck' | 'ua' | 'fa' | 'thigh' | 'shin' | 'foot' | 'shoulders' | 'hips';

export type Equipment =
  | { type: 'dumbbell'; at?: 'hand' | 'both' }
  | { type: 'barbell'; at: 'hand' | 'shoulder' | 'hip' }
  | { type: 'bench'; x: number; y: number; w: number; incline?: number }
  | { type: 'bar'; at: Pt }
  /** Polea: columna, roldana en pulley y cable hasta la mano, las manos o el pie */
  | { type: 'cable'; pulley: Pt; to: 'hand' | 'hand2' | 'hands' | 'foot'; column?: number }
  /** Banda elástica: de un punto fijo (o el pie) a la mano o las manos, o entre las manos o los tobillos */
  | { type: 'band'; from: Pt | 'foot'; to: 'hand' | 'hands' }
  | { type: 'band'; between: 'hands' | 'feet' }
  /**
   * Rodillo acolchado de una máquina. En el tobillo va pegado a la pierna, adelante (side −1) o atrás (side 1)
   * de la canilla; en la rodilla o el hombro, corrido dx, dy.
   */
  | { type: 'roller'; at: 'ankle'; side: 1 | -1 }
  | { type: 'roller'; at: 'knee' | 'shoulder'; dx?: number; dy?: number }
  /** Plataforma de la prensa: centrada en el pie, con su inclinación (grados, 0 = horizontal) */
  | { type: 'platform'; incline: number; w: number }
  /** Pila de pesas de una máquina */
  | { type: 'stack'; x: number; y: number; w: number; h: number };

export interface Drawing {
  view: 'side' | 'front';
  poses: (SidePose | FrontPose)[];
  /** Segmentos que trabajan (se pintan con el color secundario) */
  work: Segment[];
  equipment?: Equipment[];
}

/** Formas que dibuja el componente */
export type Shape =
  | { kind: 'seg'; a: Pt; b: Pt; w: number; work: boolean; far: boolean }
  | { kind: 'head'; c: Pt; r: number; far: boolean }
  | { kind: 'plate'; c: Pt; r: number; ring?: boolean }
  | { kind: 'disc'; c: Pt; w: number; h: number }
  | { kind: 'line'; a: Pt; b: Pt; w: number; tone?: 'frame' | 'cable' | 'band' }
  | { kind: 'pad'; c: Pt; r: number }
  | { kind: 'block'; x: number; y: number; w: number; h: number }
  | { kind: 'bench'; x: number; y: number; w: number; incline: number }
  | { kind: 'floor'; y: number };

export const FLOOR = 184;
export const LEN = { torso: 58, neck: 9, head: 11, ua: 31, fa: 29, thigh: 48, shin: 46, foot: 15 };
/** Grosor de cada segmento (silueta) */
const WIDTH: Record<Segment, number> = {
  torso: 22,
  neck: 9,
  ua: 12,
  fa: 11,
  thigh: 16,
  shin: 13,
  foot: 8,
  shoulders: 13,
  hips: 16,
};
const SHOULDER_HALF = 17;
const HIP_HALF = 9;

const rad = (d: number) => (d * Math.PI) / 180;
export const dir = (angle: number, len: number): Pt => [
  Math.sin(rad(angle)) * len,
  -Math.cos(rad(angle)) * len,
];
const add = (p: Pt, v: Pt): Pt => [p[0] + v[0], p[1] + v[1]];
const r1 = (n: number) => Math.round(n * 10) / 10;
const round = (p: Pt): Pt => [r1(p[0]), r1(p[1])];

/**
 * Cinemática inversa de dos huesos: la articulación del medio (codo o rodilla) para llegar de root a target.
 * Si no alcanza, estira hacia el punto. bend elige cuál de las dos soluciones (la más alta, baja, adelante o atrás).
 */
export function solveJoint(root: Pt, target: Pt, l1: number, l2: number, bend: Bend): Pt {
  const dx = target[0] - root[0];
  const dy = target[1] - root[1];
  const d = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.01);
  const base = Math.atan2(dy, dx);
  const c = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
  const p1: Pt = [root[0] + l1 * Math.cos(base + c), root[1] + l1 * Math.sin(base + c)];
  const p2: Pt = [root[0] + l1 * Math.cos(base - c), root[1] + l1 * Math.sin(base - c)];
  const pick = { up: p1[1] < p2[1], down: p1[1] > p2[1], fwd: p1[0] > p2[0], back: p1[0] < p2[0] }[
    bend
  ];
  return pick ? p1 : p2;
}

/** Puntos de un brazo o pierna: [inicio, articulación, final] */
function limb(root: Pt, l: Limb, l1: number, l2: number): [Pt, Pt, Pt] {
  if ('to' in l) {
    const mid = solveJoint(root, l.to, l1, l2, l.bend);
    const ang = Math.atan2(l.to[1] - mid[1], l.to[0] - mid[0]);
    return [root, mid, [mid[0] + l2 * Math.cos(ang), mid[1] + l2 * Math.sin(ang)]];
  }
  const mid = add(root, dir(l.a, l1));
  return [root, mid, add(mid, dir(l.b, l2))];
}

const isFront = (p: SidePose | FrontPose): p is FrontPose => 'armL' in p;

/** Puntos de las manos (para colgar el equipo) */
export interface Joints {
  hands: Pt[];
  shoulders: Pt[];
  hip: Pt;
  /** Tobillos y rodillas (la de adelante primero; de frente, izquierda y derecha) */
  ankles: Pt[];
  knees: Pt[];
}

/** Formas de una pose */
export function poseShapes(
  drawing: Drawing,
  pose: SidePose | FrontPose,
): { shapes: Shape[]; joints: Joints } {
  const work = new Set(drawing.work);
  const seg = (a: Pt, b: Pt, s: Segment, far = false): Shape => ({
    kind: 'seg',
    a: round(a),
    b: round(b),
    w: WIDTH[s],
    work: work.has(s),
    far,
  });
  const shapes: Shape[] = [{ kind: 'floor', y: FLOOR }];
  let joints: Joints;

  if (isFront(pose)) {
    const shrug = pose.shrug ?? 0;
    const shoulderC = add(pose.hip, dir(pose.torso, LEN.torso + shrug));
    const across = (c: Pt, half: number): [Pt, Pt] => [
      add(c, dir(pose.torso - 90, half)),
      add(c, dir(pose.torso + 90, half)),
    ];
    const [sL, sR] = across(shoulderC, SHOULDER_HALF);
    const [hL, hR] = across(pose.hip, HIP_HALF);
    const legL = limb(hL, pose.legL, LEN.thigh, LEN.shin);
    const legR = limb(hR, pose.legR, LEN.thigh, LEN.shin);
    const armL = limb(sL, pose.armL, LEN.ua, LEN.fa);
    const armR = limb(sR, pose.armR, LEN.ua, LEN.fa);
    const neckEnd = add(shoulderC, dir(pose.torso, LEN.neck - shrug));
    const head = add(shoulderC, dir(pose.torso, LEN.neck + LEN.head - shrug));
    for (const l of [legL, legR]) {
      shapes.push(seg(l[0], l[1], 'thigh'), seg(l[1], l[2], 'shin'));
      // Pies hacia afuera, cortos (de frente se ven de punta)
      const out = l === legL ? -1 : 1;
      shapes.push(seg(l[2], [l[2][0] + out * 5, l[2][1] + 3], 'foot'));
    }
    shapes.push(
      seg(hL, hR, 'hips'),
      seg(pose.hip, shoulderC, 'torso'),
      seg(sL, sR, 'shoulders'),
      seg(shoulderC, neckEnd, 'neck'),
    );
    shapes.push({ kind: 'head', c: round(head), r: LEN.head, far: false });
    for (const a of [armL, armR]) shapes.push(seg(a[0], a[1], 'ua'), seg(a[1], a[2], 'fa'));
    joints = {
      hands: [armL[2], armR[2]],
      shoulders: [sL, sR],
      hip: pose.hip,
      ankles: [legL[2], legR[2]],
      knees: [legL[1], legR[1]],
    };
  } else {
    const shoulder = add(pose.hip, dir(pose.torso, LEN.torso));
    const neckAngle = pose.neck ?? pose.torso;
    const neckEnd = add(shoulder, dir(neckAngle, LEN.neck));
    const head = add(shoulder, dir(neckAngle, LEN.neck + LEN.head));
    // Lo de atrás va un poco corrido para que se distinga del lado de adelante
    const shift = (p: Pt): Pt => [p[0] - 3, p[1] - 1];
    const leg = limb(pose.hip, pose.leg, LEN.thigh, LEN.shin);
    const farLeg = limb(shift(pose.hip), pose.farLeg ?? pose.leg, LEN.thigh, LEN.shin);
    const arm = limb(shoulder, pose.arm, LEN.ua, LEN.fa);
    const farArm = limb(shift(shoulder), pose.farArm ?? pose.arm, LEN.ua, LEN.fa);
    const foot = add(leg[2], dir(pose.foot ?? 90, LEN.foot));
    const farFoot = add(farLeg[2], dir(pose.farFoot ?? pose.foot ?? 90, LEN.foot));
    shapes.push(
      seg(farArm[0], farArm[1], 'ua', true),
      seg(farArm[1], farArm[2], 'fa', true),
      seg(farLeg[0], farLeg[1], 'thigh', true),
      seg(farLeg[1], farLeg[2], 'shin', true),
      seg(farLeg[2], farFoot, 'foot', true),
      seg(leg[0], leg[1], 'thigh'),
      seg(leg[1], leg[2], 'shin'),
      seg(leg[2], foot, 'foot'),
      seg(pose.hip, shoulder, 'torso'),
      seg(shoulder, neckEnd, 'neck'),
      { kind: 'head', c: round(head), r: LEN.head, far: false },
      seg(arm[0], arm[1], 'ua'),
      seg(arm[1], arm[2], 'fa'),
    );
    joints = {
      hands: [arm[2], farArm[2]],
      shoulders: [shoulder],
      hip: pose.hip,
      ankles: [leg[2], farLeg[2]],
      knees: [leg[1], farLeg[1]],
    };
  }
  return {
    shapes: [...equipmentBehind(drawing), ...shapes, ...equipmentFront(drawing, joints)],
    joints,
  };
}

function equipmentBehind(d: Drawing): Shape[] {
  const out: Shape[] = [];
  for (const e of d.equipment ?? []) {
    if (e.type === 'bench')
      out.push({ kind: 'bench', x: e.x, y: e.y, w: e.w, incline: e.incline ?? 0 });
    if (e.type === 'bar')
      out.push({ kind: 'line', a: [e.at[0] - 40, e.at[1]], b: [e.at[0] + 40, e.at[1]], w: 4 });
    if (e.type === 'cable') {
      // Columna detrás de la roldana, del techo al piso
      // (column: la columna va en otro x y un brazo arriba llega a la roldana, como en el jalón)
      const x = e.column ?? e.pulley[0] + (e.pulley[0] >= 130 ? 7 : -7);
      out.push({ kind: 'line', a: [x, -50], b: [x, FLOOR], w: 8, tone: 'frame' });
      if (e.column !== undefined)
        out.push({
          kind: 'line',
          a: [x, e.pulley[1] - 6],
          b: [e.pulley[0], e.pulley[1] - 6],
          w: 6,
          tone: 'frame',
        });
    }
    if (e.type === 'stack') out.push({ kind: 'block', x: e.x, y: e.y, w: e.w, h: e.h });
  }
  return out;
}

function equipmentFront(d: Drawing, j: Joints): Shape[] {
  const out: Shape[] = [];
  for (const e of d.equipment ?? []) {
    if (e.type === 'dumbbell') {
      // De frente, una en cada mano salvo at: 'hand'; de lado se ve solo la de adelante
      const hands =
        (d.view === 'front' && e.at !== 'hand') || e.at === 'both' ? j.hands : [j.hands[0]!];
      for (const h of hands) {
        if (d.view === 'front') {
          out.push({ kind: 'line', a: [h[0] - 8, h[1]], b: [h[0] + 8, h[1]], w: 3 });
          out.push(
            { kind: 'plate', c: round([h[0] - 9, h[1]]), r: 5 },
            { kind: 'plate', c: round([h[0] + 9, h[1]]), r: 5 },
          );
        } else out.push({ kind: 'plate', c: round(h), r: 7 });
      }
    }
    if (e.type === 'barbell') {
      if (d.view === 'front') {
        const y =
          e.at === 'shoulder'
            ? j.shoulders[0]![1] - 2
            : e.at === 'hip'
              ? j.hip[1]
              : (j.hands[0]![1] + j.hands[1]![1]) / 2;
        const cx = (j.shoulders[0]![0] + j.shoulders[1]![0]) / 2;
        // De frente los discos se ven de canto
        out.push({ kind: 'line', a: [cx - 64, y], b: [cx + 64, y], w: 3 });
        out.push(
          { kind: 'disc', c: round([cx - 54, y]), w: 7, h: 30 },
          { kind: 'disc', c: round([cx + 54, y]), w: 7, h: 30 },
        );
      } else {
        const c =
          e.at === 'shoulder'
            ? add(j.shoulders[0]!, [-4, -3])
            : e.at === 'hip'
              ? add(j.hip, [0, -10])
              : j.hands[0]!;
        // De lado el disco se ve de frente: un aro, para que no tape la figura
        out.push({ kind: 'plate', c: round(c), r: 17, ring: true });
      }
    }
    if (e.type === 'bar') out.push({ kind: 'plate', c: e.at, r: 3 });
    if (e.type === 'cable') {
      const ends =
        e.to === 'hand'
          ? [j.hands[0]!]
          : e.to === 'hand2'
            ? [j.hands[1]!]
            : e.to === 'hands'
              ? j.hands
              : [j.ankles[0]!];
      for (const end of ends)
        out.push({ kind: 'line', a: e.pulley, b: round(end), w: 1.6, tone: 'cable' });
      out.push({ kind: 'plate', c: e.pulley, r: 5 });
    }
    if (e.type === 'band') {
      if ('between' in e) {
        const pair = e.between === 'hands' ? j.hands : j.ankles;
        out.push({ kind: 'line', a: round(pair[0]!), b: round(pair[1]!), w: 3.5, tone: 'band' });
      } else {
        const from = e.from === 'foot' ? j.ankles[0]! : e.from;
        const ends = e.to === 'hand' ? [j.hands[0]!] : j.hands;
        for (const end of ends)
          out.push({ kind: 'line', a: round(from), b: round(end), w: 3.5, tone: 'band' });
      }
    }
    if (e.type === 'roller') {
      if (e.at === 'ankle') {
        // Pegado a la canilla, un poco arriba del tobillo
        const ankle = j.ankles[0]!;
        const knee = j.knees[0]!;
        const len = Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1]) || 1;
        const u: Pt = [(ankle[0] - knee[0]) / len, (ankle[1] - knee[1]) / len];
        const n: Pt = [-u[1], u[0]];
        out.push({
          kind: 'pad',
          c: round([
            ankle[0] - u[0] * 7 + n[0] * e.side * 12,
            ankle[1] - u[1] * 7 + n[1] * e.side * 12,
          ]),
          r: 7,
        });
      } else {
        const base = e.at === 'knee' ? j.knees[0]! : j.shoulders[0]!;
        out.push({ kind: 'pad', c: round([base[0] + (e.dx ?? 0), base[1] + (e.dy ?? 0)]), r: 7 });
      }
    }
    if (e.type === 'platform') {
      const r = (e.incline * Math.PI) / 180;
      const c = j.ankles[0]!;
      const half: Pt = [(Math.cos(r) * e.w) / 2, (-Math.sin(r) * e.w) / 2];
      // Un poco más allá del tobillo, donde apoya la planta
      const off: Pt = [Math.sin(r) * 6, Math.cos(r) * 6];
      out.push({
        kind: 'line',
        a: round([c[0] - half[0] + off[0], c[1] - half[1] + off[1]]),
        b: round([c[0] + half[0] + off[0], c[1] + half[1] + off[1]]),
        w: 8,
        tone: 'frame',
      });
    }
  }
  return out;
}

/** Completa los campos opcionales (cuello, pies, lado de atrás) para que todas las poses tengan la misma forma */
export function normalize<T extends SidePose | FrontPose>(pose: T): T {
  if (isFront(pose)) return { shrug: 0, ...pose };
  const p = pose as SidePose;
  const foot = p.foot ?? 90;
  return {
    ...p,
    neck: p.neck ?? p.torso,
    farArm: p.farArm ?? p.arm,
    farLeg: p.farLeg ?? p.leg,
    foot,
    farFoot: p.farFoot ?? foot,
  } as T;
}

/** Interpola dos poses del mismo tipo (t de 0 a 1) */
export function lerpPose<T extends SidePose | FrontPose>(p: T, q: T, t: number): T {
  return lerpAny(p, q, t) as T;
}

function lerpAny(p: unknown, q: unknown, t: number): unknown {
  if (typeof p === 'number' && typeof q === 'number') return p + (q - p) * t;
  if (Array.isArray(p) && Array.isArray(q)) return p.map((v, i) => lerpAny(v, q[i], t));
  if (p && q && typeof p === 'object' && typeof q === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(p)) {
      const a = (p as Record<string, unknown>)[k];
      const b = (q as Record<string, unknown>)[k];
      out[k] = b === undefined ? a : lerpAny(a, b, t);
    }
    return out;
  }
  return t < 0.5 ? p : q;
}

/** Forma de las poses: mismos campos y la misma clase de extremidad (ángulos o punto) en cada una */
export function shapeKey(pose: SidePose | FrontPose): string {
  const walk = (v: unknown): string =>
    Array.isArray(v)
      ? `[${v.length}]`
      : v && typeof v === 'object'
        ? `{${Object.keys(v)
            .sort()
            .map((k) => `${k}:${walk((v as Record<string, unknown>)[k])}`)
            .join(',')}}`
        : typeof v === 'number'
          ? 'n'
          : String(v);
  return walk(pose);
}

/**
 * Posición de la animación: va de la primera pose a la última y vuelve, con una pausa en cada pose.
 * Devuelve la pose interpolada para un instante (ms).
 */
export function animatedPose(poses: (SidePose | FrontPose)[], ms: number, perStep = 1100) {
  const path = [...poses.keys(), ...[...poses.keys()].slice(1, -1).reverse()];
  const total = path.length * perStep;
  // El reloj de requestAnimationFrame puede empezar un poco antes que el nuestro: nunca negativo
  const x = ((((ms % total) + total) % total) / perStep) % path.length;
  const i = Math.floor(x);
  const local = x - i;
  const hold = 0.35;
  let t = local < hold ? 0 : (local - hold) / (1 - hold);
  t = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const from = normalize(poses[path[i]!]!);
  const to = normalize(poses[path[(i + 1) % path.length]!]!);
  return lerpPose(from, to, t);
}
