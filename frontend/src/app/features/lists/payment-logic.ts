const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Cuentas de la ventana "Registrar pago": lo de los artículos elegidos (los que tienen precio con su
 * monto; los demás con el precio escrito, si lo hay), los adicionales, la suma, el total (el escrito o la
 * suma) y la diferencia, que no se reparte entre los artículos: queda como adicional.
 */
export function paymentSums(
  chosen: ReadonlyMap<string, string>,
  priced: ReadonlyMap<string, number>,
  extras: { amount: string }[],
  totalText: string,
  parse: (text: string) => number | null,
): { itemsSum: number; extrasSum: number; sum: number; total: number | null; difference: number } {
  let items = 0;
  for (const [id, price] of chosen)
    items += priced.get(id) ?? (price.trim() ? (parse(price) ?? 0) : 0);
  const itemsSum = r2(items);
  const extrasSum = r2(extras.reduce((s, e) => s + (parse(e.amount) ?? 0), 0));
  const sum = r2(itemsSum + extrasSum);
  const total = totalText.trim() ? parse(totalText) : sum;
  return { itemsSum, extrasSum, sum, total, difference: total === null ? 0 : r2(total - sum) };
}
