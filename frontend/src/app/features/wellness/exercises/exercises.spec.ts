import { EXERCISES } from './exercise-catalog';
import { DRAWINGS } from './exercise-drawings';
import {
  animatedPose,
  normalize,
  poseShapes,
  shapeKey,
  solveJoint,
  type Pt,
} from './figure-engine';
import { EQUIPMENT, MAP_BACK, MAP_FRONT, MUSCLES, fold, mirror } from './muscles';

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('figura de los ejercicios', () => {
  it('la cinemática inversa llega al punto con los dos huesos y elige el lado pedido', () => {
    const root: Pt = [0, 0];
    const target: Pt = [40, 20];
    const up = solveJoint(root, target, 31, 29, 'up');
    const down = solveJoint(root, target, 31, 29, 'down');
    expect(dist(root, up)).toBeCloseTo(31, 5);
    expect(dist(up, target)).toBeCloseTo(29, 5);
    expect(up[1]).toBeLessThan(down[1]);
    // Fuera de alcance: estira hacia el punto
    const far = solveJoint(root, [200, 0], 31, 29, 'up');
    expect(dist(root, far)).toBeCloseTo(31, 5);
  });

  it('la animación empieza y se detiene en cada pose', () => {
    const poses = DRAWINGS['squat']!.poses;
    expect(animatedPose(poses, 0)).toEqual(normalize(poses[0]!));
    expect(animatedPose(poses, 1100)).toEqual(normalize(poses[1]!));
    expect(animatedPose(poses, 2200)).toEqual(normalize(poses[0]!));
    // Un instante negativo (reloj del navegador) no rompe la animación
    expect(animatedPose(poses, -5)).toBeTruthy();
  });

  it('las manos que van a un punto llegan a él (la mano queda apoyada)', () => {
    const d = DRAWINGS['push_up']!;
    for (const p of d.poses) {
      const { joints } = poseShapes(d, p);
      expect(dist(joints.hands[0]!, [180, 180])).toBeLessThan(0.5);
    }
  });
});

describe('equipo de poleas, máquinas y bandas', () => {
  const lines = (id: string, tone: string) =>
    poseShapes(DRAWINGS[id]!, DRAWINGS[id]!.poses[0]!).shapes.filter(
      (s): s is Extract<typeof s, { kind: 'line' }> => s.kind === 'line' && s.tone === tone,
    );

  it('el cable va de la roldana a la mano (o a cada mano) y la columna llega al piso', () => {
    const d = DRAWINGS['cable_crossover']!;
    const { joints } = poseShapes(d, d.poses[0]!);
    const cables = lines('cable_crossover', 'cable');
    expect(cables.map((c) => c.a)).toEqual([
      [14, -30],
      [246, -30],
    ]);
    expect(dist(cables[0]!.b, joints.hands[0]!)).toBeLessThan(0.2);
    expect(dist(cables[1]!.b, joints.hands[1]!)).toBeLessThan(0.2);
    expect(lines('cable_crossover', 'frame').every((f) => f.b[1] === 184)).toBe(true);
  });

  it('la banda une los tobillos y el rodillo queda pegado a la canilla', () => {
    const d = DRAWINGS['band_lateral_walk']!;
    const { joints } = poseShapes(d, d.poses[1]!);
    const [band] = poseShapes(d, d.poses[1]!).shapes.filter(
      (s) => s.kind === 'line' && s.tone === 'band',
    ) as {
      a: Pt;
      b: Pt;
    }[];
    expect(dist(band!.a, joints.ankles[0]!)).toBeLessThan(0.2);
    expect(dist(band!.b, joints.ankles[1]!)).toBeLessThan(0.2);
    const ext = DRAWINGS['leg_extension']!;
    for (const p of ext.poses) {
      const out = poseShapes(ext, p);
      const pad = out.shapes.find((s) => s.kind === 'pad') as { c: Pt };
      expect(dist(pad.c, out.joints.ankles[0]!)).toBeLessThan(16);
    }
  });
});

describe('catálogo de ejercicios', () => {
  it('65 ejercicios, cada uno con su dibujo, sin ids repetidos', () => {
    expect(EXERCISES).toHaveLength(65);
    expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(65);
    expect(Object.keys(DRAWINGS).sort()).toEqual(EXERCISES.map((e) => e.id).sort());
  });

  it('datos válidos: músculos, equipo, 2 a 4 poses de la misma forma y textos en los dos idiomas', () => {
    for (const e of EXERCISES) {
      const ctx = e.id;
      expect(e.primary.length, ctx).toBeGreaterThan(0);
      for (const m of [...e.primary, ...e.secondary]) expect(MUSCLES, ctx).toContain(m);
      expect(
        e.primary.some((m) => e.secondary.includes(m)),
        ctx,
      ).toBe(false);
      for (const q of e.equipment) expect(EQUIPMENT, ctx).toContain(q);
      expect(e.drawing.poses.length, ctx).toBeGreaterThanOrEqual(2);
      expect(e.drawing.poses.length, ctx).toBeLessThanOrEqual(4);
      expect(new Set(e.drawing.poses.map((p) => shapeKey(normalize(p)))).size, ctx).toBe(1);
      expect(e.steps.es.length, ctx).toBe(e.steps.en.length);
      expect(e.steps.es.length, ctx).toBeGreaterThanOrEqual(3);
      expect(e.name.es && e.name.en && e.tip.es && e.tip.en, ctx).toBeTruthy();
      // La figura no se sale del lienzo (0..260 de ancho, −55..190 de alto)
      for (const p of e.drawing.poses) {
        for (const s of poseShapes(e.drawing, p).shapes) {
          if (s.kind !== 'seg' && s.kind !== 'head') continue;
          const pts = s.kind === 'seg' ? [s.a, s.b] : [s.c];
          for (const [x, y] of pts) {
            expect(x, ctx).toBeGreaterThanOrEqual(-2);
            expect(x, ctx).toBeLessThanOrEqual(262);
            expect(y, ctx).toBeGreaterThanOrEqual(-55);
            expect(y, ctx).toBeLessThanOrEqual(190);
          }
        }
      }
    }
  });

  it('los 15 grupos musculares tienen ejercicio y zona en el mapa', () => {
    for (const m of MUSCLES) {
      expect(
        EXERCISES.some((e) => e.primary.includes(m)),
        m,
      ).toBe(true);
      expect(!!MAP_FRONT[m] || !!MAP_BACK[m], m).toBe(true);
    }
  });

  it('las zonas pares se reflejan y las del centro no', () => {
    expect(mirror({ e: [44, 66, 7, 8] })).toEqual({ e: [96, 66, 7, 8] });
    expect(mirror({ p: '63,90 77,90 77,132 63,132' })).toBeNull();
    expect(fold('Glúteos')).toBe('gluteos');
  });
});
