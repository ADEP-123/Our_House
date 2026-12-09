-- Bienestar (fase 12): perfil físico de cada persona, sus medidas en el tiempo y con quién lo comparte.
-- Los datos son de la persona (no del grupo). Se guarda siempre en kg y cm; la unidad elegida solo cambia cómo se ve.

CREATE TABLE fitness_profiles (
  user_id          uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  sex              text NOT NULL CHECK (sex IN ('male', 'female')),
  birth_date       date NOT NULL,
  height_cm        numeric(5, 1) NOT NULL CHECK (height_cm BETWEEN 50 AND 260),
  activity         text NOT NULL CHECK (activity IN ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  units            text NOT NULL DEFAULT 'metric' CHECK (units IN ('metric', 'imperial')),
  -- lose: perder grasa; maintain: mantener; gain: ganar músculo; recomp: recomposición
  goal             text NOT NULL DEFAULT 'maintain' CHECK (goal IN ('lose', 'maintain', 'gain', 'recomp')),
  target_weight_kg numeric(5, 1) CHECK (target_weight_kg BETWEEN 20 AND 400),
  target_date      date,
  -- Ajuste de calorías sobre el mantenimiento (%); NULL = el del objetivo. Con fecha meta manda la fecha.
  adjust_pct       smallint CHECK (adjust_pct BETWEEN -30 AND 30),
  -- Desde cuándo corre el objetivo actual (el peso de ese día es el inicio de la barra de progreso)
  goal_started_on  date NOT NULL DEFAULT CURRENT_DATE,
  -- Compartir: private (solo yo), groups (todos mis grupos) o members (personas elegidas, fitness_viewers).
  -- share_numbers: además del progreso en %, las cifras reales (peso, % de grasa, medidas)
  share_mode       text NOT NULL DEFAULT 'private' CHECK (share_mode IN ('private', 'groups', 'members')),
  share_numbers    boolean NOT NULL DEFAULT false,
  -- Recordatorio de pesaje: cada N días (7 = semanal, en weigh_weekday si se eligió), a weigh_hour en su zona horaria
  weigh_every_days smallint NOT NULL DEFAULT 7 CHECK (weigh_every_days BETWEEN 1 AND 30),
  weigh_weekday    smallint CHECK (weigh_weekday BETWEEN 0 AND 6),
  weigh_hour       smallint NOT NULL DEFAULT 8 CHECK (weigh_hour BETWEEN 0 AND 23),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (target_weight_kg IS NOT NULL OR target_date IS NULL)
);

CREATE TABLE fitness_viewers (
  owner_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (owner_id, viewer_id),
  CHECK (owner_id <> viewer_id)
);

-- Una fila por persona y día; cada medida es opcional pero al menos una viene
CREATE TABLE body_measurements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date         date NOT NULL,
  weight_kg    numeric(5, 2) CHECK (weight_kg BETWEEN 20 AND 400),
  -- % de grasa medido (báscula, plicómetro…); sin él se estima con las medidas (método de la Marina de EE. UU.)
  body_fat_pct numeric(4, 1) CHECK (body_fat_pct BETWEEN 2 AND 70),
  waist_cm     numeric(5, 1) CHECK (waist_cm BETWEEN 10 AND 300),
  neck_cm      numeric(5, 1) CHECK (neck_cm BETWEEN 10 AND 300),
  hip_cm       numeric(5, 1) CHECK (hip_cm BETWEEN 10 AND 300),
  arm_cm       numeric(5, 1) CHECK (arm_cm BETWEEN 10 AND 300),
  thigh_cm     numeric(5, 1) CHECK (thigh_cm BETWEEN 10 AND 300),
  note         text CHECK (char_length(note) <= 200),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, date),
  CHECK (num_nonnulls(weight_kg, body_fat_pct, waist_cm, neck_cm, hip_cm, arm_cm, thigh_cm) > 0)
);
