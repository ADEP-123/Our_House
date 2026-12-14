import type { Units } from '../wellness.models';
import { lengthIn, lengthUnit, weightIn, weightUnit } from '../units';
import type { ExportData, ProgressView } from './progress.service';

/** Una celda: texto, número o vacía (las fechas van como texto AAAA-MM-DD) */
export type ExportCell = string | number | null;

export interface ExportSheet {
  name: string;
  /** Columnas que son fechas (para darles formato de fecha en Excel) */
  dates: number[];
  rows: ExportCell[][];
}

type Locale = 'es' | 'en';
const KM_PER_MI = 1.609344;
const r1 = (n: number) => Math.round(n * 10) / 10;

const TEXT = {
  es: {
    sheets: {
      summary: 'Resumen',
      body: 'Medidas',
      sessions: 'Entrenamientos',
      sets: 'Series',
      meals: 'Comidas',
      days: 'Agua y días',
    },
    summary: ['Dato', 'Este período', 'Período anterior'],
    period: 'Período',
    labels: {
      weight: 'Cambio de peso (tendencia)',
      waist: 'Cambio de cintura',
      compliance: 'Cumplimiento del plan (%)',
      streak: 'Racha actual (semanas)',
      days: 'Días entrenados',
      volume: 'Volumen levantado',
      sets: 'Series de fuerza',
      cardio: 'Cardio (min)',
      records: 'Récords',
      logged: 'Días anotados',
      kcal: 'Calorías por día (promedio)',
      protein: 'Proteína por día (g)',
      water: 'Agua por día (L)',
    },
    body: (w: string, l: string) => [
      'Fecha',
      `Peso (${w})`,
      `Tendencia (${w})`,
      '% de grasa',
      '% de grasa estimado',
      `Cintura (${l})`,
      `Cuello (${l})`,
      `Cadera (${l})`,
      `Brazo (${l})`,
      `Pierna (${l})`,
      'Nota',
    ],
    sessions: ['Fecha', 'Rutina', 'Estado', 'Minutos', 'kcal', 'Registrado después'],
    sets: (w: string, d: string) => [
      'Fecha',
      'Rutina',
      'Ejercicio',
      'Tipo',
      'Serie',
      'Hecha',
      `Peso (${w})`,
      'Repeticiones',
      'Segundos',
      'Esfuerzo (1-3)',
      'Minutos',
      `Distancia (${d})`,
    ],
    meals: [
      'Fecha',
      'Comida',
      'Alimento',
      'Cantidad',
      'Unidad',
      'kcal',
      'Proteína (g)',
      'Carbohidratos (g)',
      'Grasa (g)',
      'Fibra (g)',
      'Azúcar (g)',
      'Sodio (mg)',
    ],
    days: [
      'Fecha',
      'Agua (ml)',
      'Terminé por hoy',
      'kcal',
      'Proteína (g)',
      'Carbohidratos (g)',
      'Grasa (g)',
    ],
    status: { done: 'Completo', partial: 'Incompleto' },
    kind: { strength: 'Fuerza', cardio: 'Cardio' },
    unit: { g: 'g', ml: 'ml', serving: 'porción' } as Record<string, string>,
    yes: 'Sí',
    no: 'No',
    free: 'Libre',
  },
  en: {
    sheets: {
      summary: 'Summary',
      body: 'Measurements',
      sessions: 'Workouts',
      sets: 'Sets',
      meals: 'Meals',
      days: 'Water and days',
    },
    summary: ['Item', 'This period', 'Previous period'],
    period: 'Period',
    labels: {
      weight: 'Weight change (trend)',
      waist: 'Waist change',
      compliance: 'Plan completion (%)',
      streak: 'Current streak (weeks)',
      days: 'Days trained',
      volume: 'Volume lifted',
      sets: 'Strength sets',
      cardio: 'Cardio (min)',
      records: 'Records',
      logged: 'Days logged',
      kcal: 'Calories a day (average)',
      protein: 'Protein a day (g)',
      water: 'Water a day (L)',
    },
    body: (w: string, l: string) => [
      'Date',
      `Weight (${w})`,
      `Trend (${w})`,
      'Body fat %',
      'Estimated body fat %',
      `Waist (${l})`,
      `Neck (${l})`,
      `Hip (${l})`,
      `Arm (${l})`,
      `Thigh (${l})`,
      'Note',
    ],
    sessions: ['Date', 'Routine', 'Status', 'Minutes', 'kcal', 'Logged later'],
    sets: (w: string, d: string) => [
      'Date',
      'Routine',
      'Exercise',
      'Type',
      'Set',
      'Done',
      `Weight (${w})`,
      'Reps',
      'Seconds',
      'Effort (1-3)',
      'Minutes',
      `Distance (${d})`,
    ],
    meals: [
      'Date',
      'Meal',
      'Food',
      'Amount',
      'Unit',
      'kcal',
      'Protein (g)',
      'Carbs (g)',
      'Fat (g)',
      'Fiber (g)',
      'Sugar (g)',
      'Sodium (mg)',
    ],
    days: ['Date', 'Water (ml)', 'Done for today', 'kcal', 'Protein (g)', 'Carbs (g)', 'Fat (g)'],
    status: { done: 'Complete', partial: 'Incomplete' },
    kind: { strength: 'Strength', cardio: 'Cardio' },
    unit: { g: 'g', ml: 'ml', serving: 'serving' } as Record<string, string>,
    yes: 'Yes',
    no: 'No',
    free: 'Free',
  },
};

/**
 * Hojas del archivo de Progreso: Resumen (las cifras de la pestaña), Medidas, Entrenamientos, Series, Comidas y
 * Agua y días, en las unidades de la persona. Las mismas hojas sirven para el Excel y para los CSV.
 */
