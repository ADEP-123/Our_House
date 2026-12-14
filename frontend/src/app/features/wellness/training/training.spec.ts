import { ExerciseEntry, equivalents, fitsPlace } from './exercise-index.service';
import { isoWeekday, repsText, restText, weekdayNames } from './training-format';

const entry = (id: string, over: Partial<ExerciseEntry> = {}): ExerciseEntry => ({
  key: `drawn:${id}`,
  source: 'drawn',
  id,
  name: { es: id, en: id },
  primary: ['chest'],
  secondary: [],
  equipment: [],
  drawing: null,
  photo: null,
  photoEnd: null,
  instructions: null,
  cardio: false,
  link: [],
  ...over,
});

describe('plan de entrenamiento', () => {
  it('equivalentes: mismos principales primero, con el equipo del lugar y del mismo tipo', () => {
    const target = entry('bench', {
      primary: ['chest'],
      secondary: ['triceps'],
      equipment: ['barbell', 'bench'],
    });
    const all = [
      target,
      entry('fly', { primary: ['chest'], equipment: ['cable'] }),
      entry('pushup', { primary: ['chest'], secondary: ['triceps'], equipment: ['bodyweight'] }),
      entry('dips', { primary: ['triceps', 'chest'], equipment: ['bodyweight'] }),
      entry('squat', { primary: ['quads'] }),
      entry('row', { primary: ['chest'], cardio: true }),
      entry('lib', {
        key: 'library:lib',
        source: 'library',
        primary: ['chest'],
        equipment: ['dumbbell'],
      }),
    ];
    const gym = equivalents(target, all, 'gym').map((e) => e.id);
    expect(gym[0]).toBe('pushup');
    expect(gym).not.toContain('bench');
    expect(gym).not.toContain('squat');
    expect(gym).not.toContain('row');
    expect(gym.indexOf('dips')).toBeGreaterThan(gym.indexOf('fly'));
    // En casa no hay poleas
    expect(equivalents(target, all, 'home').map((e) => e.id)).not.toContain('fly');
    expect(fitsPlace(entry('x', { equipment: ['dumbbell', 'bench'] }), 'home')).toBe(true);
    expect(fitsPlace(entry('x', { equipment: ['machine'] }), 'home')).toBe(false);
  });

  it('formatos: días, repeticiones y descanso', () => {
    expect(weekdayNames('es', 'long')[0]).toBe('Lunes');
    expect(weekdayNames('en', 'short')[6]).toBe('Sun');
    expect(isoWeekday('2026-11-30')).toBe(1);
    expect(isoWeekday('2026-12-06')).toBe(7);
    expect(repsText({ repsMin: 8, repsMax: 12 })).toBe('8-12');
    expect(repsText({ repsMin: 10, repsMax: null })).toBe('10');
    expect(repsText({ repsMin: null, repsMax: null, seconds: 45 })).toBe('45 s');
    expect([restText(45), restText(90), restText(120), restText(100)]).toEqual([
      '45 s',
      '1:30 min',
      '2 min',
      '100 s',
    ]);
  });
});
