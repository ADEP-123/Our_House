import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAWN_EXERCISES } from '../src/lib/drawn-exercises.js';
import { EQUIPMENT, MUSCLES } from '../src/lib/exercises.js';
import { EXERCISES } from '../../frontend/src/app/features/wellness/exercises/exercise-catalog.js';
import { EQUIPMENT as FRONT_EQUIPMENT, MUSCLES as FRONT_MUSCLES } from '../../frontend/src/app/features/wellness/exercises/muscles.js';
import { resetDb, setupFamily, type User } from './helpers.js';

const BODY = { name: 'Remo en máquina Hammer', primary: ['lats'], secondary: ['biceps'], equipment: ['machine'], figureId: 'seated_cable_row' };
const create = (u: User, body: Record<string, unknown> = {}) => u.agent.post('/api/exercises/custom').send({ ...BODY, ...body });

describe('ejercicios dibujados: backend y frontend iguales', () => {
  it('la lista del backend está al día con el catálogo del frontend (npm run gen:exercises)', () => {
    expect(DRAWN_EXERCISES).toEqual(EXERCISES.map((e) => ({ id: e.id, name: e.name, primary: e.primary, secondary: e.secondary, equipment: e.equipment })));
    expect([...MUSCLES]).toEqual([...FRONT_MUSCLES]);
    expect([...EQUIPMENT]).toEqual([...FRONT_EQUIPMENT]);
  });
});

describe('ejercicios propios', () => {
  beforeEach(resetDb);
  afterEach(() => vi.restoreAllMocks());

  it('crear, reenviar sin duplicar, nombre único por persona, editar y borrar', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    const id = '22222222-2222-4222-8222-222222222222';
    const first = (await create(ana, { id, instructions: '  Espalda recta  ', shared: true }).expect(201)).body.exercise;
    expect(first).toMatchObject({ id, name: BODY.name, primary: ['lats'], secondary: ['biceps'], instructions: 'Espalda recta', shared: true, mine: true, figureId: 'seated_cable_row' });
    await create(ana, { id }).expect(201);
    expect((await create(ana, { name: 'remo en MÁQUINA hammer' }).expect(409)).body.error).toBe('EXERCISE_NAME_TAKEN');
    expect((await ana.agent.get('/api/exercises/custom').expect(200)).body.exercises).toHaveLength(1);

    const edited = (await ana.agent.put(`/api/exercises/custom/${id}`).send({ ...BODY, name: 'Remo Hammer', figureId: null }).expect(200)).body.exercise;
    expect(edited).toMatchObject({ name: 'Remo Hammer', figureId: null, shared: false, instructions: null });
    await ana.agent.delete(`/api/exercises/custom/${id}`).expect(204);
    expect((await ana.agent.get('/api/exercises/custom')).body.exercises).toEqual([]);
  });

  it('valida músculos, equipo, figura y que un músculo no sea principal y secundario', async () => {
    const { users } = await setupFamily(['ana']);
    const ana = users.ana!;
    expect((await create(ana, { primary: [] }).expect(400)).body.fields).toEqual({ primary: 'EXERCISE_PRIMARY_REQUIRED' });
    expect((await create(ana, { primary: ['wings'] }).expect(400)).body.fields).toEqual({ 'primary.0': 'EXERCISE_MUSCLE_INVALID' });
    expect((await create(ana, { equipment: ['trampoline'] }).expect(400)).body.fields).toEqual({ 'equipment.0': 'EXERCISE_EQUIPMENT_INVALID' });
    expect((await create(ana, { name: '  ' }).expect(400)).body.fields).toEqual({ name: 'EXERCISE_NAME_REQUIRED' });
    expect((await create(ana, { secondary: ['lats'] }).expect(400)).body.error).toBe('EXERCISE_MUSCLE_REPEATED');
    expect((await create(ana, { figureId: 'no_existe' }).expect(400)).body.error).toBe('EXERCISE_FIGURE_INVALID');
  });

  it('compartidos: los ven las personas de mis grupos; solo quien lo creó lo cambia', async () => {
    const { users } = await setupFamily(['ana', 'beto']);
    const { users: other } = await setupFamily(['dani']);
    const [ana, beto, dani] = [users.ana!, users.beto!, other.dani!];
    const priv = (await create(ana, { name: 'Privado' }).expect(201)).body.exercise.id;
    const shared = (await create(ana, { name: 'Compartido', shared: true }).expect(201)).body.exercise.id;
    await create(beto, { name: 'De Beto' }).expect(201);

    const seen = (await beto.agent.get('/api/exercises/custom').expect(200)).body.exercises;
    expect(seen.map((e: { name: string; mine: boolean }) => `${e.name}:${e.mine}`)).toEqual(['De Beto:true', 'Compartido:false']);
    expect(seen[1].owner.nickname).toBe('ana');
    await beto.agent.get(`/api/exercises/custom/${priv}`).expect(404);
    expect((await beto.agent.put(`/api/exercises/custom/${shared}`).send(BODY).expect(403)).body.error).toBe('EXERCISE_OWNER_ONLY');
    await beto.agent.delete(`/api/exercises/custom/${shared}`).expect(403);
    expect((await dani.agent.get('/api/exercises/custom').expect(200)).body.exercises).toEqual([]);
    await dani.agent.get(`/api/exercises/custom/${shared}`).expect(404);
  });
});