export function buildSheets(
  data: ExportData,
  view: ProgressView | null,
  locale: string,
  exerciseName: (source: string, id: string) => string,
): ExportSheet[] {
  const l: Locale = locale === 'en' ? 'en' : 'es';
  const t = TEXT[l];
  const units: Units = data.units ?? (l === 'en' ? 'imperial' : 'metric');
  const w = weightUnit(units);
  const len = lengthUnit(units);
  const dist = units === 'imperial' ? 'mi' : 'km';
  const kg = (n: number | null) => (n === null ? null : r1(weightIn(n, units)));
  const cm = (n: number | null) => (n === null ? null : r1(lengthIn(n, units)));
  const yesNo = (b: boolean) => (b ? t.yes : t.no);

  const sheets: ExportSheet[] = [];
  if (view) {
    const tr = view.training;
    const n = view.nutrition;
    const row = (label: string, now: ExportCell, prev: ExportCell = null): ExportCell[] => [
      label,
      now,
      view.prev ? prev : null,
    ];
    sheets.push({
      name: t.sheets.summary,
      dates: [],
      rows: [
        t.summary,
        [
          t.period,
          `${view.from} – ${view.to}`,
          view.prev ? `${view.prev.from} – ${view.prev.to}` : null,
        ],
        row(
          `${t.labels.weight} (${w})`,
          kg(view.body.weightChange),
          kg(view.body.prevWeightChange),
        ),
        row(`${t.labels.waist} (${len})`, cm(view.body.waistChange), cm(view.body.prevWaistChange)),
        row(t.labels.compliance, tr.compliance.pct, tr.prevCompliance),
        row(t.labels.streak, tr.streak.current),
        row(t.labels.days, tr.trainedDays, tr.prevTrainedDays),
        row(`${t.labels.volume} (${w})`, kg(tr.volumeKg), kg(tr.prevVolumeKg)),
        row(t.labels.sets, tr.sets, tr.prevSets),
        row(t.labels.cardio, tr.cardioMinutes, tr.prevCardioMinutes),
        row(t.labels.records, tr.records.count, tr.records.prevCount),
        row(t.labels.logged, n.daysLogged, n.prevDaysLogged),
        row(
          t.labels.kcal,
          n.average ? Math.round(n.average.kcal) : null,
          n.prevAverage ? Math.round(n.prevAverage.kcal) : null,
        ),
        row(
          t.labels.protein,
          n.average ? r1(n.average.protein) : null,
          n.prevAverage ? r1(n.prevAverage.protein) : null,
        ),
        row(t.labels.water, n.water.avgMl === null ? null : r1(n.water.avgMl / 1000)),
      ],
    });
  }
  sheets.push(
    {
      name: t.sheets.body,
      dates: [0],
      rows: [
        t.body(w, len),
        ...data.measurements.map((m) => [
          m.date,
          kg(m.weightKg),
          kg(m.trendKg),
          m.bodyFatPct,
          m.estimatedFatPct === null ? null : r1(m.estimatedFatPct),
          cm(m.waistCm),
          cm(m.neckCm),
          cm(m.hipCm),
          cm(m.armCm),
          cm(m.thighCm),
          m.note,
        ]),
      ],
    },
    {
      name: t.sheets.sessions,
      dates: [0],
      rows: [
        t.sessions,
        ...data.sessions.map((s) => [
          s.date,
          s.routine ?? t.free,
          t.status[s.status],
          s.minutes,
          s.kcal,
          yesNo(s.loggedLater),
        ]),
      ],
    },
    {
      name: t.sheets.sets,
      dates: [0],
      rows: [
        t.sets(w, dist),
        ...data.sets.map((s) => [
          s.date,
          s.routine ?? t.free,
          exerciseName(s.source, s.exerciseId),
          t.kind[s.kind],
          s.n,
          yesNo(s.done),
          kg(s.weightKg),
          s.reps,
          s.seconds,
          s.effort,
          s.minutes,
          s.distanceKm === null
            ? null
            : units === 'imperial'
              ? r1(s.distanceKm / KM_PER_MI)
              : s.distanceKm,
        ]),
      ],
    },
    {
      name: t.sheets.meals,
      dates: [0],
      rows: [
        t.meals,
        ...data.meals.map((m) => [
          m.date,
          m.meal,
          m.name,
          m.amount,
          m.unit ? (t.unit[m.unit] ?? m.unit) : null,
          Math.round(m.kcal),
          m.protein,
          m.carbs,
          m.fat,
          m.fiber,
          m.sugar,
          m.sodium,
        ]),
      ],
    },
    {
      name: t.sheets.days,
      dates: [0],
      rows: [
        t.days,
        ...data.days.map((d) => [
          d.date,
          d.waterMl,
          yesNo(d.closed),
          d.kcal === null ? null : Math.round(d.kcal),
          d.protein === null ? null : r1(d.protein),
          d.carbs === null ? null : r1(d.carbs),
          d.fat === null ? null : r1(d.fat),
        ]),
      ],
    },
  );
  return sheets;
}

/** CSV de una hoja: con ; y coma decimal en español, con , y punto en inglés (como Finanzas) */
export function toCsv(sheet: ExportSheet, locale: string): string {
  const es = locale !== 'en';
  const sep = es ? ';' : ',';
  const quote = (v: string) => (/[";,\n\r\t]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const cell = (v: ExportCell) =>
    v === null
      ? ''
      : typeof v === 'number'
        ? es
          ? String(v).replace('.', ',')
          : String(v)
        : quote(v);
  return `﻿${sheet.rows.map((r) => r.map(cell).join(sep)).join('\r\n')}\r\n`;
}
