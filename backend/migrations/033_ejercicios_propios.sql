-- Bienestar (fase 12): ejercicios propios. Los dibujados viven en el código (frontend y src/lib/drawn-exercises.ts).
-- Cada persona crea los suyos y puede compartirlos con sus grupos.

CREATE TABLE custom_exercises (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  -- Grupos musculares (los 15 de la app) y equipo; los valida la API
  primary_muscles   text[] NOT NULL CHECK (cardinality(primary_muscles) BETWEEN 1 AND 4),
  secondary_muscles text[] NOT NULL DEFAULT '{}',
  equipment         text[] NOT NULL DEFAULT '{}',
  instructions      text CHECK (char_length(instructions) <= 1500),
  -- Ejercicio dibujado que se usa como figura de referencia (opcional)
  figure_id         text,
  -- true: lo ven las personas de mis grupos
  shared            boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX custom_exercises_owner_idx ON custom_exercises (owner_id);
-- Un nombre por persona, sin distinguir mayúsculas
CREATE UNIQUE INDEX custom_exercises_name_idx ON custom_exercises (owner_id, lower(name));
