import { describe, expect, it } from 'vitest';
import { ageOn, basalKcal, fitnessPlan, navyBodyFat, weighReminder, weightTrend, type ProfileInput } from '../src/lib/fitness.js';

const base: ProfileInput = {
  sex: 'male',
  birthDate: '1990-06-15',
  heightCm: 180,
  activity: 'moderate',
  goal: 'maintain',
  targetWeightKg: null,
  targetDate: null,
  adjustPct: null,
  goalStartedOn: '2026-01-01',
};

describe('cálculos del perfil físico', () => {
  it('edad cumplida', () => {
    expect(ageOn('1990-06-15', '2026-06-14')).toBe(35);
    expect(ageOn('1990-06-15', '2026-06-15')).toBe(36);
  });

  it('metabolismo basal: Mifflin-St Jeor y, con % de grasa, Katch-McArdle', () => {
    expect(basalKcal('male', 80, 180, 36)).toEqual({ kcal: 1750, formula: 'mifflin' });
    expect(basalKcal('female', 60, 165, 30)).toEqual({ kcal: 1320, formula: 'mifflin' });
    // masa magra 80 × 0,8 = 64 → 370 + 21,6 × 64
    expect(basalKcal('male', 80, 180, 36, 20)).toEqual({ kcal: 1752, formula: 'katch' });
  });

  it('% de grasa con medidas de cinta (Marina de EE. UU.)', () => {
    expect(navyBodyFat('male', 180, 90, 40)).toBe(18.4);
    expect(navyBodyFat('female', 165, 75, 33, 100)).toBe(29.4);
    expect(navyBodyFat('female', 165, 75, 33)).toBeNull(); // falta la cadera
    expect(navyBodyFat('male', 180, 38, 40)).toBeNull(); // cintura menor que el cuello
  });

  it('tendencia: suaviza igual pesando a diario o cada semana', () => {
    expect(weightTrend([])).toEqual([]);
    const daily = weightTrend([
      { date: '2026-01-01', weightKg: 80 },
      { date: '2026-01-02', weightKg: 81 },
    ]);
    expect(daily).toEqual([80, 80.1]);
    const weekly = weightTrend([
      { date: '2026-01-01', weightKg: 80 },
      { date: '2026-01-08', weightKg: 78 },
    ]);
    // 1 − 0,9^7 ≈ 0,522
    expect(weekly[1]).toBeCloseTo(78.96, 1);
  });

  it('mantener: calorías de mantenimiento y macros', () => {
    const plan = fitnessPlan(base, [{ date: '2026-06-01', weightKg: 80 }], '2026-06-20');
    expect(plan.age).toBe(36);
    expect(plan.energy?.maintenance).toBe(2713); // 1750 × 1,55
    expect(plan.energy?.target).toMatchObject({ kcal: 2713, adjustPct: 0, weeklyKg: 0, proteinG: 128, fatG: 75 });
    expect(plan.progress).toBeNull();
  });

  it('perder grasa: −20 %, proteína del peso meta, barra de progreso y fecha estimada', () => {
    const plan = fitnessPlan(
      { ...base, goal: 'lose', targetWeightKg: 75, goalStartedOn: '2026-06-01' },
      [
        { date: '2026-06-01', weightKg: 80 },
        { date: '2026-06-08', weightKg: 79 },
        { date: '2026-06-15', weightKg: 78 },
      ],
      '2026-06-20',
    );
    const t = plan.energy!.target!;
    expect(t.source).toBe('pct');
    expect(t.adjustPct).toBe(-20);
    expect(t.kcal).toBeLessThan(plan.energy!.maintenance);
    expect(t.proteinG).toBe(150); // 75 kg × 2
    expect(t.weeklyKg).toBeLessThan(0);
    expect(t.etaDate! > '2026-06-20').toBe(true);
    expect(plan.progress).toMatchObject({ startKg: 80, targetKg: 75, reached: false });
    expect(plan.progress!.pct).toBeGreaterThan(20);
    expect(plan.progress!.pct).toBeLessThan(50);
  });

  it('con fecha meta manda la fecha, con el ritmo seguro como tope', () => {
    const lose = { ...base, goal: 'lose' as const, targetWeightKg: 70 };
    const ok = fitnessPlan({ ...lose, targetDate: '2027-06-01' }, [{ date: '2026-06-01', weightKg: 80 }], '2026-06-01');
    expect(ok.energy!.target).toMatchObject({ source: 'date', dateUnreachable: false });
    const tooSoon = fitnessPlan({ ...lose, targetDate: '2026-07-01' }, [{ date: '2026-06-01', weightKg: 80 }], '2026-06-01');
    expect(tooSoon.energy!.target).toMatchObject({ source: 'date', dateUnreachable: true, weeklyKg: -0.8 });
  });

  it('piso de calorías y aviso de ritmo rápido con el % elegido', () => {
    const small: ProfileInput = { ...base, sex: 'female', birthDate: '1960-01-01', heightCm: 150, activity: 'sedentary', goal: 'lose', adjustPct: -30, targetWeightKg: 45 };
    const plan = fitnessPlan(small, [{ date: '2026-06-01', weightKg: 50 }], '2026-06-01');
    expect(plan.energy!.target).toMatchObject({ kcal: 1200, floored: true });
    const fast = fitnessPlan({ ...base, goal: 'lose', adjustPct: -30, targetWeightKg: 60 }, [{ date: '2026-06-01', weightKg: 62 }], '2026-06-01');
    expect(fast.energy!.target!.fast).toBe(true);
  });

  it('modo hábitos: sin meta de calorías ni progreso', () => {
    const plan = fitnessPlan({ ...base, birthDate: '2012-01-01' }, [{ date: '2026-06-01', weightKg: 45 }], '2026-06-01', true);
    expect(plan.energy).toMatchObject({ target: null });
    expect(plan.progress).toBeNull();
  });

  it('sin pesajes no hay cálculos', () => {
    expect(fitnessPlan(base, [], '2026-06-01')).toMatchObject({ currentKg: null, energy: null, progress: null });
  });

  it('recordatorio de pesaje: cada N días o un día fijo de la semana', () => {
    // 2026-06-03 es miércoles (3)
    expect(weighReminder({ everyDays: 7, weekday: null, hour: 8 }, null, '2026-06-03', 7)).toEqual({ next: '2026-06-03', due: false });
    expect(weighReminder({ everyDays: 7, weekday: null, hour: 8 }, null, '2026-06-03', 9)).toEqual({ next: '2026-06-03', due: true });
    expect(weighReminder({ everyDays: 7, weekday: null, hour: 8 }, '2026-05-30', '2026-06-03', 9)).toEqual({ next: '2026-06-06', due: false });
    expect(weighReminder({ everyDays: 1, weekday: null, hour: 8 }, '2026-06-01', '2026-06-03', 0)).toEqual({ next: '2026-06-02', due: true });
    // Lunes (1): el último lunes fue el 1 de junio
    expect(weighReminder({ everyDays: 7, weekday: 1, hour: 8 }, '2026-05-25', '2026-06-03', 0)).toEqual({ next: '2026-06-01', due: true });
    expect(weighReminder({ everyDays: 7, weekday: 1, hour: 8 }, '2026-06-01', '2026-06-03', 0)).toEqual({ next: '2026-06-08', due: false });
  });
});
