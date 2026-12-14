import { buildSheets, toCsv } from './progress-export';
import type { ExportData } from './progress.service';

const data: ExportData = {
  from: '2026-11-16',
  to: '2026-12-08',
  units: 'imperial',
  measurements: [
    {
      date: '2026-12-01',
      weightKg: 80,
      trendKg: 80,
      bodyFatPct: null,
      estimatedFatPct: null,
      waistCm: 90,
      neckCm: null,
      hipCm: null,
      armCm: null,
      thighCm: null,
      note: 'Después de "correr"',
    },
  ],
  sessions: [
    {
      date: '2026-12-02',
      routine: null,
      status: 'done',
      minutes: 45,
      kcal: 300,
      loggedLater: false,
    },
  ],
  sets: [
    {
      date: '2026-12-02',
      routine: null,
      source: 'drawn',
      exerciseId: 'bench_press',
      kind: 'cardio',
      n: 1,
      done: true,
      weightKg: null,
      reps: null,
      seconds: null,
      effort: null,
      minutes: 20,
      distanceKm: 3.218688,
    },
  ],
  meals: [
    {
      date: '2026-12-02',
      meal: 'Cena',
      name: 'Sopa',
      amount: 1.5,
      unit: 'serving',
      label: null,
      kcal: 400.4,
      protein: 20,
      carbs: 40,
      fat: 10,
      fiber: null,
      sugar: null,
      sodium: null,
    },
  ],
  days: [
    {
      date: '2026-12-02',
      waterMl: 1500,
      closed: true,
      kcal: 400.4,
      protein: 20,
      carbs: 40,
      fat: 10,
    },
  ],
};

describe('exportar progreso', () => {
  it('hojas en las unidades de la persona, sin resumen si no hay vista', () => {
    const sheets = buildSheets(data, null, 'es', (_s, id) => `ej:${id}`);
    expect(sheets.map((s) => s.name)).toEqual([
      'Medidas',
      'Entrenamientos',
      'Series',
      'Comidas',
      'Agua y días',
    ]);
    expect(sheets[0]!.rows[0]![1]).toBe('Peso (lb)');
    expect(sheets[0]!.rows[1]!.slice(0, 2)).toEqual(['2026-12-01', 176.4]);
    expect(sheets[0]!.rows[1]![5]).toBe(35.4); // 90 cm en pulgadas
    expect(sheets[1]!.rows[1]).toEqual(['2026-12-02', 'Libre', 'Completo', 45, 300, 'No']);
    expect(sheets[2]!.rows[1]!.slice(2, 4)).toEqual(['ej:bench_press', 'Cardio']);
    expect(sheets[2]!.rows[0]![8]).toBe('Segundos');
    expect(sheets[2]!.rows[1]![11]).toBe(2); // 3,22 km = 2 mi
    expect(sheets[3]!.rows[1]!.slice(1, 6)).toEqual(['Cena', 'Sopa', 1.5, 'porción', 400]);
    expect(sheets[4]!.rows[1]!.slice(0, 4)).toEqual(['2026-12-02', 1500, 'Sí', 400]);
  });

  it('CSV con ; y coma decimal en español, comillas cuando hace falta y BOM', () => {
    const [body] = buildSheets(data, null, 'es', () => '');
    const csv = toCsv(body!, 'es');
    expect(csv.startsWith('﻿Fecha;Peso (lb);')).toBe(true);
    expect(csv).toContain('2026-12-01;176,4;176,4;;;35,4;;;;;"Después de ""correr"""\r\n');
    expect(toCsv(buildSheets(data, null, 'en', () => '')[0]!, 'en')).toContain(
      '2026-12-01,176.4,176.4',
    );
  });
});
