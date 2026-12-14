import { env } from '../config/env.js';
import { runInBackground } from '../lib/background.js';
import { DRAWN_EXERCISES } from '../lib/drawn-exercises.js';
import { googleAvailable, type CalendarEvent } from '../lib/google.js';
import { LIBRARY_EXERCISES } from '../lib/library-exercises.js';
import { addDays, todayIn } from '../lib/recurrence.js';
import { WEEKDAYS, type PlanItem, type PlanRoutine, type Weekday } from '../lib/training.js';
import { exercisesRepository } from '../repositories/exercises.repository.js';
import { trainingRepository } from '../repositories/training.repository.js';
import { usersRepository } from '../repositories/users.repository.js';
import { calendarService } from './calendar.service.js';

const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const NAMES = new Map<string, { es: string; en: string }>([
  ...DRAWN_EXERCISES.map((e) => [`drawn:${e.id}`, e.name] as const),
  ...LIBRARY_EXERCISES.map((e) => [`library:${e.id}`, e.name] as const),
]);

/** Próxima fecha (hoy incluido) que cae en ese día de la semana (1 = lunes) */
export function nextWeekday(today: string, weekday: number): string {
  const d = new Date(`${today}T12:00:00Z`).getUTCDay();
  const iso = d === 0 ? 7 : d;
  return addDays(today, (weekday - iso + 7) % 7);
}

function itemLine(i: PlanItem, name: string, locale: 'es' | 'en'): string {
  if (i.kind === 'cardio') return `• ${name}: ${i.minutes} min`;
  const reps = i.seconds ? `${i.seconds} s` : i.repsMax ? `${i.repsMin}-${i.repsMax}` : `${i.repsMin}`;
  const weight = i.weightKg ? ` · ${i.weightKg.toLocaleString(locale === 'en' ? 'en-US' : 'es-ES')} kg` : '';
  return `• ${name}: ${i.sets} × ${reps}${weight}`;
}

/**
 * Evento de todo el día que se repite cada semana, con aviso la víspera a la hora elegida.
 * Sin la fecha de inicio (se agrega al enviarlo), para comparar si cambió.
 */
export function trainingEvent(
  routine: PlanRoutine,
  weekday: number,
  reminderHour: number,
  locale: 'es' | 'en',
  nameOf: (i: PlanItem) => string,
): Omit<CalendarEvent, 'start' | 'end'> {
  const lines = routine.items.map((i) => itemLine(i, nameOf(i), locale));
  const link = `${env.appUrl}/bienestar/entrenamiento`;
  return {
    summary: `🏋️ ${routine.name}`,
    description: [...lines, '', locale === 'en' ? `See your plan: ${link}` : `Ver tu plan: ${link}`].join('\n'),
    recurrence: [`RRULE:FREQ=WEEKLY;BYDAY=${BYDAY[weekday - 1]}`],
    // Minutos antes de la medianoche del día: la víspera a la hora elegida
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: (24 - reminderHour) * 60 }] },
  };
}

/** Lo que hace falta para armar los eventos de la persona */
async function context(userId: string) {
  const [settings, plan, rows, user] = await Promise.all([
    trainingRepository.settings(userId),
    trainingRepository.active(userId),
    trainingRepository.calendarEvents(userId),
    usersRepository.findById(userId),
  ]);
  const content = settings.calendar && plan ? (await trainingRepository.contents([plan.id])).get(plan.id)! : null;
  const locale = user?.locale === 'en' ? 'en' : 'es';
  const custom = new Map((await exercisesRepository.visible(userId)).map((e) => [e.id, e.name]));
  const deleted = locale === 'en' ? 'Deleted exercise' : 'Ejercicio borrado';
  const nameOf = (i: PlanItem) =>
    (i.source === 'custom' ? custom.get(i.exerciseId) : NAMES.get(`${i.source}:${i.exerciseId}`)?.[locale]) ?? deleted;
  const routineOf = (weekday: number) => {
    const routineId = content?.days[weekday as Weekday];
    return routineId ? content!.routines.find((r) => r.id === routineId) : undefined;
  };
  return { settings, rows, locale, nameOf, routineOf, today: todayIn(user?.timezone ?? 'UTC') } as const;
}

/**
 * Pone en el calendario "Our House" de la persona un evento semanal por cada día de entrenamiento del plan activo
 * (si tiene los recordatorios encendidos y Google conectado) y borra los que sobran.
 */
async function sync(userId: string): Promise<void> {
  const { settings, rows, locale, nameOf, routineOf, today } = await context(userId);
  const byDay = new Map(rows.map((r) => [r.weekday, r]));

  for (const weekday of WEEKDAYS) {
    const row = byDay.get(weekday);
    const routine = routineOf(weekday);
    if (!routine) {
      if (row) {
        await calendarService.deleteEvent(userId, row.event_id);
        await trainingRepository.deleteCalendarEvent(userId, weekday);
      }
      continue;
    }
    const body = trainingEvent(routine, weekday, settings.reminder_hour, locale, nameOf);
    const hash = calendarService.hashOf(body as CalendarEvent);
    if (row?.payload_hash === hash) continue;
    const start = nextWeekday(today, weekday);
    const eventId = await calendarService.putEvent(userId, row?.event_id ?? null, {
      ...body,
      start: { date: start },
      end: { date: addDays(start, 1) },
    });
    // Sin Google conectado no hay nada que guardar
    if (!eventId) return;
    await trainingRepository.saveCalendarEvent(userId, { weekday, event_id: eventId, payload_hash: hash, start_date: start });
  }
}

/** Entrenamiento terminado: la fecha de ese día en el evento semanal queda "✓ Rutina" (solo esa fecha) */
async function markDone(userId: string, date: string): Promise<void> {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  const weekday = d === 0 ? 7 : d;
  const { settings, rows, locale, nameOf, routineOf } = await context(userId);
  const row = rows.find((r) => r.weekday === weekday);
  const routine = routineOf(weekday);
  if (!row || !routine || date < row.start_date) return;
  const { recurrence: _, ...body } = trainingEvent(routine, weekday, settings.reminder_hour, locale, nameOf);
  // Id de una fecha de un evento de todo el día que se repite: <evento>_AAAAMMDD
  await calendarService.patchEvent(userId, `${row.event_id}_${date.replaceAll('-', '')}`, {
    ...body,
    summary: `✓ ${routine.name}`,
    start: { date },
    end: { date: addDays(date, 1) },
  });
}

export const trainingCalendar = {
  /** En segundo plano: guardar el plan no espera a Google */
  schedule(userId: string): void {
    if (googleAvailable()) runInBackground('calendario', () => sync(userId));
  },

  markDone(userId: string, date: string): void {
    if (googleAvailable()) runInBackground('calendario', () => markDone(userId, date));
  },

  /** Para las pruebas */
  sync,
  markDoneNow: markDone,
};
