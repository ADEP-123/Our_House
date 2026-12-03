-- Bienestar (fase 12): recetas y alimentos recientes.

CREATE TABLE recipes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  -- totals: valores por porción escritos; ingredients: se calculan de los ingredientes al guardar
  mode          text NOT NULL CHECK (mode IN ('totals', 'ingredients')),
  servings      numeric(4, 1) NOT NULL CHECK (servings > 0 AND servings <= 100),
  -- Peso total ya cocinado (g), opcional: permite registrar "180 g de esta receta"
  cooked_g      numeric(6, 0) CHECK (cooked_g > 0 AND cooked_g <= 50000),
  -- Por porción (kcal y g; sodio en mg)
  kcal          numeric(6, 1) NOT NULL CHECK (kcal >= 0),
  protein       numeric(5, 1) NOT NULL CHECK (protein >= 0),
  carbs         numeric(5, 1) NOT NULL CHECK (carbs >= 0),
  fat           numeric(5, 1) NOT NULL CHECK (fat >= 0),
  fiber         numeric(5, 1) CHECK (fiber >= 0),
  sugar         numeric(5, 1) CHECK (sugar >= 0),
  sodium        numeric(7, 0) CHECK (sodium >= 0),
  -- [{ ref, name, basis, amount, label, kcal… por 100 }]: copia de los valores al guardar, así la receta se ve igual
  -- aunque el alimento cambie, se borre o no lo vea quien la abre
  ingredients   jsonb NOT NULL DEFAULT '[]',
  -- breakfast, lunch, dinner, snack, vegetarian, gluten_free
  tags          text[] NOT NULL DEFAULT '{}',
  instructions  text CHECK (char_length(instructions) <= 3000),
  shared        boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recipes_owner_idx ON recipes (owner_id);

-- Alimentos usados hace poco (en recetas; luego también en el registro diario): ref como en food_favorites
CREATE TABLE food_recent (
  user_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  ref      text NOT NULL,
  used_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ref)
);
