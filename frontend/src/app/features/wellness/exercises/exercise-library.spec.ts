import { TestBed } from '@angular/core/testing';
import {
  ExerciseLibraryService,
  LibraryData,
  LibraryExercise,
  libraryPhoto,
} from './exercise-library.service';

const EX: LibraryExercise = {
  id: 'Barbell_Deadlift',
  name: { es: 'Peso muerto con barra', en: 'Barbell Deadlift' },
  primary: ['lower_back'],
  secondary: ['glutes', 'hamstrings'],
  equipment: ['barbell'],
  category: 'strength',
  level: 'intermediate',
  photos: 2,
  es: true,
  part: 1,
};
const DATA: LibraryData = { imageBase: 'https://img.test/exercises/', exercises: [EX] };

function reply(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 503, json: async () => body } as Response;
}

describe('biblioteca de ejercicios', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;
  let service: ExerciseLibraryService;

  beforeEach(() => {
    fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    service = TestBed.inject(ExerciseLibraryService);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('arma la dirección de las fotos y no inventa las que no hay', () => {
    expect(libraryPhoto(DATA.imageBase, EX, 0)).toBe(
      'https://img.test/exercises/Barbell_Deadlift/0.jpg',
    );
    expect(libraryPhoto(DATA.imageBase, EX, 1)).toBe(
      'https://img.test/exercises/Barbell_Deadlift/1.jpg',
    );
    expect(libraryPhoto(DATA.imageBase, { ...EX, photos: 0 }, 0)).toBeNull();
  });

  it('carga la lista una sola vez y las instrucciones por partes', async () => {
    fetchSpy.mockImplementation(async (url: string) =>
      url === '/data/exercise-library.json'
        ? reply(DATA)
        : reply({ Barbell_Deadlift: { en: ['Stand'], es: ['Párate'] } }),
    );
    await service.load();
    expect(await service.byId('Barbell_Deadlift')).toEqual(EX);
    expect(await service.byId('Nope')).toBeNull();
    expect(await service.steps(EX)).toEqual({ en: ['Stand'], es: ['Párate'] });
    await service.steps(EX);
    expect(fetchSpy.mock.calls.map((c) => c[0])).toEqual([
      '/data/exercise-library.json',
      '/data/exercise-library-steps-1.json',
    ]);
  });

  it('si falla (sin conexión), el siguiente intento vuelve a pedirla', async () => {
    fetchSpy.mockResolvedValueOnce(reply(null, false)).mockResolvedValueOnce(reply(DATA));
    await expect(service.load()).rejects.toThrow();
    await expect(service.load()).resolves.toEqual(DATA);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
