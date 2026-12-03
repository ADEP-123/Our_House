-- Bienestar (fase 12): registro de entrenamientos, parte 2.

-- Calorías quemadas estimadas al guardar la sesión (METs × peso de ese momento × duración). Null sin peso en el perfil.
ALTER TABLE training_sessions ADD COLUMN kcal smallint CHECK (kcal >= 0);

-- "Sumar las calorías del entrenamiento a mi presupuesto del día" (se aplica en el plan nutricional)
ALTER TABLE fitness_profiles ADD COLUMN add_training_kcal boolean NOT NULL DEFAULT false;

