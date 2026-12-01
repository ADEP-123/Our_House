-- Bienestar (fase 12): planes de entrenamiento. Cada persona tiene varios planes y uno activo.
-- Un plan tiene rutinas con nombre ("Día A: Torso") que se asignan a los días de la semana; sin rutina = descanso.

CREATE TABLE training_plans (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  -- Dónde se entrena: define el equipo de "Cambiar por uno equivalente"
  place         text NOT NULL DEFAULT 'gym' CHECK (place IN ('home', 'gym')),
  -- Calentamiento sugerido al inicio de cada rutina
  warmup        boolean NOT NULL DEFAULT true,
  active        boolean NOT NULL DEFAULT false,
  -- Semana de descarga (la mitad de las series) hasta esta fecha, en la zona horaria de la persona
  deload_until  date,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX training_plans_name_idx ON training_plans (owner_id, lower(name));
-- Un solo plan activo por persona
CREATE UNIQUE INDEX training_plans_active_idx ON training_plans (owner_id) WHERE active;

CREATE TABLE training_routines (
  id        uuid PRIMARY KEY,
  plan_id   uuid NOT NULL REFERENCES training_plans (id) ON DELETE CASCADE,
  name      text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  position  smallint NOT NULL
);
CREATE INDEX training_routines_plan_idx ON training_routines (plan_id);

CREATE TABLE training_routine_items (
  id           uuid PRIMARY KEY,
  routine_id   uuid NOT NULL REFERENCES training_routines (id) ON DELETE CASCADE,
  position     smallint NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('strength', 'cardio')),
  -- Ejercicio dibujado (id del catálogo), propio (uuid) o de la biblioteca (id de Free Exercise DB).
  -- Si el propio se borra, el ejercicio queda en la rutina como "ejercicio borrado".
  exercise_source text NOT NULL CHECK (exercise_source IN ('drawn', 'custom', 'library')),
  exercise_id  text NOT NULL,
  sets         smallint CHECK (sets BETWEEN 1 AND 20),
  reps_min     smallint CHECK (reps_min BETWEEN 1 AND 100),
  reps_max     smallint CHECK (reps_max BETWEEN 1 AND 100),
  weight_kg    numeric(6, 2) CHECK (weight_kg > 0 AND weight_kg < 1000),
  rest_s       smallint CHECK (rest_s BETWEEN 0 AND 600),
  minutes      smallint CHECK (minutes BETWEEN 1 AND 600),
  distance_km  numeric(6, 2) CHECK (distance_km > 0 AND distance_km < 1000),
  CHECK (
    (kind = 'strength' AND sets IS NOT NULL AND reps_min IS NOT NULL AND rest_s IS NOT NULL AND minutes IS NULL AND distance_km IS NULL
      AND (reps_max IS NULL OR reps_max > reps_min))
    OR (kind = 'cardio' AND minutes IS NOT NULL AND sets IS NULL AND reps_min IS NULL AND reps_max IS NULL AND weight_kg IS NULL AND rest_s IS NULL)
  )
);
CREATE INDEX training_routine_items_routine_idx ON training_routine_items (routine_id);

-- Rutina de cada día (1 = lunes … 7 = domingo). Sin fila = descanso.
CREATE TABLE training_plan_days (
  plan_id     uuid NOT NULL REFERENCES training_plans (id) ON DELETE CASCADE,
  weekday     smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  routine_id  uuid NOT NULL REFERENCES training_routines (id) ON DELETE CASCADE,
  PRIMARY KEY (plan_id, weekday)
);

-- Mínimo de series por semana de cada grupo muscular (solo los que la persona cambió; el resto usa el de la app)
CREATE TABLE training_muscle_minimums (
  user_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  muscle    text NOT NULL,
  min_sets  smallint NOT NULL CHECK (min_sets BETWEEN 0 AND 40),
  PRIMARY KEY (user_id, muscle)
);
