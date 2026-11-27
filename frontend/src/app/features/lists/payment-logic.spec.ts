import { parseAmount } from '../finance/movement-logic';
import { paymentSums } from './payment-logic';

const parse = (t: string) => parseAmount(t, 'es');

describe('cuentas del pago', () => {
  const priced = new Map([
    ['leche', 2.75],
    ['pan', 2],
  ]);

  it('suma los elegidos, con precio escrito para los que no tienen, y los adicionales', () => {
    const chosen = new Map([
      ['leche', ''],
      ['arroz', '3,5'],
      ['huevos', ''],
    ]);
    expect(paymentSums(chosen, priced, [{ amount: '1,25' }], '', parse)).toEqual({
      itemsSum: 6.25,
      extrasSum: 1.25,
      sum: 7.5,
      total: 7.5,
      difference: 0,
    });
  });

  it('el total del recibo deja la diferencia aparte, también si es menor (descuento)', () => {
    const chosen = new Map([['pan', '']]);
    expect(paymentSums(chosen, priced, [], '2.380', parse)).toMatchObject({
      total: 2380,
      difference: 2378,
    });
    expect(paymentSums(chosen, priced, [], '1,5', parse)).toMatchObject({
      total: 1.5,
      difference: -0.5,
    });
    expect(paymentSums(chosen, priced, [], 'abc', parse)).toMatchObject({
      total: null,
      difference: 0,
    });
  });
});
