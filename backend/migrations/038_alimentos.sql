-- Bienestar (fase 12): alimentos propios y favoritos. Los genéricos (USDA SR28) viven en el código
-- (src/lib/generic-foods.ts y frontend/public/data/generic-foods.json).

CREATE TABLE foods (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  brand       text CHECK (char_length(brand) <= 60),
  -- Los valores son por 100 g o por 100 ml (líquidos)
  basis       text NOT NULL DEFAULT 'g' CHECK (basis IN ('g', 'ml')),
  kcal        numeric(5, 1) NOT NULL CHECK (kcal BETWEEN 0 AND 900),
  protein     numeric(4, 1) NOT NULL CHECK (protein BETWEEN 0 AND 100),
  carbs       numeric(4, 1) NOT NULL CHECK (carbs BETWEEN 0 AND 100),
  fat         numeric(4, 1) NOT NULL CHECK (fat BETWEEN 0 AND 100),
  fiber       numeric(4, 1) CHECK (fiber BETWEEN 0 AND 100),
  sugar       numeric(4, 1) CHECK (sugar BETWEEN 0 AND 100),
  -- mg
  sodium      numeric(6, 0) CHECK (sodium BETWEEN 0 AND 40000),
  -- [{ name, g }]: porciones con nombre (máximo 10, las valida la API)
  portions    jsonb NOT NULL DEFAULT '[]',
  -- De dónde salió: a mano, USDA (source_ref = fdcId) u Open Food Facts (source_ref = código de barras)
  source      text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'usda', 'off')),
  source_ref  text,
  barcode     text CHECK (barcode ~ '^[0-9]{6,14}$'),
  nutriscore  text CHECK (nutriscore IN ('a', 'b', 'c', 'd', 'e')),
  nova        smallint CHECK (nova BETWEEN 1 AND 4),
  -- true: lo ven las personas de mis grupos
  shared      boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX foods_owner_idx ON foods (owner_id);
-- Elegir otra vez el mismo de USDA u Open Food Facts devuelve el que ya tengo
CREATE UNIQUE INDEX foods_source_idx ON foods (owner_id, source, source_ref) WHERE source_ref IS NOT NULL;

-- Favoritos: ref = 'generic:<ndb>' o 'food:<uuid>'
CREATE TABLE food_favorites (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  ref        text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ref)
);
