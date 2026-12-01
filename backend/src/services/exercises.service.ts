import { randomUUID } from 'node:crypto';
import { DRAWN_EXERCISES } from '../lib/drawn-exercises.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/http-error.js';
import { exercisesRepository, type CustomExerciseData, type CustomExerciseRow } from '../repositories/exercises.repository.js';

export type CustomExerciseInput = CustomExerciseData & { id?: string };

const DRAWN_IDS = new Set(DRAWN_EXERCISES.map((e) => e.id));

const toView = (r: CustomExerciseRow, userId: string) => ({
  id: r.id,
  name: r.name,
  primary: r.primary_muscles,
  secondary: r.secondary_muscles,
  equipment: r.equipment,
  instructions: r.instructions,
  figureId: r.figure_id,
  shared: r.shared,
  owner: { id: r.owner_id, nickname: r.owner_nickname },
  mine: r.owner_id === userId,
});

function check(d: CustomExerciseData) {
  if (d.secondary.some((m) => d.primary.includes(m))) throw badRequest('EXERCISE_MUSCLE_REPEATED');
  if (d.figureId && !DRAWN_IDS.has(d.figureId)) throw badRequest('EXERCISE_FIGURE_INVALID');
}

async function mine(userId: string, id: string) {
  const row = await exercisesRepository.findVisible(userId, id);
  if (!row) throw notFound('EXERCISE_NOT_FOUND');
  if (row.owner_id !== userId) throw forbidden('EXERCISE_OWNER_ONLY');
  return row;
}

export const exercisesService = {
  /** Ejercicios propios que veo: los míos primero y los que comparten las personas de mis grupos */
  async list(userId: string) {
    return (await exercisesRepository.visible(userId)).map((r) => toView(r, userId));
  },

  async get(userId: string, id: string) {
    const row = await exercisesRepository.findVisible(userId, id);
    if (!row) throw notFound('EXERCISE_NOT_FOUND');
    return toView(row, userId);
  },

  async create(userId: string, input: CustomExerciseInput) {
    const { id = randomUUID(), ...data } = input;
    check(data);
    // Reenviar la misma creación no duplica
    const existing = await exercisesRepository.findVisible(userId, id);
    if (existing?.owner_id === userId) return toView(existing, userId);
    if (await exercisesRepository.nameTaken(userId, data.name, null)) throw conflict('EXERCISE_NAME_TAKEN');
    if (!(await exercisesRepository.create(userId, id, data))) throw conflict('EXERCISE_NAME_TAKEN');
    return this.get(userId, id);
  },

  async update(userId: string, id: string, data: CustomExerciseData) {
    await mine(userId, id);
    check(data);
    if (await exercisesRepository.nameTaken(userId, data.name, id)) throw conflict('EXERCISE_NAME_TAKEN');
    await exercisesRepository.update(id, data);
    return this.get(userId, id);
  },

  async remove(userId: string, id: string) {
    await mine(userId, id);
    await exercisesRepository.remove(id);
  },
};
