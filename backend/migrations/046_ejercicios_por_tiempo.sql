-- Bienestar (fase 13): ejercicios de fuerza medidos en tiempo (plancha, sentadilla en pared…).
-- Un ejercicio de fuerza lleva repeticiones (reps_min, reps_max) o segundos por serie (seconds), nunca los dos.

ALTER TABLE training_routine_items ADD COLUMN seconds smallint CHECK (seconds BETWEEN 1 AND 3600);

-- La regla de los campos por tipo no tiene nombre propio: se busca por su contenido para reemplazarla
DO $$
DECLARE c text;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'training_routine_items'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%cardio%' AND pg_get_constraintdef(oid) LIKE '%strength%'
  LOOP
    EXECUTE format('ALTER TABLE training_routine_items DROP CONSTRAINT %I', c);
  END LOOP;
END $$;

ALTER TABLE training_routine_items ADD CONSTRAINT training_routine_items_kind_fields CHECK (
  (kind = 'strength' AND sets IS NOT NULL AND rest_s IS NOT NULL AND minutes IS NULL AND distance_km IS NULL
    AND ((reps_min IS NOT NULL AND seconds IS NULL AND (reps_max IS NULL OR reps_max > reps_min))
      OR (seconds IS NOT NULL AND reps_min IS NULL AND reps_max IS NULL)))
  OR (kind = 'cardio' AND minutes IS NOT NULL AND sets IS NULL AND reps_min IS NULL AND reps_max IS NULL
    AND weight_kg IS NULL AND rest_s IS NULL AND seconds IS NULL)
);

-- Lo planeado ese día y lo que se aguantó en cada serie
ALTER TABLE training_session_exercises ADD COLUMN target_seconds smallint CHECK (target_seconds BETWEEN 1 AND 3600);
ALTER TABLE training_sets ADD COLUMN seconds smallint CHECK (seconds BETWEEN 0 AND 3600);
