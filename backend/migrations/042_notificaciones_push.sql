-- Notificaciones push (web push): dispositivos suscritos, preferencias por tipo, horas de silencio,
-- avisos en espera y botones de las notificaciones (notificaciones-push parte 1)

-- Un dispositivo (navegador) suscrito. El endpoint lo da el servicio de push del navegador.
CREATE TABLE push_subscriptions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  endpoint     text NOT NULL UNIQUE CHECK (char_length(endpoint) <= 1000),
  p256dh       text NOT NULL CHECK (char_length(p256dh) <= 200),
  auth         text NOT NULL CHECK (char_length(auth) <= 100),
  label        text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);

-- Por defecto el push está activado para todo: solo llega a los dispositivos que la persona activó
ALTER TABLE users
  ADD COLUMN push_new_lists    boolean NOT NULL DEFAULT true,
  ADD COLUMN push_assignments  boolean NOT NULL DEFAULT true,
  ADD COLUMN push_reminders    boolean NOT NULL DEFAULT true,
  ADD COLUMN push_secret_views boolean NOT NULL DEFAULT true,
  ADD COLUMN push_finance      boolean NOT NULL DEFAULT true,
  ADD COLUMN push_scheduled    boolean NOT NULL DEFAULT true,
  -- Horas de silencio en la zona horaria de la persona (iguales = sin silencio)
  ADD COLUMN quiet_start smallint NOT NULL DEFAULT 22 CHECK (quiet_start BETWEEN 0 AND 23),
  ADD COLUMN quiet_end   smallint NOT NULL DEFAULT 7 CHECK (quiet_end BETWEEN 0 AND 23);

-- Avisos que esperan: los que llegaron en horas de silencio y los de "Recordarme en 1 hora"
CREATE TABLE push_queue (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  message    jsonb NOT NULL,
  send_after timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_queue_due_idx ON push_queue (send_after);

-- Botones de una notificación que hacen algo sin abrir la app ("Recordarme en 1 hora", "+ Vaso"):
-- el botón llama a /api/push/act/<id>, que sirve una sola vez
CREATE TABLE push_actions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  action     text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 30),
  data       jsonb NOT NULL DEFAULT '{}',
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
CREATE INDEX push_actions_expires_idx ON push_actions (expires_at);
