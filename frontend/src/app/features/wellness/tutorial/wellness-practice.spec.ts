import { HttpParams, HttpRequest } from '@angular/common/http';
import { shiftIso } from '../wellness-logic';
import type { SessionsView, TrainingSession, WeekView } from '../training/sessions.service';
import type { TrainingPlan } from '../training/training.service';
import type { MenuWeek } from '../nutrition/menu.service';
import type { DayView } from '../nutrition/nutrition-log.service';
import { WellnessPractice } from './wellness-practice';

const today = '2026-12-09'; // miércoles
const practice = (habits: 'supervised' | null = null) =>
  new WellnessPractice({ id: 'me', nickname: 'Ana', locale: 'es', habits, today, hour: 10 });
const get = (url: string, params: Record<string, string> = {}) =>
  new HttpRequest('GET', url, { params: new HttpParams({ fromObject: params }) });
const send = (method: 'PUT' | 'POST', url: string, body: unknown) =>
  new HttpRequest(method, url, body);

describe('práctica de Bienestar', () => {
  it('perfil de ejemplo con pesajes semanales: hoy toca pesarse y hay meta de calorías', () => {
    const p = practice();
    const me = p.handle(get('/api/fitness/profile'))!.body as ReturnType<WellnessPractice['me']>;
    expect(me.profile?.goal).toBe('lose');
    expect(me.measurements).toHaveLength(5);
    expect(me.weigh).toEqual({ next: today, due: true });
    expect(me.plan?.energy?.target?.kcal).toBeGreaterThan(1200);
    expect(me.plan?.progress?.pct).toBeGreaterThan(0);
  });

  it('pesarse y guardar el perfil se cuentan para los pasos; un pesaje repetido da error', () => {
    const p = practice();
    expect(
      p.handle(send('POST', '/api/fitness/measurements', { date: today, weightKg: 68.5 }))!.status,
    ).toBe(201);
    expect(p.counts()['measurement.saved']).toBe(1);
    expect(
      p.handle(send('POST', '/api/fitness/measurements', { date: today, weightKg: 68 }))!.status,
    ).toBe(409);
    const me = p.handle(
      send('PUT', '/api/fitness/profile', {
        ...p.me().profile,
        goal: 'maintain',
        targetWeightKg: null,
      }),
    )!.body as ReturnType<WellnessPractice['me']>;
    expect(me.profile?.goal).toBe('maintain');
    expect(me.profile?.goalStartedOn).toBe(today);
    expect(p.counts()['profile.saved']).toBe(1);
  });

  it('modo hábitos: objetivo mantener y sin meta de calorías', () => {
    const me = practice('supervised').me();
    expect(me.profile?.goal).toBe('maintain');
    expect(me.plan?.energy?.target).toBeNull();
  });

  it('Progreso: entrenamientos de lunes, miércoles y viernes, récords, comidas y la tarjeta de logro', () => {
    const p = practice();
    const v = p.overview('4w');
    expect(v.from).toBe(shiftIso('2026-12-07', -21));
    expect(v.training.plannedDays).toBe(3);
    expect(v.training.trainedDays).toBeGreaterThanOrEqual(9);
    expect(v.training.compliance.pct).toBeGreaterThan(80);
    expect(v.training.records.count).toBeGreaterThan(0);
    expect(v.nutrition.daysLogged).toBeGreaterThan(5);
    expect(v.body.weightChange).toBeLessThan(0);
    expect(v.celebrate?.latest.kind).toBe('streak');
    expect(p.curve('drawn:goblet_squat', '4w').length).toBeGreaterThan(3);
    expect(p.owns('/api/fitness/progress/export')).toBe(true);
    expect(p.handle(get('/api/fitness/progress/export'))).toBeNull();
    expect(p.owns('/api/training/plans')).toBe(true);
  });

  it('Entrenamiento: plan "Primera vez", la última vez con su mejor marca y el récord de ejemplo al guardar', () => {
    const p = practice();
    const view = p.handle(get('/api/training/plans'))!.body as { plans: TrainingPlan[] };
    const plan = view.plans[0]!;
    expect(plan.program).toBe('first_time');
    expect(plan.days[1]).toBe(plan.days[5]);
    expect(plan.days[2]).toBeNull();
    const a = p.routineOn(1)!;
    const first = a.items[0]!;
    const key = `drawn:${first.exerciseId}`;
    const last = p.last([key, 'drawn:nada'], null);
    expect(Object.keys(last)).toEqual([key]);
    // El plan ya subió el peso: más que la mejor marca
    expect(first.weightKg).toBeGreaterThan(last[key]!.best!.weightKg!);

    const set = {
      id: 's1',
      done: true,
      weightKg: first.weightKg,
      reps: 10,
      effort: null,
      minutes: null,
      distanceKm: null,
    };
    const res = p.handle(
      send('PUT', '/api/training/sessions/nueva', {
        planId: plan.id,
        routineId: a.id,
        routineName: a.name,
        date: today,
        startedAt: null,
        endedAt: null,
        status: 'partial',
        loggedLater: false,
        factor: 1,
        exercises: [
          {
            id: 'e1',
            kind: 'strength',
            source: 'drawn',
            exerciseId: first.exerciseId,
            planItemId: first.id,
            targetSets: 3,
            targetRepsMin: 10,
            targetRepsMax: 12,
            restS: 90,
            sets: [set],
          },
        ],
      }),
    )!;
    expect(res.status).toBe(200);
    expect((res.body as { session: TrainingSession }).session.records).toEqual([
      { exerciseId: 'e1', setId: 's1', kind: 'weight', value: first.weightKg },
    ]);
    expect(p.counts()['session.saved']).toBe(1);
    expect(p.lastSaved).toBe('nueva');
    const week = p.handle(get('/api/training/week'))!.body as WeekView;
    expect(week.sessions.map((s) => s.id)).toContain('nueva');
    const list = p.handle(get('/api/training/sessions'))!.body as SessionsView;
    expect(list.sessions[0]!.id).toBe('nueva');
    expect(p.handle(get('/api/training/sessions/otra'))!.status).toBe(404);
  });

  it('Nutrición: anotar, agua y "Terminé por hoy" llegan a Progreso; el menú se copia al registro', () => {
    const p = practice();
    const day = () => p.handle(get(`/api/nutrition/days/${today}`))!.body as DayView;
    expect(day().entries.map((e) => e.meal)).toEqual(['breakfast']);
    expect(day().target).not.toBeNull();

    const banana = {
      date: today,
      meal: 'lunch',
      kind: 'quick',
      ref: null,
      name: 'Banano',
      amount: null,
      unit: null,
      label: null,
      kcal: 105,
      protein: 1.3,
      carbs: 27,
      fat: 0.4,
      fiber: null,
      sugar: null,
      sodium: null,
    };
    expect(p.handle(send('PUT', '/api/nutrition/entries/e1', banana))!.status).toBe(200);
    p.handle(send('PUT', `/api/nutrition/days/${today}`, { waterMl: 750 }));
    p.handle(send('PUT', `/api/nutrition/days/${today}`, { closed: true }));
    expect(day()).toMatchObject({ closed: true, water: { ml: 750 } });
    expect(day().entries).toHaveLength(2);
    expect(p.counts()).toMatchObject({ 'entry.saved': 1, 'water.saved': 1, 'day.closed': 1 });
    const week = p.handle(get('/api/nutrition/summary', { range: 'week' }))!.body as {
      days: number;
    };
    expect(week.days).toBe(6); // hace 5 días no se anotó
    expect(
      p.handle(send('PUT', '/api/nutrition/entries/e2', { ...banana, date: '2030-01-01' }))!.status,
    ).toBe(400);

    // El menú: dejo de comer el almuerzo de hoy y copio el día (solo la cena)
    const menu = p.handle(get('/api/families/f1/menu'))!.body as MenuWeek;
    const lunch = menu.items.find((x) => x.date === today && x.meal === 'lunch')!;
    p.handle(send('PUT', `/api/families/f1/menu/items/${lunch.id}/eats`, { eats: false }));
    expect(p.handle(send('POST', '/api/families/f1/menu/copy', { date: today }))!.body).toEqual({
      added: 1,
      skipped: 0,
    });
    p.handle(send('POST', '/api/families/f1/menu/copy', { date: today }));
    expect(day().entries.filter((e) => e.id.startsWith('menu-'))).toHaveLength(1);
    // Buscar en USDA o crear un alimento: modo práctica
    expect(p.owns('/api/foods/usda')).toBe(true);
    expect(p.handle(get('/api/foods/usda', { q: 'apple' }))).toBeNull();
  });
});
