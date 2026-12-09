import { foodEntry, genericEntry, type Food } from './foods.service';
import { fromOff } from './off';

describe('Open Food Facts y alimentos', () => {
  it('convierte un producto: kJ a kcal, sodio a mg, líquido, porción, Nutri-Score y NOVA', () => {
    const c = fromOff(
      {
        code: '0049000028911',
        product_name: 'Coca-Cola',
        product_name_es: '',
        brands: 'Coca-Cola, The Coca-Cola Company',
        quantity: '355 ml',
        serving_size: '1 can (355 ml)',
        serving_quantity: '355',
        nutriments: {
          energy_100g: 180,
          proteins_100g: 0,
          carbohydrates_100g: 10.6,
          fat_100g: 0,
          sugars_100g: 10.6,
          sodium_100g: 0.0127,
        },
        nutriscore_grade: 'e',
        nova_group: 4,
      },
      'es',
    );
    expect(c).toEqual({
      source: 'off',
      sourceRef: '0049000028911',
      name: 'Coca-Cola',
      brand: 'Coca-Cola',
      basis: 'ml',
      kcal: 43,
      protein: 0,
      carbs: 10.6,
      fat: 0,
      fiber: null,
      sugar: 10.6,
      sodium: 13,
      portions: [{ name: '1 can (355 ml)', g: 355 }],
      barcode: '0049000028911',
      nutriscore: 'e',
      nova: 4,
      incomplete: false,
    });
    // Sin grasa ni proteína: hay que completarlo
    expect(
      fromOff({ code: '123456', product_name: 'X', nutriments: { 'energy-kcal_100g': 100 } }, 'en')
        ?.incomplete,
    ).toBe(true);
    expect(fromOff({ product_name: 'Sin código' }, 'es')).toBeNull();
  });

  it('entradas de la lista: busca en los dos idiomas sin tildes y la referencia de favoritos', () => {
    const g = genericEntry(
      {
        id: '09003',
        group: 'fruit',
        name: { es: 'Manzana', en: 'Apple' },
        kcal: 52,
        protein: 0.3,
        carbs: 13.8,
        fat: 0.2,
        fiber: 2.4,
        sugar: 10.4,
        sodium: 1,
        portions: [{ name: { es: 'unidad mediana', en: 'medium' }, g: 182 }],
      },
      'en',
    );
    expect(g).toMatchObject({
      ref: 'generic:09003',
      name: 'Apple',
      portions: [{ name: '1 medium', g: 182 }],
    });
    expect(g.search).toBe('manzana apple');
    const f = foodEntry({ id: 'abc', name: 'Café con leché', brand: 'Juan Valdez' } as Food);
    expect(f).toMatchObject({ ref: 'food:abc', group: null });
    expect(f.search).toBe('cafe con leche juan valdez');
  });
});
