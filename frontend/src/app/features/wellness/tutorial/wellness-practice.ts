import { HttpRequest } from '@angular/common/http';
import { PracticeHandler, PracticeResponse } from '../../tutorial/practice-mode.service';
import { fitnessPlan, navyBodyFat, weighReminder, weightTrend } from '../fitness-calc';
import { DEFAULT_MEALS, sumNutrients, type Nutrients } from '../nutrition/food-calc';
import type { MenuItem, MenuMeal, MenuWeek } from '../nutrition/menu.service';
import type { DayView, LogEntry, SavedMeal } from '../nutrition/nutrition-log.service';
import type {
  Achievement,
  ChallengeList,
  CurvePoint,
  GroupRow,
  ProgressRange,
  ProgressView,
  RecordHit,
} from '../progress/progress.service';
import { MUSCLES } from '../exercises/muscles';
import { setsCount, volumeKg } from '../training/session-logic';
import type {
  LastTime,
  SessionExercise,
  SessionRecord,
  SessionSummary,
  TrainingSession,
} from '../training/sessions.service';
import {
  bestOf,
  defaultMinimum,
  sessionKcal,
  setRecord,
  type Best,
  type PlanItem,
  type PlanRoutine,
  type Weekday,
} from '../training/training-calc';
import type { TrainingPlan } from '../training/training.service';
import type {
  FitnessMe,
  FitnessProfile,
  HabitsReason,
  Measurement,
  MeasurementInput,
  ProfileInput,
  Units,
} from '../wellness.models';
import { isoTime, shiftIso } from '../wellness-logic';

/** Quién hace el tutorial: su nombre, idioma, unidades y si está en modo hábitos */
export interface WellnessPracticeUser {
  id: string;
  nickname: string;
  locale: 'es' | 'en';
  habits: HabitsReason;
  /** Hoy en el dispositivo (AAAA-MM-DD) y la hora, para el aviso de pesaje */
  today: string;
  hour: number;
}

interface PDay extends Nutrients {
  date: string;
  waterMl: number;
}

type Route = [string, RegExp, (m: RegExpMatchArray, req: HttpRequest<unknown>) => PracticeResponse];

