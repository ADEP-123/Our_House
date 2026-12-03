-- Bienestar (fase 12): registro diario de comidas y agua.

-- Ajustes de nutrición de la persona (sin fila = los valores por defecto)
CREATE TABLE nutrition_settings (
  user_id     uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  -- [{ id, name }] de 3 a 6 comidas; NULL = desayuno, almuerzo, cena y merienda en el idioma de la app
  meals       jsonb,
  -- Metas propias en gramos; NULL = las del perfil
  protein_g   smallint CHECK (protein_g BETWEEN 0 AND 1000),
  carbs_g     smallint CHECK (carbs_g BETWEEN 0 AND 2000),
  fat_g       smallint CHECK (fat_g BETWEEN 0 AND 1000),
  -- Meta de agua propia (ml); NULL = 35 ml por kg
  water_ml    smallint CHECK (water_ml BETWEEN 250 AND 10000),
  glass_ml    smallint NOT NULL DEFAULT 250 CHECK (glass_ml BETWEEN 50 AND 2000),
  bottle_ml   smallint NOT NULL DEFAULT 500 CHECK (bottle_ml BETWEEN 50 AND 3000),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Lo que comí: una fila por alimento, receta o "solo calorías". Los valores ya vienen calculados para la cantidad.
CREATE TABLE food_log (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date        date NOT NULL,
  meal        text NOT NULL CHECK (char_length(meal) BETWEEN 1 AND 20),
  kind        text NOT NULL CHECK (kind IN ('food', 'recipe', 'quick')),
  -- 'generic:<ndb>', 'food:<id>' o 'recipe:<id>' (NULL en "solo calorías")
  ref         text,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  -- Cantidad en g/ml (alimento o receta por gramos) o en porciones (receta)
  amount      numeric(7, 1),
  unit        text CHECK (unit IN ('g', 'ml', 'serving')),
  label       text CHECK (char_length(label) <= 40),
  kcal        numeric(6, 1) NOT NULL CHECK (kcal BETWEEN 0 AND 10000),
  protein     numeric(5, 1) NOT NULL DEFAULT 0 CHECK (protein >= 0),
  carbs       numeric(5, 1) NOT NULL DEFAULT 0 CHECK (carbs >= 0),
  fat         numeric(5, 1) NOT NULL DEFAULT 0 CHECK (fat >= 0),
  fiber       numeric(5, 1) CHECK (fiber >= 0),
  sugar       numeric(5, 1) CHECK (sugar >= 0),
  sodium      numeric(7, 0) CHECK (sodium >= 0),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX food_log_user_date_idx ON food_log (user_id, date);

-- Agua del día y "Terminé por hoy"
CREATE TABLE nutrition_days (
  user_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date      date NOT NULL,
  water_ml  integer NOT NULL DEFAULT 0 CHECK (water_ml BETWEEN 0 AND 20000),
  closed    boolean NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, date)
);

-- Comidas guardadas ("Mi desayuno de siempre"): los elementos con sus valores ya calculados
CREATE TABLE saved_meals (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  items       jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX saved_meals_user_idx ON saved_meals (user_id);
