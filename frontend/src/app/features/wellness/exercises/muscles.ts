/** Los 15 grupos musculares de Bienestar (los mismos para el mapa, el catálogo y, después, el plan semanal) */
export const MUSCLES = [
  'chest',
  'lats',
  'traps',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'lower_back',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const EQUIPMENT = [
  'bodyweight',
  'dumbbell',
  'barbell',
  'bench',
  'pullup_bar',
  'cable',
  'machine',
  'band',
  'kettlebell',
] as const;
export type EquipmentId = (typeof EQUIPMENT)[number];

/** Una zona del mapa: elipse o polígono, en el lienzo de la silueta (140 × 300, centro x = 70) */
export type Region = { e: [number, number, number, number] } | { p: string };

/** Zonas de cada grupo, de frente y de espalda (las pares se reflejan sobre x = 70) */
export const MAP_FRONT: Partial<Record<Muscle, Region[]>> = {
  traps: [{ p: '62,50 70,48 78,50 88,57 52,57' }],
  shoulders: [{ e: [44, 66, 7, 8] }],
  chest: [{ e: [60, 77, 10, 9] }],
  biceps: [{ e: [38, 95, 4.5, 12] }],
  forearms: [{ e: [32, 136, 4, 15] }],
  abs: [{ p: '63,90 77,90 77,132 63,132' }],
  obliques: [{ e: [55, 113, 4, 14] }],
  quads: [{ e: [56, 205, 7, 27] }],
  adductors: [{ e: [65, 196, 2.8, 14] }],
};

export const MAP_BACK: Partial<Record<Muscle, Region[]>> = {
  traps: [{ p: '60,50 70,47 80,50 90,58 70,94 50,58' }],
  shoulders: [{ e: [44, 66, 7, 8] }],
  lats: [{ p: '50,70 63,80 64,108 54,116 49,96' }],
  triceps: [{ e: [38, 95, 4.5, 12] }],
  forearms: [{ e: [32, 136, 4, 15] }],
  lower_back: [{ p: '63,108 77,108 77,134 63,134' }],
  glutes: [{ e: [60, 160, 10, 11] }],
  hamstrings: [{ e: [57, 206, 7.5, 24] }],
  calves: [{ e: [58, 252, 6, 16] }],
};

/** Refleja una zona sobre el centro (para el lado derecho) */
export function mirror(r: Region): Region | null {
  if ('e' in r) {
    if (r.e[0] === 70) return null;
    return { e: [140 - r.e[0], r.e[1], r.e[2], r.e[3]] };
  }
  const pts = r.p.split(' ').map((xy) => xy.split(',').map(Number) as [number, number]);
  const symmetric = pts.every(([x, y]) =>
    pts.some(([x2, y2]) => Math.abs(140 - x - x2) < 0.01 && y2 === y),
  );
  if (symmetric) return null;
  return { p: pts.map(([x, y]) => `${140 - x},${y}`).join(' ') };
}

/** Silueta de frente para el mapa (la misma figura de la pantalla de medidas) */
export const MAP_BODY = [
  'M63 42 L63 53 C52 55 42 57 37 66',
  'L30 118 L26 168 Q27 177 33 173 L39 122 L45 86',
  'L49 122 C46 138 44 150 45 166',
  'L49 286 Q49 291 55 291 L64 291 Q67 290 66 284 L68 182 Q70 178 72 182',
  'L74 284 Q73 290 76 291 L85 291 Q91 291 91 286 L95 166',
  'C96 150 94 138 91 122 L95 86',
  'L101 122 L107 173 Q113 177 114 168 L110 118 L103 66',
  'C98 57 88 55 77 53 L77 42 Z',
].join(' ');

/** Sin tildes ni mayúsculas, para buscar */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
