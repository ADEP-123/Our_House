-- Bienestar (fase 12): registro de entrenamientos. Las sesiones se arman en el dispositivo (también sin conexión)
-- y se guardan completas con un id generado allí: reenviar la misma sesión la reemplaza, no la duplica.

CREATE TABLE training_sessions (
  id            uuid PRIMARY KEY,
  owner_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- Plan y rutina de origen (null en una sesión libre). Sin claves foráneas: al guardar un plan sus rutinas se
  -- vuelven a crear, y la sesión debe quedar igual; por eso también se guarda el nombre de la rutina.
  plan_id       uuid,
  routine_id    uuid,
  routine_name  text CHECK (char_length(routine_name) <= 40),
  -- Día del entrenamiento en la zona horaria de la persona
  date          date NOT NULL,
  started_at    timestamptz,
  ended_at      timestamptz,
  -- done: completa; partial: quedó incompleta (se terminó así o se cerró sola a las 6 horas)
  status        text NOT NULL CHECK (status IN ('done', 'partial')),
  -- Registrada después (no en vivo)
  logged_later  boolean NOT NULL DEFAULT false,
  -- Volumen de esa semana (1, descarga 0,5, recuperación 0,6 / 0,8)
  factor        numeric(3, 2) NOT NULL DEFAULT 1,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX training_sessions_owner_date_idx ON training_sessions (owner_id, date DESC);

CREATE TABLE training_session_exercises (
  id               uuid PRIMARY KEY,
  session_id       uuid NOT NULL REFERENCES training_sessions (id) ON DELETE CASCADE,
  position         smallint NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('strength', 'cardio')),
  exercise_source  text NOT NULL CHECK (exercise_source IN ('drawn', 'custom', 'library')),
  exercise_id      text NOT NULL,
  -- Ejercicio del plan del que salió (para la sugerencia de subir peso)
  plan_item_id     uuid,
  -- Lo planeado ese día (para comparar)
  target_sets      smallint,
  target_reps_min  smallint,
  target_reps_max  smallint,
  rest_s           smallint
);
CREATE INDEX training_session_exercises_session_idx ON training_session_exercises (session_id);
CREATE INDEX training_session_exercises_exercise_idx ON training_session_exercises (exercise_source, exercise_id);

CREATE TABLE training_sets (
  id           uuid PRIMARY KEY,
  exercise_id  uuid NOT NULL REFERENCES training_session_exercises (id) ON DELETE CASCADE,
  position     smallint NOT NULL,
  done         boolean NOT NULL DEFAULT false,
  weight_kg    numeric(6, 2) CHECK (weight_kg >= 0 AND weight_kg < 1000),
  reps         smallint CHECK (reps BETWEEN 0 AND 500),
  -- 1 fácil, 2 justo, 3 al límite (opcional)
  effort       smallint CHECK (effort BETWEEN 1 AND 3),
  minutes      numeric(5, 1) CHECK (minutes >= 0 AND minutes <= 600),
  distance_km  numeric(6, 2) CHECK (distance_km >= 0 AND distance_km < 1000)
);
CREATE INDEX training_sets_exercise_idx ON training_sets (exercise_id);

-- Notas por ejercicio que se recuerdan la próxima vez ("asiento en 4")
CREATE TABLE training_exercise_notes (
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  exercise_source  text NOT NULL,
  exercise_id      text NOT NULL,
  note             text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 200),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, exercise_source, exercise_id)
);
