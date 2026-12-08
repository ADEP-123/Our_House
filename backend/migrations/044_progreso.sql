-- Bienestar (fase 12): dashboard de progreso.

-- Modo sin números: oculta peso, medidas y calorías en Bienestar y en sus avisos (quedan tendencias y hábitos)
ALTER TABLE users ADD COLUMN hide_numbers boolean NOT NULL DEFAULT false;
