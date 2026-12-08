import {
  achievementText,
  calendarWeeks,
  direction,
  kcalStatus,
  pctChange,
  weeklySets,
  weeksElapsed,
} from './progress-logic';

describe('dashboard de progreso', () => {
  it('dirección con umbral de estable', () => {
    expect(direction(-0.8, 0.3)).toBe('down');
    expect(direction(0.2, 0.3)).toBe('steady');
    expect(direction(1, 0.5)).toBe('up');
  });

  it('cambio en % contra el período anterior (sin anterior o en 0, nada)', () => {
    expect(pctChange(110, 100)).toBe(10);
    expect(pctChange(50, 100)).toBe(-50);
    expect(pctChange(10, 0)).toBeNull();
    expect(pctChange(10, null)).toBeNull();
  });

  it('calorías promedio contra la meta con un margen del 10 %', () => {
    expect(kcalStatus(1700, 2000)).toBe('under');
    expect(kcalStatus(2100, 2000)).toBe('on');
    expect(kcalStatus(2300, 2000)).toBe('over');
  });

  it('series por semana con la semana en curso a medias', () => {
    // Lunes 16 de noviembre al miércoles 9 de diciembre: 3 semanas y 3 días
    expect(weeksElapsed('2026-11-16', '2026-12-09')).toBeCloseTo(24 / 7);
    expect(weeklySets({ chest: 24, lats: 7 }, 24 / 7)).toEqual({ chest: 7, lats: 2 });
  });

  it('calendario: una columna por semana, con la sesión del día y los días por venir', () => {
    const weeks = calendarWeeks(
      '2026-11-30',
      '2026-12-09',
      [{ date: '2026-12-01', sessionId: 's1' }],
      ['2026-12-01', '2026-12-08'],
    );
    expect(weeks).toHaveLength(2);
    expect(weeks[0]![1]).toEqual({
      date: '2026-12-01',
      sessionId: 's1',
      logged: true,
      future: false,
    });
    expect(weeks[1]![1]).toEqual({
      date: '2026-12-08',
      sessionId: null,
      logged: true,
      future: false,
    });
    expect(weeks[1]![3]!.future).toBe(true);
  });
});

describe('logros', () => {
  const t = (key: string, p: Record<string, string | number> = {}) =>
    `${key}|${Object.entries(p)
      .map(([k, v]) => `${k}=${v}`)
      .join(',')}`;
  it('texto con ícono y, si es de otra persona, con su apodo', () => {
    expect(achievementText({ kind: 'streak', data: { weeks: 8 } }, t, 'es')).toEqual({
      icon: '🔥',
      text: 'wellness.achievements.kinds.streak|n=8,exercise=,title=',
    });
    const r = achievementText(
      {
        kind: 'record',
        data: { exercise: { es: 'Sentadilla', en: 'Squat' } },
        person: { nickname: 'Beto' },
      },
      t,
      'en',
    );
    expect(r.icon).toBe('🏆');
    expect(r.text).toBe(
      'wellness.achievements.of|who=Beto,text=wellness.achievements.kinds.record|n=0,exercise=Squat,title=',
    );
  });
});
