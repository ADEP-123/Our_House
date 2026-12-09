import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { kcalAlert, sumNutrients, waterGoal } from '../src/lib/foods.js';
import { addDays, todayIn } from '../src/lib/recurrence.js';
import { db } from '../src/config/database.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const today = () => todayIn('UTC');
const profile = (u: User, over: Record<string, unknown> = {}) =>
  u.agent
    .put('/api/fitness/profile')
    .send({
      sex: 'male',
      birthDate: '1990-05-01',
      heightCm: 178,
      activity: 'moderate',
      units: 'metric',
      goal: 'maintain',
      viewers: [],
      weightKg: 80,
      ...over,
    })
    .expect(200);
const put = (u: User, id: string, body: Record<string, unknown>) => u.agent.put(`/api/nutrition/entries/${id}`).send(body);
const rice = (over: Record<string, unknown> = {}) => ({
  date: today(),
  meal: 'lunch',
  kind: 'food',
  ref: 'generic:20045',
  name: 'Arroz blanco cocido',
  amount: 200,
  unit: 'g',
  kcal: 260,
  protein: 5.4,
  carbs: 56.4,
  fat: 0.6,
  fiber: 0.8,
  ...over,
});

describe('registro nutricional', () => {
  beforeEach(resetDb);

  it('cálculos: suma del día, avisos al 80 % y 100 % y meta de agua', () => {
    expect(
      sumNutrients([
        { kcal: 260, protein: 5.4, carbs: 56.4, fat: 0.6, fiber: 0.8, sugar: null, sodium: 2 },
        { kcal: 120.4, protein: 0, carbs: 30, fat: 0, fiber: null, sugar: 30, sodium: null },
      ]),
    ).toEqual({ kcal: 380, protein: 5.4, carbs: 86.4, fat: 0.6, fiber: 0.8, sugar: 30, sodium: 2 });
    expect(kcalAlert(1600, 2000)).toBe('near');
    expect(kcalAlert(2000, 2000)).toBe('over');
    expect(kcalAlert(1500, 2000)).toBeNull();
    expect(kcalAlert(5000, null)).toBeNull();
    expect(waterGoal(80)).toBe(2800);
    expect(waterGoal(null)).toBe(2000);
  });

  it('el día: comidas por defecto, meta del perfil, lo anotado, agua y "Terminé por hoy"', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const [ana, beto] = [users.ana!, users.beto!];
    // Sin perfil: sin meta y 2 litros de agua
    const empty = (await ana.agent.get(`/api/nutrition/days/${today()}`).expect(200)).body;
    expect(empty.meals.map((m: { name: string }) => m.name)).toEqual(['Desayuno', 'Almuerzo', 'Cena', 'Merienda']);
    expect(empty).toMatchObject({ target: null, habits: false, water: { goal: 2000, ml: 0, glass: 250, bottle: 500 }, closed: false });

    await profile(ana);
    const id = randomUUID();
    await put(ana, id, rice()).expect(200);
    await put(ana, randomUUID(), { date: today(), meal: 'dinner', kind: 'quick', name: 'Restaurante', kcal: 700 }).expect(200);
    // Reenviar la misma entrada la reemplaza
    await put(ana, id, rice({ amount: 100, kcal: 130, protein: 2.7, carbs: 28.2, fat: 0.3, fiber: 0.4 })).expect(200);
    await ana.agent.put(`/api/nutrition/days/${today()}`).send({ waterMl: 750 }).expect(200);
    await ana.agent.put(`/api/nutrition/days/${today()}`).send({ closed: true }).expect(200);
    const day = (await ana.agent.get(`/api/nutrition/days/${today()}`).expect(200)).body;
    expect(day.entries).toHaveLength(2);
    expect(day.totals).toMatchObject({ kcal: 830, protein: 2.7, fiber: 0.4 });
    expect(day.target.kcal).toBeGreaterThan(2000);
    expect(day.target).toMatchObject({ trainingKcal: 0 });
    expect(day.water).toMatchObject({ goal: 2800, ml: 750 });
    expect(day.closed).toBe(true);
    expect((await ana.agent.get('/api/foods')).body.recent).toEqual(['generic:20045']);

    expect((await put(beto, id, rice()).expect(409)).body.error).toBe('NUTRITION_ID_TAKEN');
    expect((await put(ana, randomUUID(), rice({ date: addDays(today(), 3) })).expect(400)).body.fields).toEqual({
      date: 'NUTRITION_DATE_FUTURE',
    });
    expect((await put(ana, randomUUID(), rice({ ref: null })).expect(400)).body.fields).toEqual({ ref: 'NUTRITION_REF_INVALID' });
    await ana.agent.delete(`/api/nutrition/entries/${id}`).expect(204);
    expect((await ana.agent.get(`/api/nutrition/days/${today()}`)).body.entries).toHaveLength(1);
  });

  it('ajustes: metas propias en gramos, comidas renombradas, agua; y las kcal del entrenamiento suman a la meta', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    await profile(ana, { addTrainingKcal: true });
    const s = (await ana.agent.get('/api/nutrition/settings').expect(200)).body;
    expect(s).toMatchObject({ own: false, custom: false, waterSuggested: 2800 });
    expect(s.target).toEqual(s.recommended);

    const body = {
      meals: [
        { id: 'breakfast', name: 'Desayuno' },
        { id: 'lunch', name: 'Almuerzo' },
        { id: 'pre', name: 'Antes de entrenar' },
        { id: 'dinner', name: 'Cena' },
      ],
      proteinG: 160,
      carbsG: 250,
      fatG: 70,
      waterMl: 3000,
      glassMl: 300,
      bottleMl: 750,
    };
    expect(
      (
        await ana.agent
          .put('/api/nutrition/settings')
          .send({ ...body, fatG: null })
          .expect(400)
      ).body.fields,
    ).toEqual({
      proteinG: 'NUTRITION_MACROS_ALL',
    });
    expect(
      (
        await ana.agent
          .put('/api/nutrition/settings')
          .send({ ...body, meals: body.meals.slice(0, 2) })
          .expect(400)
      ).body.error,
    ).toBe('VALIDATION');
    const saved = (await ana.agent.put('/api/nutrition/settings').send(body).expect(200)).body;
    expect(saved).toMatchObject({ own: true, custom: true, waterMl: 3000, target: { kcal: 2270, protein: 160, carbs: 250, fat: 70 } });

    // Un entrenamiento de hoy con 300 kcal
    await ana.agent
      .put(`/api/training/sessions/${randomUUID()}`)
      .send({
        date: today(),
        startedAt: new Date(Date.now() - 3600_000).toISOString(),
        endedAt: new Date().toISOString(),
        status: 'done',
        exercises: [],
      })
      .expect(200);
    await db().query('UPDATE training_sessions SET kcal = 300');
    const day = (await ana.agent.get(`/api/nutrition/days/${today()}`)).body;
    expect(day.meals[2]).toEqual({ id: 'pre', name: 'Antes de entrenar' });
    expect(day.target).toMatchObject({ kcal: 2270, trainingKcal: 300 });
    expect(day.water).toMatchObject({ goal: 3000, glass: 300, bottle: 750 });

    // Volver a las recomendadas
    const back = (
      await ana.agent
        .put('/api/nutrition/settings')
        .send({ ...body, proteinG: null, carbsG: null, fatG: null })
        .expect(200)
    ).body;
    expect(back.own).toBe(false);
  });

  it('supervisados: sin metas de calorías; promedio de la semana; comidas guardadas', async () => {
    const { users } = await setupFamily(['ana', 'nico'], ['nico']);
    const [ana, nico] = [users.ana!, users.nico!];
    await profile(nico);
    expect((await nico.agent.get(`/api/nutrition/days/${today()}`)).body).toMatchObject({ habits: true, target: null });

    await profile(ana);
    await put(ana, randomUUID(), rice({ date: addDays(today(), -1), kcal: 2000 })).expect(200);
    await put(ana, randomUUID(), rice({ kcal: 1000 })).expect(200);
    const week = (await ana.agent.get('/api/nutrition/summary?range=week').expect(200)).body;
    expect(week).toMatchObject({ days: 2, average: { kcal: 1500 }, to: today(), from: addDays(today(), -6) });

    const mealId = randomUUID();
    const items = [
      { kind: 'food', ref: 'generic:08120', name: 'Avena', amount: 40, unit: 'g', kcal: 152, protein: 5.3, carbs: 27, fat: 2.6 },
    ];
    const list = (await ana.agent.put(`/api/nutrition/saved-meals/${mealId}`).send({ name: 'Mi desayuno', items }).expect(200)).body
      .savedMeals;
    expect(list).toEqual([
      { id: mealId, name: 'Mi desayuno', items: [expect.objectContaining({ name: 'Avena', kcal: 152, label: null })] },
    ]);
    await nico.agent.put(`/api/nutrition/saved-meals/${mealId}`).send({ name: 'X', items }).expect(409);
    expect((await ana.agent.delete(`/api/nutrition/saved-meals/${mealId}`).expect(200)).body.savedMeals).toEqual([]);
  });
});