const RANGES: Record<ProgressRange, number | null> = {
  '4w': 4,
  '3m': 13,
  '6m': 26,
  '1y': 52,
  all: null,
};
const ok = (body: unknown): PracticeResponse => ({ status: 200, body });
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Lunes de la semana de una fecha */
const monday = (iso: string) =>
  shiftIso(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
const between = (d: string, from: string, to: string) => d >= from && d <= to;
/** Parámetro de la llamada (en params o escrito en la dirección) */
const param = (req: HttpRequest<unknown>, name: string) =>
  req.params.get(name) ?? new URL(req.urlWithParams, 'http://x').searchParams.get(name);
/** Orden de las sesiones: fecha y hora de inicio */
const byTime = (a: TrainingSession, b: TrainingSession) =>
  a.date.localeCompare(b.date) || (a.startedAt ?? '').localeCompare(b.startedAt ?? '');

/** Días del plan de práctica: lunes, miércoles y viernes */
const PLAN_DAYS = [1, 3, 5];
const WATER_GOAL = 2400;
const MEAL_NAMES = {
  es: { breakfast: 'Desayuno', lunch: 'Almuerzo', dinner: 'Cena', snack: 'Merienda' },
  en: { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' },
};
/** Las comidas de ejemplo de cada día: comida, nombre es/en y parte de las calorías */
const DISHES: [MenuMeal, string, string, number][] = [
  ['breakfast', 'Avena con fruta', 'Oatmeal with fruit', 0.25],
  ['lunch', 'Arroz con pollo', 'Chicken and rice', 0.35],
  ['dinner', 'Sopa y ensalada', 'Soup and salad', 0.3],
  ['snack', 'Yogur con granola', 'Yogurt with granola', 0.1],
];
/** El menú de ejemplo del grupo: almuerzo y cena de cada día (nombre es/en y kcal por porción) */
const MENU: [string, string, number][] = [
  ['Ajiaco', 'Chicken potato soup', 520],
  ['Lentejas con arroz', 'Lentils and rice', 480],
  ['Pasta con verduras', 'Vegetable pasta', 560],
  ['Pescado al horno', 'Baked fish', 430],
  ['Tacos de pollo', 'Chicken tacos', 610],
  ['Pizza casera', 'Homemade pizza', 690],
  ['Sancocho', 'Sancocho stew', 540],
];

/**
 * Práctica de Bienestar: una persona de ejemplo con perfil (70 kg, objetivo bajar), un mes de entrenamientos de
 * lunes, miércoles y viernes y unos días de comidas. Responde en memoria el perfil, las medidas y Progreso; nada
 * llega al servidor. Lo que cambia la persona (perfil, pesaje) se ve en toda la pantalla.
 */
export class WellnessPractice implements PracticeHandler {
  private profile: FitnessProfile;
  private measurements: Measurement[] = [];
  private sessions: TrainingSession[] = [];
  private plan!: TrainingPlan;
  private notes: Record<string, string> = {};
  /** La última sesión guardada en la práctica (el tutorial abre su ficha) */
  lastSaved: string | null = null;
  private days: PDay[] = [];
  private entries = new Map<string, LogEntry[]>();
  private water = new Map<string, number>();
  private closed = new Set<string>();
  private savedMeals: SavedMeal[] = [];
  private menu: MenuItem[] = [];
  private achievements: Achievement[];
  private joined = true;
  private readonly events: Record<string, number> = {};
  private seq = 0;
  private readonly routes: Route[];

  constructor(private readonly user: WellnessPracticeUser) {
    const t = user.today;
    const units: Units = user.locale === 'en' ? 'imperial' : 'metric';
    const habits = user.habits !== null;
    this.profile = {
      sex: 'female',
      birthDate: habits ? shiftIso(t, -365 * 15) : '1990-04-12',
      heightCm: 165,
      activity: 'moderate',
      units,
      goal: habits ? 'maintain' : 'lose',
      targetWeightKg: habits ? null : 65,
      targetDate: null,
      adjustPct: null,
      goalStartedOn: shiftIso(t, -35),
      shareMode: 'private',
      shareNumbers: false,
      addTrainingKcal: false,
      weighEveryDays: 7,
      weighWeekday: null,
      weighHour: 8,
      viewers: [],
    };
    // Un pesaje por semana: hoy toca el siguiente
    [70.4, 70, 69.6, 69.3, 68.9].forEach((kg, i) =>
      this.addMeasurement({
        date: shiftIso(t, -35 + i * 7),
        weightKg: kg,
        waistCm: i === 0 ? 84 : i === 4 ? 82 : null,
        neckCm: i === 0 ? 33 : null,
      }),
    );
    this.seedTraining();
    this.seedNutrition();
    this.achievements = [
      {
        key: 'first_training',
        kind: 'first_training',
        date: this.sessions[0]?.date ?? t,
        data: {},
        seen: true,
      },
      {
        key: 'streak4:practice',
        kind: 'streak',
        date: shiftIso(t, -3),
        data: { weeks: 4 },
        seen: false,
      },
    ];
    this.routes = [
      ['GET', /^\/api\/fitness\/profile$/, () => ok(this.me())],
      ['PUT', /^\/api\/fitness\/profile$/, (_, req) => this.saveProfile(req.body as ProfileInput)],
      [
        'POST',
        /^\/api\/fitness\/measurements$/,
        (_, req) => this.postMeasurement(req.body as MeasurementInput),
      ],
      [
        'PATCH',
        /^\/api\/fitness\/measurements\/([^/]+)$/,
        (m, req) => this.patchMeasurement(m[1]!, req.body as MeasurementInput),
      ],
      ['DELETE', /^\/api\/fitness\/measurements\/([^/]+)$/, (m) => this.deleteMeasurement(m[1]!)],
      ['GET', /^\/api\/fitness\/people$/, () => ok({ people: [] })],
      ['GET', /^\/api\/fitness\/progress$/, (_, req) => ok(this.overview(this.range(req)))],
      [
        'GET',
        /^\/api\/fitness\/progress\/exercise$/,
        (_, req) => ok({ points: this.curve(req.params.get('key') ?? '', this.range(req)) }),
      ],
      ['GET', /^\/api\/fitness\/progress\/group$/, () => ok({ people: this.group() })],
      [
        'GET',
        /^\/api\/fitness\/achievements$/,
        () => ok({ mine: this.achievements, group: this.groupAchievements() }),
      ],
      ['POST', /^\/api\/fitness\/achievements\/seen$/, () => this.markSeen()],
      ['GET', /^\/api\/fitness\/first-steps$/, () => ok({ profile: true, plan: true, meal: true })],
      ['GET', /^\/api\/families\/[^/]+\/challenges$/, () => ok(this.challenges())],
      [
        'PUT',
        /^\/api\/families\/[^/]+\/challenges\/[^/]+\/joined$/,
        (_, req) => this.join((req.body as { joined: boolean }).joined),
      ],
      // Entrenamiento: el plan, las sesiones, la semana, la última vez y las notas
      [
        'GET',
        /^\/api\/training\/plans$/,
        () => ok({ today: t, plans: [this.plan], minimums: this.minimums() }),
      ],
      ['GET', /^\/api\/training\/plans\/([^/]+)$/, (m) => this.getPlan(m[1]!)],
      [
        'PUT',
        /^\/api\/training\/plans\/([^/]+)$/,
        (m, req) => this.savePlan(m[1]!, req.body as Partial<TrainingPlan>),
      ],
      ['GET', /^\/api\/training\/minimums$/, () => ok({ minimums: this.minimums() })],
      ['GET', /^\/api\/training\/shared$/, () => ok({ plans: [] })],
      [
        'GET',
        /^\/api\/training\/settings$/,
        () =>
          ok({ calendar: false, reminderHour: 7, google: { available: false, connected: false } }),
      ],
      ['GET', /^\/api\/training\/sessions$/, () => ok(this.sessionList())],
      ['GET', /^\/api\/training\/sessions\/([^/]+)$/, (m) => this.getSession(m[1]!)],
      [
        'PUT',
        /^\/api\/training\/sessions\/([^/]+)$/,
        (m, req) => this.saveSession(m[1]!, req.body as Omit<TrainingSession, 'id'>),
      ],
      ['DELETE', /^\/api\/training\/sessions\/([^/]+)$/, (m) => this.removeSession(m[1]!)],
      [
        'GET',
        /^\/api\/training\/last$/,
        (_, req) =>
          ok({
            last: this.last((param(req, 'exercises') ?? '').split(','), param(req, 'except')),
          }),
      ],
      ['GET', /^\/api\/training\/week$/, () => ok(this.week())],
      ['GET', /^\/api\/training\/notes$/, () => ok({ notes: this.notes })],
      [
        'PUT',
        /^\/api\/training\/notes$/,
        (_, req) => this.setNote(req.body as { source: string; exerciseId: string; note: string }),
      ],
      // Nutrición: el día, lo anotado, el promedio, los ajustes, las comidas guardadas y el menú del grupo
      ['GET', /^\/api\/nutrition\/days\/([\d-]+)$/, (m) => ok(this.dayView(m[1]!))],
      [
        'PUT',
        /^\/api\/nutrition\/days\/([\d-]+)$/,
        (m, req) => this.saveDay(m[1]!, req.body as { waterMl?: number; closed?: boolean }),
      ],
      [
        'PUT',
        /^\/api\/nutrition\/entries\/([^/]+)$/,
        (m, req) => this.saveEntry(m[1]!, req.body as Omit<LogEntry, 'id'>),
      ],
      ['DELETE', /^\/api\/nutrition\/entries\/([^/]+)$/, (m) => this.removeEntry(m[1]!)],
      [
        'GET',
        /^\/api\/nutrition\/summary$/,
        (_, req) => ok(this.nutritionSummary(param(req, 'range'))),
      ],
      ['GET', /^\/api\/nutrition\/settings$/, () => ok(this.nutritionSettings())],
      ['GET', /^\/api\/nutrition\/saved-meals$/, () => ok({ savedMeals: this.savedMeals })],
      [
        'PUT',
        /^\/api\/nutrition\/saved-meals\/([^/]+)$/,
        (m, req) => {
          const { name, items } = req.body as Omit<SavedMeal, 'id'>;
          this.savedMeals = [
            ...this.savedMeals.filter((x) => x.id !== m[1]),
            { id: m[1]!, name, items },
          ];
          return ok({ savedMeals: this.savedMeals });
        },
      ],
      [
        'DELETE',
        /^\/api\/nutrition\/saved-meals\/([^/]+)$/,
        (m) => {
          this.savedMeals = this.savedMeals.filter((x) => x.id !== m[1]);
          return ok({ savedMeals: this.savedMeals });
        },
      ],
      ['GET', /^\/api\/foods$/, () => ok({ foods: [], favorites: [], recent: [], usda: false })],
      ['GET', /^\/api\/recipes$/, () => ok({ recipes: [] })],
      ['GET', /^\/api\/families\/[^/]+\/menu$/, (_, req) => ok(this.menuWeek(param(req, 'start')))],
      [
        'PUT',
        /^\/api\/families\/[^/]+\/menu\/items\/([^/]+)\/eats$/,
        (m, req) => this.setEats(m[1]!, (req.body as { eats: boolean }).eats, null),
      ],
      [
        'POST',
        /^\/api\/families\/[^/]+\/menu\/copy$/,
        (_, req) => this.copyMenu((req.body as { date: string }).date),
      ],
    ];
  }

  owns(url: string): boolean {
    return (
      /^\/api\/(fitness|training)\//.test(url) ||
      /^\/api\/(nutrition|foods|recipes)(\/|$)/.test(url) ||
      /^\/api\/families\/[^/]+\/(challenges|menu)(\/|$)/.test(url)
    );
  }

  handle(req: HttpRequest<unknown>): PracticeResponse | null {
    const url = req.url.split('?')[0]!;
    for (const [method, pattern, handler] of this.routes) {
      if (method !== req.method) continue;
      const m = url.match(pattern);
      if (m) return handler(m, req);
    }
    return null;
  }

  /** Cuántas veces pasó cada cosa (los pasos que piden una acción avanzan con esto) */
  counts(): Record<string, number> {
    return { ...this.events };
  }

  private emit(event: string): void {
    this.events[event] = (this.events[event] ?? 0) + 1;
  }

  private newId(): string {
    return crypto.randomUUID?.() ?? `p-${Date.now()}-${++this.seq}`;
  }

  private range(req: HttpRequest<unknown>): ProgressRange {
    const r = param(req, 'range');
    return r && r in RANGES ? (r as ProgressRange) : '3m';
  }

  // ---------- Perfil y medidas ----------

  me(): FitnessMe {
    const today = this.user.today;
    const habits = this.user.habits !== null;
    const plan = fitnessPlan(this.profile, this.measurements, today, habits);
    return {
      today,
      profile: this.profile,
      habits: this.user.habits,
      plan,
      weigh: weighReminder(
        {
          everyDays: this.profile.weighEveryDays,
          weekday: this.profile.weighWeekday,
          hour: this.profile.weighHour,
        },
        plan.lastWeighIn ?? null,
        today,
        this.user.hour,
      ),
      measurements: this.withTrend(),
      contacts: [],
    };
  }

  private withTrend(): Measurement[] {
    const trend = weightTrend(
      this.measurements
        .filter((m) => m.weightKg !== null)
        .map((m) => ({ date: m.date, weightKg: m.weightKg! })),
    );
    let i = 0;
    return this.measurements.map((m) => ({
      ...m,
      trendKg: m.weightKg !== null ? trend[i++]! : null,
      estimatedFatPct: navyBodyFat(
        this.profile.sex,
        this.profile.heightCm,
        m.waistCm,
        m.neckCm,
        m.hipCm,
      ),
    }));
  }

  private addMeasurement(input: MeasurementInput): Measurement {
    const m: Measurement = {
      id: input.id ?? this.newId(),
      date: input.date,
      weightKg: input.weightKg ?? null,
      trendKg: null,
      bodyFatPct: input.bodyFatPct ?? null,
      estimatedFatPct: null,
      waistCm: input.waistCm ?? null,
      neckCm: input.neckCm ?? null,
      hipCm: input.hipCm ?? null,
      armCm: input.armCm ?? null,
      thighCm: input.thighCm ?? null,
      note: input.note ?? null,
    };
    this.measurements = [...this.measurements.filter((x) => x.date !== m.date), m].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    return m;
  }

  private saveProfile(input: ProfileInput): PracticeResponse {
    const { weightKg, ...rest } = input;
    const changed =
      rest.goal !== this.profile.goal || rest.targetWeightKg !== this.profile.targetWeightKg;
    this.profile = {
      ...this.profile,
      ...rest,
      goalStartedOn: changed ? this.user.today : this.profile.goalStartedOn,
    };
    if (weightKg != null) this.addMeasurement({ date: this.user.today, weightKg });
    this.emit('profile.saved');
    return ok(this.me());
  }

  private postMeasurement(input: MeasurementInput): PracticeResponse {
    if (input.date > this.user.today)
      return { status: 400, body: { error: 'FITNESS_DATE_FUTURE' } };
    if (this.measurements.some((m) => m.date === input.date && m.id !== input.id))
      return { status: 409, body: { error: 'FITNESS_DATE_TAKEN' } };
    this.addMeasurement(input);
    this.emit('measurement.saved');
    return { status: 201, body: this.me() };
  }

  private patchMeasurement(id: string, input: MeasurementInput): PracticeResponse {
    const before = this.measurements.find((m) => m.id === id);
    if (!before) return { status: 404, body: { error: 'FITNESS_MEASUREMENT_NOT_FOUND' } };
    this.measurements = this.measurements.filter((m) => m.id !== id);
    this.addMeasurement({ ...before, ...input, id });
    this.emit('measurement.saved');
    return ok(this.me());
  }

  private deleteMeasurement(id: string): PracticeResponse {
    this.measurements = this.measurements.filter((m) => m.id !== id);
    return ok(this.me());
  }

  // ---------- Entrenamiento y comidas de ejemplo ----------

  /**
   * El programa "Primera vez" en casa (A lunes y viernes, B miércoles) y cuatro semanas siguiéndolo (falta un
   * viernes) más lo que va de esta. El primer ejercicio de cada rutina ya tiene el peso subido en el plan: al
   * marcar su primera serie sale un récord.
   */
  private seedTraining(): void {
    const t = this.user.today;
    const es = this.user.locale === 'es';
    // [ejercicio, series, peso inicial (null = peso corporal)]
    const A: [string, number, number | null][] = [
      ['goblet_squat', 3, 12],
      ['push_up', 3, null],
      ['dumbbell_row', 3, 10],
      ['dumbbell_shoulder_press', 2, 6],
      ['crunch', 2, null],
    ];
    const B: [string, number, number | null][] = [
      ['romanian_deadlift', 3, 14],
      ['glute_bridge', 2, null],
      ['band_row', 3, null],
      ['dumbbell_bench_press', 3, 8],
      ['dumbbell_curl', 2, 5],
      ['overhead_triceps_extension', 2, 5],
      ['calf_raise', 2, null],
      ['leg_raise', 2, null],
    ];
    const routines: PlanRoutine[] = [
      { id: 'practice-a', name: es ? 'Cuerpo completo A' : 'Full body A', items: [] },
      { id: 'practice-b', name: es ? 'Cuerpo completo B' : 'Full body B', items: [] },
    ];
    const byDay: Partial<Record<number, number>> = { 1: 0, 3: 1, 5: 0 };
    const start = shiftIso(monday(t), -28);
    let n = 0;
    for (let d = start; d < t; d = shiftIso(d, 1)) {
      const weekday = (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7 || 7;
      const r = byDay[weekday];
      if (r === undefined || d === shiftIso(start, 11)) continue;
      const step = Math.floor(n / 3);
      const startedAt = new Date(`${d}T18:00:00`).toISOString();
      const exercises: SessionExercise[] = (r ? B : A).map(([id, sets, kg]) => ({
        id: this.newId(),
        kind: 'strength',
        source: 'drawn',
        exerciseId: id,
        planItemId: `practice-${id}`,
        targetSets: sets,
        targetRepsMin: 10,
        targetRepsMax: 12,
        targetSeconds: null,
        restS: 90,
        sets: Array.from({ length: sets }, () => ({
          id: this.newId(),
          done: true,
          weightKg: kg === null ? null : kg + step * 2.5,
          reps: kg === null ? 10 + step : 10,
          seconds: null,
          effort: 2 as const,
          minutes: null,
          distanceKm: null,
        })),
      }));
      this.sessions.push({
        id: this.newId(),
        planId: 'practice-plan',
        routineId: routines[r]!.id,
        routineName: routines[r]!.name,
        date: d,
        startedAt,
        endedAt: new Date(Date.parse(startedAt) + 45 * 60_000).toISOString(),
        status: 'done',
        loggedLater: false,
        factor: 1,
        exercises,
      });
      n++;
    }
    // El plan con el peso de la última vez (el primero de cada rutina, 2,5 kg más)
    const lastKg = (id: string) =>
      this.sessions
        .flatMap((s) => s.exercises)
        .filter((e) => e.exerciseId === id)
        .at(-1)?.sets[0]?.weightKg ?? null;
    [A, B].forEach((list, r) => {
      routines[r]!.items = list.map(([id, sets, kg], i): PlanItem => {
        const w = kg === null ? null : lastKg(id);
        return {
          id: `practice-${id}`,
          kind: 'strength',
          source: 'drawn',
          exerciseId: id,
          sets,
          repsMin: 10,
          repsMax: 12,
          seconds: null,
          weightKg: w !== null && i === 0 ? w + 2.5 : w,
          restS: 90,
          minutes: null,
          distanceKm: null,
        };
      });
    });
    this.plan = {
      id: 'practice-plan',
      name: es ? 'Primera vez' : 'First time',
      place: 'home',
      warmup: true,
      shared: false,
      program: 'first_time',
      active: true,
      rampStart: null,
      deloadUntil: null,
      routines,
      days: Object.fromEntries(
        [1, 2, 3, 4, 5, 6, 7].map((d) => [
          d,
          byDay[d] === undefined ? null : routines[byDay[d]!]!.id,
        ]),
      ) as Record<Weekday, string | null>,
      updatedAt: new Date(`${start}T12:00:00Z`).toISOString(),
    };
  }

  /** Doce días de comidas (falta uno) con el agua de cada día, el desayuno de hoy y el menú de esta semana */
  private seedNutrition(): void {
    const t = this.user.today;
    const es = this.user.locale === 'es';
    for (let i = 12; i >= 0; i--) {
      if (i === 5) continue;
      const date = shiftIso(t, -i);
      const kcal = 1700 + ((i * 37) % 260);
      const protein = 95 + ((i * 7) % 30);
      this.entries.set(
        date,
        DISHES.filter(([meal]) => i > 0 || meal === 'breakfast').map(
          ([meal, nameEs, nameEn, part]) => ({
            id: this.newId(),
            date,
            meal,
            kind: 'quick' as const,
            ref: null,
            name: es ? nameEs : nameEn,
            amount: null,
            unit: null,
            label: null,
            kcal: Math.round(kcal * part),
            protein: r1(protein * part),
            carbs: r1((kcal * 0.45 * part) / 4),
            fat: r1((kcal * 0.3 * part) / 9),
            fiber: r1(22 * part),
            sugar: r1(40 * part),
            sodium: Math.round(2000 * part),
          }),
        ),
      );
      this.water.set(date, i ? 1600 + ((i * 230) % 1100) : 500);
      this.syncDay(date);
    }
    const mon = monday(t);
    this.menu = MENU.flatMap(([nameEs, nameEn, kcal], d) =>
      (['lunch', 'dinner'] as const).map((meal, k) => {
        const [otherEs, otherEn, otherKcal] = MENU[(d + 3 + k) % MENU.length]!;
        return {
          id: `practice-menu-${d}-${meal}`,
          date: shiftIso(mon, d),
          meal,
          name: k ? (es ? otherEs : otherEn) : es ? nameEs : nameEn,
          recipeId: null,
          kcal: k ? otherKcal : kcal,
          servings: null,
          ingredients: 0,
          eaters: [this.user.id, 'practice-sam'],
        };
      }),
    );
  }

  /** Lo que Progreso ve de un día (solo los días con algo anotado) */
  private syncDay(date: string): void {
    const list = this.entries.get(date) ?? [];
    this.days = this.days.filter((d) => d.date !== date);
    if (list.length)
      this.days = [
        ...this.days,
        { date, ...sumNutrients(list), waterMl: this.water.get(date) ?? 0 },
      ].sort((a, b) => a.date.localeCompare(b.date));
  }

  // ---------- Nutrición ----------

  private nutritionTarget() {
    const goal = this.user.habits ? null : (this.me().plan?.energy?.target ?? null);
    return goal
      ? { kcal: goal.kcal, protein: goal.proteinG, carbs: goal.carbsG, fat: goal.fatG }
      : null;
  }

  private dayView(date: string): DayView {
    const entries = this.entries.get(date) ?? [];
    const target = this.nutritionTarget();
    return {
      date,
      today: this.user.today,
      habits: this.user.habits !== null,
      meals: DEFAULT_MEALS.map((id) => ({ id, name: MEAL_NAMES[this.user.locale][id] })),
      target: target && { ...target, trainingKcal: 0 },
      water: { goal: WATER_GOAL, ml: this.water.get(date) ?? 0, glass: 250, bottle: 500 },
      entries,
      totals: sumNutrients(entries),
      closed: this.closed.has(date),
      shares: [],
      companions: [],
    };
  }

  private saveDay(date: string, input: { waterMl?: number; closed?: boolean }): PracticeResponse {
    if (input.waterMl !== undefined) {
      this.water.set(date, Math.max(0, Math.min(20000, input.waterMl)));
      this.emit('water.saved');
    }
    if (input.closed !== undefined) {
      if (input.closed) this.closed.add(date);
      else this.closed.delete(date);
      if (input.closed) this.emit('day.closed');
    }
    this.syncDay(date);
    return ok(this.dayView(date));
  }

  private saveEntry(id: string, input: Omit<LogEntry, 'id'>): PracticeResponse {
    if (input.date > shiftIso(this.user.today, 1))
      return {
        status: 400,
        body: { error: 'VALIDATION', fields: { date: 'NUTRITION_DATE_FUTURE' } },
      };
    this.removeEntry(id);
    const entry: LogEntry = { ...input, id };
    this.entries.set(input.date, [...(this.entries.get(input.date) ?? []), entry]);
    this.syncDay(input.date);
    this.emit('entry.saved');
    return ok({ entry });
  }

  private removeEntry(id: string): PracticeResponse {
    for (const [date, list] of this.entries)
      if (list.some((e) => e.id === id)) {
        this.entries.set(
          date,
          list.filter((e) => e.id !== id),
        );
        this.syncDay(date);
      }
    return { status: 204, body: null };
  }

  private nutritionSummary(range: string | null) {
    const today = this.user.today;
    const from = shiftIso(today, range === 'month' ? -29 : -6);
    return {
      from,
      to: today,
      days: this.days.filter((d) => between(d.date, from, today)).length,
      average: this.average(from, today),
      target: this.nutritionTarget(),
    };
  }

  private nutritionSettings() {
    const target = this.nutritionTarget();
    return {
      meals: DEFAULT_MEALS.map((id) => ({ id, name: MEAL_NAMES[this.user.locale][id] })),
      custom: false,
      own: false,
      target,
      recommended: target,
      habits: this.user.habits !== null,
      waterMl: null,
      waterSuggested: WATER_GOAL,
      glassMl: 250,
      bottleMl: 500,
    };
  }

  private menuWeek(start: string | null): MenuWeek {
    const from = monday(start ?? this.user.today);
    return {
      start: from,
      today: this.user.today,
      meals: [...DEFAULT_MEALS],
      members: [
        { id: this.user.id, nickname: this.user.nickname, avatarUrl: null, avatarPreset: null },
        { id: 'practice-sam', nickname: 'Sam', avatarUrl: null, avatarPreset: null },
      ],
      items: this.menu.filter((x) => between(x.date, from, shiftIso(from, 6))),
      lists: [],
    };
  }

  private setEats(id: string, eats: boolean, start: string | null): PracticeResponse {
    this.menu = this.menu.map((x) =>
      x.id !== id
        ? x
        : {
            ...x,
            eaters: eats
              ? [...new Set([...x.eaters, this.user.id])]
              : x.eaters.filter((p) => p !== this.user.id),
          },
    );
    this.emit('menu.eats');
    return ok(this.menuWeek(start ?? this.menu.find((x) => x.id === id)?.date ?? null));
  }

  /** "Copiar a mi registro": los platos del día que como, como solo calorías (copiar dos veces no duplica) */
  private copyMenu(date: string): PracticeResponse {
    const mine = this.menu.filter((x) => x.date === date && x.eaters.includes(this.user.id));
    for (const x of mine)
      this.saveEntry(`menu-${x.id}`, {
        date,
        meal: x.meal,
        kind: 'quick',
        ref: null,
        name: x.name,
        amount: null,
        unit: null,
        label: null,
        kcal: x.kcal ?? 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: null,
        sugar: null,
        sodium: null,
      });
    this.emit('menu.copied');
    return ok({ added: mine.length, skipped: 0 });
  }

  // ---------- Entrenamiento ----------

  private minimums(): Record<string, number> {
    return Object.fromEntries(MUSCLES.map((m) => [m, defaultMinimum(m)]));
  }

  private getPlan(id: string): PracticeResponse {
    return id === this.plan.id
      ? ok({ plan: this.plan })
      : { status: 404, body: { error: 'TRAINING_PLAN_NOT_FOUND' } };
  }

  private savePlan(id: string, input: Partial<TrainingPlan>): PracticeResponse {
    if (id !== this.plan.id) return { status: 404, body: { error: 'TRAINING_PLAN_NOT_FOUND' } };
    const { name, place, warmup, shared, routines, days } = input;
    this.plan = {
      ...this.plan,
      ...{ name, place, warmup, shared, routines, days },
      updatedAt: new Date().toISOString(),
    } as TrainingPlan;
    this.emit('plan.saved');
    return ok({ plan: this.plan });
  }

  /** Peso de la persona de ejemplo hoy (tendencia del último pesaje) */
  private bodyKg(): number {
    return (
      this.withTrend()
        .filter((m) => m.trendKg !== null)
        .at(-1)?.trendKg ?? 70
    );
  }

  private kcal(s: TrainingSession): number {
    const minutes =
      s.startedAt && s.endedAt ? (Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60_000 : null;
    return Math.min(5000, sessionKcal(s.exercises, minutes, this.bodyKg()));
  }

  private summary(s: TrainingSession): SessionSummary {
    const { exercises, ...rest } = s;
    const count = setsCount(exercises);
    return {
      ...rest,
      kcal: this.kcal(s),
      exercises: exercises.length,
      setsDone: count.done,
      setsTotal: count.total,
      volumeKg: r1(volumeKg(exercises)),
      cardioMinutes: 0,
    };
  }

  private sessionList() {
    const today = this.user.today;
    const from = shiftIso(today, -90);
    return {
      today,
      from,
      to: today,
      sessions: this.sessions
        .filter((s) => between(s.date, from, today))
        .reverse()
        .map((s) => this.summary(s)),
    };
  }

  /** Mejores marcas de un ejercicio en las sesiones que cumplen la condición */
  private bestIn(key: string, sessions: TrainingSession[]): Best | null {
    const sets = sessions.flatMap((s) =>
      s.exercises.filter((e) => `${e.source}:${e.exerciseId}` === key).flatMap((e) => e.sets),
    );
    return sets.length ? bestOf(sets) : null;
  }

  /** La ficha con sus récords (contra las sesiones anteriores, misma regla del servidor) */
  private detail(s: TrainingSession): TrainingSession {
    const before = this.sessions.filter((x) => x !== s && byTime(x, s) < 0);
    const records: SessionRecord[] = [];
    for (const e of s.exercises) {
      let best = this.bestIn(`${e.source}:${e.exerciseId}`, before);
      for (const set of e.sets) {
        const kind = setRecord(set, best);
        if (kind)
          records.push({
            exerciseId: e.id,
            setId: set.id,
            kind,
            value:
              kind === 'reps' ? set.reps! : kind === 'weight' ? set.weightKg! : bestOf([set]).e1rm!,
          });
        if (best) best = bestOf([set], best);
      }
    }
    return { ...s, kcal: this.kcal(s), records };
  }

  private getSession(id: string): PracticeResponse {
    const s = this.sessions.find((x) => x.id === id);
    return s
      ? ok({ session: this.detail(s) })
      : { status: 404, body: { error: 'TRAINING_SESSION_NOT_FOUND' } };
  }

  private saveSession(id: string, input: Omit<TrainingSession, 'id'>): PracticeResponse {
    if (input.date > shiftIso(this.user.today, 1))
      return {
        status: 400,
        body: { error: 'VALIDATION', fields: { date: 'TRAINING_DATE_FUTURE' } },
      };
    const session: TrainingSession = { ...input, id };
    this.sessions = [...this.sessions.filter((s) => s.id !== id), session].sort(byTime);
    this.lastSaved = id;
    this.emit('session.saved');
    return ok({ session: this.detail(session) });
  }

  private removeSession(id: string): PracticeResponse {
    this.sessions = this.sessions.filter((s) => s.id !== id);
    return { status: 204, body: null };
  }

  /** La última vez de cada ejercicio y sus mejores marcas (sin contar la sesión que se edita) */
  last(keys: string[], except: string | null): LastTime {
    const others = this.sessions.filter((s) => s.id !== except);
    const out: LastTime = {};
    for (const key of keys.filter(Boolean)) {
      const s = [...others]
        .reverse()
        .find((x) => x.exercises.some((e) => `${e.source}:${e.exerciseId}` === key));
      const e = s?.exercises.find((x) => `${x.source}:${x.exerciseId}` === key);
      if (s && e) out[key] = { date: s.date, sets: e.sets, best: this.bestIn(key, others) };
    }
    return out;
  }

  private week() {
    const today = this.user.today;
    const from = monday(today);
    const to = shiftIso(from, 6);
    const sessions = this.sessions.filter((s) => between(s.date, from, to));
    const sets = new Map<string, number>();
    for (const e of sessions.flatMap((s) => s.exercises).filter((x) => x.kind === 'strength'))
      sets.set(e.exerciseId, (sets.get(e.exerciseId) ?? 0) + e.sets.filter((x) => x.done).length);
    return {
      today,
      from,
      to,
      sessions: sessions.map((s) => this.summary(s)),
      sets: [...sets].map(([exerciseId, n]) => ({ source: 'drawn' as const, exerciseId, sets: n })),
    };
  }

  private setNote(input: { source: string; exerciseId: string; note: string }): PracticeResponse {
    const key = `${input.source}:${input.exerciseId}`;
    if (input.note) this.notes = { ...this.notes, [key]: input.note };
    else delete this.notes[key];
    return ok({ notes: this.notes });
  }

  /** La sesión que abre el tutorial: la recién guardada o, si no, la última */
  latestSession(): string | null {
    return this.lastSaved ?? this.sessions.at(-1)?.id ?? null;
  }

  /** La rutina del plan para un día (1 lunes … 7 domingo) */
  routineOn(weekday: Weekday): PlanRoutine | null {
    const id = this.plan.days[weekday];
    return this.plan.routines.find((r) => r.id === id) ?? null;
  }

  // ---------- Progreso ----------

  private period(range: ProgressRange) {
    const today = this.user.today;
    const n = RANGES[range];
    if (n === null) {
      const first =
        [this.measurements[0]?.date, this.sessions[0]?.date, this.days[0]?.date]
          .filter(Boolean)
          .sort()[0] ?? today;
      const from = monday(first);
      return {
        from,
        weeks: Math.round((isoTime(monday(today)) - isoTime(from)) / (7 * 86_400_000)) + 1,
        prev: null,
      };
    }
    const from = shiftIso(monday(today), -7 * (n - 1));
    return { from, weeks: n, prev: { from: shiftIso(from, -7 * n), to: shiftIso(from, -1) } };
  }

  /** Récords con la misma regla del detalle de la sesión (la primera vez de un ejercicio no hay) */
  private records(): RecordHit[] {
    const prior = new Map<string, Best>();
    const out: RecordHit[] = [];
    for (const s of this.sessions)
      for (const e of s.exercises.filter((x) => x.kind === 'strength')) {
        const key = `drawn:${e.exerciseId}`;
        let best = prior.get(key) ?? null;
        for (const set of e.sets) {
          const kind = setRecord(set, best);
          if (kind)
            out.push({
              date: s.date,
              sessionId: s.id,
              key,
              kind,
              value:
                kind === 'reps'
                  ? set.reps!
                  : kind === 'weight'
                    ? set.weightKg!
                    : bestOf([set]).e1rm!,
            });
          if (best) best = bestOf([set], best);
        }
        prior.set(key, bestOf(e.sets, prior.get(key)));
      }
    return out;
  }

  private trainedDates = () => [...new Set(this.sessions.map((s) => s.date))].sort();

  private stats(from: string, to: string) {
    const sessions = this.sessions.filter((s) => between(s.date, from, to));
    const sets = sessions.flatMap((s) =>
      s.exercises
        .filter((e) => e.kind === 'strength')
        .flatMap((e) => e.sets.filter((x) => x.done && x.reps)),
    );
    const body =
      this.withTrend()
        .filter((m) => m.trendKg !== null)
        .at(-1)?.trendKg ?? 70;
    return {
      days: new Set(sessions.map((s) => s.date)).size,
      sets: sets.length,
      volumeKg: Math.round(sets.reduce((n, x) => n + (x.weightKg || body) * (x.reps ?? 0), 0)),
    };
  }

  private compliance(from: string, to: string): number | null {
    const trained = new Set(this.trainedDates());
    let done = 0;
    let planned = 0;
    for (let w = monday(from); w <= to; w = shiftIso(w, 7)) {
      const days = PLAN_DAYS.map((d) => shiftIso(w, d - 1)).filter((d) => between(d, from, to));
      planned += days.length;
      done += Math.min(
        days.length,
        [...trained].filter((d) => between(d, w, shiftIso(w, 6))).length,
      );
    }
    return planned ? Math.round((done / planned) * 100) : null;
  }

  /** Semanas seguidas con los 3 días del plan; la actual suma si ya se cumplió */
  private weekStreak(): { current: number; best: number } {
    const trained = this.trainedDates();
    const thisWeek = monday(this.user.today);
    let run = 0;
    let best = 0;
    for (let w = monday(trained[0] ?? thisWeek); w <= thisWeek; w = shiftIso(w, 7)) {
      const met = trained.filter((d) => between(d, w, shiftIso(w, 6))).length >= PLAN_DAYS.length;
      if (w === thisWeek) run += met ? 1 : 0;
      else run = met ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return { current: run, best };
  }

  private dayStreak(): { current: number; best: number } {
    const set = new Set(this.days.map((d) => d.date));
    let current = 0;
    for (
      let d = set.has(this.user.today) ? this.user.today : shiftIso(this.user.today, -1);
      set.has(d);
      d = shiftIso(d, -1)
    )
      current++;
    let best = 0;
    let run = 0;
    let prev = '';
    for (const d of [...set].sort()) {
      run = prev && shiftIso(prev, 1) === d ? run + 1 : 1;
      best = Math.max(best, run);
      prev = d;
    }
    return { current, best };
  }

  private average(from: string, to: string): Nutrients | null {
    const days = this.days.filter((d) => between(d.date, from, to));
    if (!days.length) return null;
    const avg = (k: keyof Nutrients) => r1(days.reduce((n, d) => n + (d[k] ?? 0), 0) / days.length);
    return {
      kcal: Math.round(avg('kcal')),
      protein: avg('protein'),
      carbs: avg('carbs'),
      fat: avg('fat'),
      fiber: avg('fiber'),
      sugar: avg('sugar'),
      sodium: avg('sodium'),
    };
  }

  private change(
    from: string,
    to: string,
    value: (m: Measurement) => number | null,
  ): number | null {
    const known = this.withTrend().filter((m) => value(m) !== null && m.date <= to);
    const start = known.filter((m) => m.date < from).at(-1) ?? known.find((m) => m.date >= from);
    const end = known.filter((m) => m.date >= from).at(-1);
    return start && end && start !== end ? r1(value(end)! - value(start)!) : null;
  }

  overview(range: ProgressRange): ProgressView {
    const today = this.user.today;
    const p = this.period(range);
    const prev = p.prev;
    const now = this.stats(p.from, today);
    const before = prev ? this.stats(prev.from, prev.to) : null;
    const hits = this.records();
    const inPeriod = hits.filter((h) => between(h.date, p.from, today));
    const bySets = new Map<string, { sets: number; sessions: Set<string> }>();
    for (const s of this.sessions.filter((x) => between(x.date, p.from, today)))
      for (const e of s.exercises) {
        const k = bySets.get(e.exerciseId) ?? { sets: 0, sessions: new Set<string>() };
        k.sets += e.sets.filter((x) => x.done && x.reps).length;
        k.sessions.add(s.id);
        bySets.set(e.exerciseId, k);
      }
    const weeks: ProgressView['training']['weeks'] = [];
    for (let w = p.from; w <= today; w = shiftIso(w, 7)) {
      const st = this.stats(w, shiftIso(w, 6));
      weeks.push({ week: w, days: st.days, sets: st.sets, volumeKg: st.volumeKg });
    }
    const thisMonday = monday(today);
    const calendarFrom = shiftIso(thisMonday, -7 * 52);
    const water = this.days.filter((d) => between(d.date, p.from, today));
    const unseen = this.achievements.filter((a) => !a.seen);
    const goal = this.me().plan?.energy?.target ?? null;
    return {
      today,
      range,
      from: p.from,
      to: today,
      weeks: p.weeks,
      prev,
      habits: this.user.habits !== null,
      units: this.profile.units,
      body: {
        points: this.withTrend()
          .filter((m) => m.weightKg !== null && between(m.date, p.from, today))
          .map((m) => ({ date: m.date, weightKg: m.weightKg!, trendKg: m.trendKg! })),
        targetKg: this.profile.targetWeightKg,
        weightChange: this.change(p.from, today, (m) => m.trendKg),
        prevWeightChange: prev ? this.change(prev.from, prev.to, (m) => m.trendKg) : null,
        waistChange: this.change(p.from, today, (m) => m.waistCm),
        prevWaistChange: prev ? this.change(prev.from, prev.to, (m) => m.waistCm) : null,
        fatChange: this.change(p.from, today, (m) => m.bodyFatPct ?? m.estimatedFatPct),
      },
      training: {
        plannedDays: PLAN_DAYS.length,
        compliance: { pct: this.compliance(p.from, today), done: now.days, planned: 0 },
        prevCompliance: prev ? this.compliance(prev.from, prev.to) : null,
        streak: this.weekStreak(),
        trainedDays: now.days,
        prevTrainedDays: before?.days ?? null,
        sets: now.sets,
        prevSets: before?.sets ?? null,
        volumeKg: now.volumeKg,
        prevVolumeKg: before?.volumeKg ?? null,
        cardioMinutes: 0,
        prevCardioMinutes: prev ? 0 : null,
        weeks,
        records: {
          count: inPeriod.length,
          prevCount: prev ? hits.filter((h) => between(h.date, prev.from, prev.to)).length : null,
          latest: inPeriod.slice(-8).reverse(),
        },
        doneSets: [...bySets].map(([exerciseId, v]) => ({
          source: 'drawn' as const,
          exerciseId,
          sets: v.sets,
        })),
        exercises: [...bySets]
          .map(([id, v]) => ({ key: `drawn:${id}`, sessions: v.sessions.size }))
          .sort((a, b) => b.sessions - a.sessions),
      },
      nutrition: {
        target: goal
          ? { kcal: goal.kcal, protein: goal.proteinG, carbs: goal.carbsG, fat: goal.fatG }
          : null,
        daysLogged: water.length,
        prevDaysLogged: prev
          ? this.days.filter((d) => between(d.date, prev.from, prev.to)).length
          : null,
        average: this.average(p.from, today),
        prevAverage: prev ? this.average(prev.from, prev.to) : null,
        water: {
          goal: WATER_GOAL,
          avgMl: water.length
            ? Math.round(water.reduce((n, d) => n + d.waterMl, 0) / water.length)
            : null,
          daysMet: water.filter((d) => d.waterMl >= WATER_GOAL).length,
        },
        streak: this.dayStreak(),
      },
      thisWeek: {
        from: thisMonday,
        trainedDays: this.sessions.filter((s) => between(s.date, thisMonday, today)).length,
        plannedDays: PLAN_DAYS.length,
        records: hits.filter((h) => between(h.date, thisMonday, today)).length,
        daysLogged: this.days.filter((d) => between(d.date, thisMonday, today)).length,
        avgKcal: this.average(thisMonday, today)?.kcal ?? null,
        waterDaysMet: this.days.filter(
          (d) => between(d.date, thisMonday, today) && d.waterMl >= WATER_GOAL,
        ).length,
      },
      calendar: {
        from: calendarFrom,
        trained: this.sessions.map((s) => ({ date: s.date, sessionId: s.id })),
        logged: this.days.map((d) => d.date),
      },
      celebrate: unseen[0] ? { latest: unseen[0], more: unseen.length - 1 } : null,
    };
  }

  curve(key: string, range: ProgressRange): CurvePoint[] {
    const from = this.period(range).from;
    const id = key.replace(/^drawn:/, '');
    return this.sessions
      .filter((s) => s.date >= from)
      .flatMap((s) => {
        const e = s.exercises.find((x) => x.exerciseId === id);
        if (!e) return [];
        const b = bestOf(e.sets);
        return [
          { date: s.date, sessionId: s.id, weightKg: b.weightKg, e1rm: b.e1rm, reps: b.reps },
        ];
      });
  }

  private markSeen(): PracticeResponse {
    this.achievements = this.achievements.map((a) => ({ ...a, seen: true }));
    this.emit('achievements.seen');
    return { status: 204, body: null };
  }

  // ---------- Tu grupo (de ejemplo) ----------

  private readonly sample = {
    id: 'practice-sam',
    nickname: 'Sam',
    avatarUrl: null,
    avatarPreset: null,
  };

  private group(): GroupRow[] {
    return [
      {
        person: this.sample,
        level: 'progress',
        streak: 3,
        compliance: 92,
        trainedDays: 11,
        loggedDays: 14,
        direction: 'down',
        weightChange: null,
      },
    ];
  }

  private groupAchievements(): Achievement[] {
    return [
      {
        key: 'streak4:sam',
        kind: 'streak',
        date: shiftIso(this.user.today, -2),
        data: { weeks: 4 },
        person: { id: this.sample.id, nickname: this.sample.nickname },
      },
    ];
  }

  private challenges(): ChallengeList {
    const t = this.user.today;
    const start = monday(t);
    const mine = this.joined ? this.sessions.filter((s) => s.date >= start).length : 0;
    return {
      today: t,
      canManage: false,
      challenges: [
        {
          id: 'practice-challenge',
          title: this.user.locale === 'en' ? 'Active week' : 'Semana activa',
          metric: 'training_days',
          target: 8,
          startsOn: start,
          endsOn: shiftIso(start, 6),
          status: 'active',
          total: 3 + mine,
          done: 3 + mine >= 8,
          joined: this.joined,
          people: [
            { ...this.sample, joined: true, amount: 3 },
            {
              id: this.user.id,
              nickname: this.user.nickname,
              avatarUrl: null,
              avatarPreset: null,
              joined: this.joined,
              amount: mine,
            },
          ],
        },
      ],
    };
  }

  private join(joined: boolean): PracticeResponse {
    this.joined = joined;
    return ok(this.challenges());
  }
}
