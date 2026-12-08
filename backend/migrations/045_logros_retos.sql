-- Bienestar (fase 12): logros y retos de grupo (dashboard parte 2).

-- Logros de cada persona, uno por clave (record:<sesión>, streak8:<lunes>, goal:<inicio>:<meta>, first_training,
-- logging30:<fecha>, challenge:<reto>). Se ganan desde esta versión; no se calculan hacia atrás.
CREATE TABLE achievements (
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key         text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('record', 'streak', 'goal', 'first_training', 'logging', 'challenge')),
  -- Lo que se muestra: { weeks } en rachas, { exercise: {es, en}, sessionId } en récords, { title } en retos
  data        jsonb NOT NULL DEFAULT '{}',
  achieved_on date NOT NULL,
  seen        boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
CREATE INDEX achievements_user_date_idx ON achievements (user_id, achieved_on DESC);

-- Retos de grupo: una meta común entre todos los participantes. Los crean los líderes.
CREATE TABLE challenges (
  id             uuid PRIMARY KEY,
  family_id      uuid NOT NULL REFERENCES families (id) ON DELETE CASCADE,
  created_by     uuid REFERENCES users (id) ON DELETE SET NULL,
  title          text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
  metric         text NOT NULL CHECK (metric IN ('training_days', 'cardio_minutes', 'logged_days', 'water_days', 'strength_sets')),
  target         integer NOT NULL CHECK (target BETWEEN 1 AND 100000),
  starts_on      date NOT NULL,
  ends_on        date NOT NULL CHECK (ends_on >= starts_on),
  -- Avisos al grupo ya enviados: al 50 % y al cumplirse
  notified_half  boolean NOT NULL DEFAULT false,
  notified_done  boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX challenges_family_idx ON challenges (family_id, ends_on);

-- Participan todos los del grupo; aquí quedan quienes se salieron
CREATE TABLE challenge_optouts (
  challenge_id uuid NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (challenge_id, user_id)
);
