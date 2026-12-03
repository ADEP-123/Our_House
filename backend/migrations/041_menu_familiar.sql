-- Menú semanal del grupo, quién come cada plato y la comida familiar (plan-nutricional parte 2)

-- Un plato del menú: una receta (con la copia de sus valores) o un texto con kcal por porción opcionales.
-- Las comidas del menú son las cuatro de siempre (breakfast, lunch, dinner, snack).
CREATE TABLE menu_items (
  id          uuid PRIMARY KEY,
  family_id   uuid NOT NULL REFERENCES families (id) ON DELETE CASCADE,
  date        date NOT NULL,
  meal        text NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id   uuid REFERENCES recipes (id) ON DELETE SET NULL,
  -- {servings, cookedG, kcal, protein, carbs, fat, fiber, sugar, sodium (por porción), ingredients}
  recipe      jsonb,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  kcal        smallint CHECK (kcal BETWEEN 0 AND 5000),
  created_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX menu_items_family_date_idx ON menu_items (family_id, date);

-- Por defecto comen todos los del grupo; aquí quedan quienes marcaron que no
CREATE TABLE menu_skips (
  item_id uuid NOT NULL REFERENCES menu_items (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, user_id)
);

-- Comida familiar: quien cocinó avisa a quienes comieron ("¿cuánto comiste?")
CREATE TABLE meal_shares (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  to_user    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date       date NOT NULL,
  meal       text NOT NULL CHECK (char_length(meal) BETWEEN 1 AND 20),
  -- {ref, name, servings, cookedG y valores por porción}
  recipe     jsonb NOT NULL,
  answered   boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX meal_shares_once_idx ON meal_shares (from_user, to_user, date, meal, (recipe ->> 'ref'));
CREATE INDEX meal_shares_pending_idx ON meal_shares (to_user, date) WHERE NOT answered;
