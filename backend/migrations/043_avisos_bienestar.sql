-- Avisos push de Bienestar (notificaciones-push parte 2): preferencias por tipo y registro de lo enviado

ALTER TABLE users
  ADD COLUMN push_training            boolean NOT NULL DEFAULT true,
  ADD COLUMN push_weigh               boolean NOT NULL DEFAULT true,
  ADD COLUMN push_water               boolean NOT NULL DEFAULT true,
  ADD COLUMN push_meals               boolean NOT NULL DEFAULT true,
  ADD COLUMN push_protein             boolean NOT NULL DEFAULT true,
  ADD COLUMN push_family_meals        boolean NOT NULL DEFAULT true,
  ADD COLUMN push_week_summary        boolean NOT NULL DEFAULT true,
  ADD COLUMN push_celebrations        boolean NOT NULL DEFAULT true,
  ADD COLUMN push_group_celebrations  boolean NOT NULL DEFAULT true,
  -- Hora local del aviso "Hoy toca: <rutina>"
  ADD COLUMN training_push_hour       smallint NOT NULL DEFAULT 7 CHECK (training_push_hour BETWEEN 0 AND 23);

-- Cada aviso de Bienestar sale una vez por clave (p. ej. 'water:2026-12-03:15', 'goal:2026-11-01:80'),
-- aunque el cron pase dos veces o se repita la acción
CREATE TABLE wellness_push_log (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key     text NOT NULL CHECK (char_length(key) <= 80),
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
