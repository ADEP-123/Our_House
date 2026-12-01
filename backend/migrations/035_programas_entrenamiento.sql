-- Bienestar (fase 12): programas para empezar, planes compartidos y recordatorios en Google Calendar.

ALTER TABLE training_plans
  -- true: lo ven las personas de mis grupos (y lo pueden copiar)
  ADD COLUMN shared      boolean NOT NULL DEFAULT false,
  -- Programa con el que se creó (first_time, recovery, upper_lower, ppl3, ppl6) o NULL si se armó a mano
  ADD COLUMN program     text,
  -- Recuperación: volumen al 60 % las semanas 1 y 2, al 80 % la 3 y completo desde la 4, contando desde esta fecha
  ADD COLUMN ramp_start  date;

-- Ajustes de entrenamiento de la persona
CREATE TABLE training_settings (
  user_id        uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  -- Recordatorio en Google Calendar de cada día de entrenamiento del plan activo
  calendar       boolean NOT NULL DEFAULT false,
  -- Hora del aviso, la víspera (zona horaria de la persona)
  reminder_hour  smallint NOT NULL DEFAULT 20 CHECK (reminder_hour BETWEEN 0 AND 23)
);

-- Eventos de todo el día que se repiten cada semana, uno por día de entrenamiento
CREATE TABLE training_calendar_events (
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  weekday       smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  event_id      text NOT NULL,
  -- Contenido enviado (sin la fecha de inicio): si no cambia, no se llama a Google
  payload_hash  text NOT NULL,
  start_date    date NOT NULL,
  PRIMARY KEY (user_id, weekday)
);
