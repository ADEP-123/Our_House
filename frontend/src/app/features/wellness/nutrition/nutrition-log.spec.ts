import { DayView, LogEntry, toItem, withEntries } from './nutrition-log.service';

const entry = (over: Partial<LogEntry>): LogEntry => ({
  id: 'e1',
  date: '2026-12-02',
  meal: 'lunch',
  kind: 'food',
  ref: 'generic:20045',
  name: 'Arroz',
  amount: 100,
  unit: 'g',
  label: null,
  kcal: 130,
  protein: 2.7,
  carbs: 28.2,
  fat: 0.3,
  fiber: 0.4,
  sugar: null,
  sodium: 1,
  ...over,
});

describe('registro del día', () => {
  it('al agregar o quitar entradas se recalculan los totales (lo opcional queda null si nada lo trae)', () => {
    const day = { entries: [], totals: null } as unknown as DayView;
    const next = withEntries(day, [
      entry({}),
      entry({
        id: 'e2',
        kind: 'quick',
        ref: null,
        amount: null,
        unit: null,
        kcal: 700,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: null,
        sodium: null,
      }),
    ]);
    expect(next.totals).toEqual({
      kcal: 830,
      protein: 2.7,
      carbs: 28.2,
      fat: 0.3,
      fiber: 0.4,
      sugar: null,
      sodium: 1,
    });
    expect(withEntries(next, []).totals.kcal).toBe(0);
  });

  it('una entrada se guarda como comida sin id, fecha ni comida', () => {
    const item = toItem(entry({}));
    expect(item).not.toHaveProperty('id');
    expect(item).not.toHaveProperty('date');
    expect(item).not.toHaveProperty('meal');
    expect(item).toMatchObject({ name: 'Arroz', kcal: 130 });
  });
});
