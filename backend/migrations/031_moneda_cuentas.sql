-- Finanzas: moneda por cuenta. Cada movimiento de una cuenta en otra moneda guarda la tasa a la
-- moneda del grupo de ese momento y su equivalente (que ya no cambia), para ingresos, gastos y presupuestos.

-- NULL: la cuenta usa la moneda del grupo (y la sigue si el grupo cambia de moneda)
ALTER TABLE accounts ADD COLUMN currency text CHECK (currency ~ '^[A-Z]{3}$');

ALTER TABLE account_movements
  -- Unidades de la moneda del grupo por 1 unidad de la moneda de la cuenta; NULL en cuentas de la moneda del grupo
  ADD COLUMN rate numeric(20, 10) CHECK (rate > 0),
  -- auto: la del día del movimiento (servicio de tasas); manual: escrita por la persona;
  -- pending: hecha sin conexión con la última tasa guardada en el dispositivo, se confirma al llegar al servidor
  ADD COLUMN rate_status text CHECK (rate_status IN ('auto', 'manual', 'pending')),
  -- Cuándo se tomó la tasa en el dispositivo (sin conexión)
  ADD COLUMN rate_at timestamptz,
  ADD COLUMN group_amount numeric(14, 2) GENERATED ALWAYS AS (round(amount * rate, 2)) STORED;

-- Tasas por día y moneda base, tal como las da el servicio (una consulta por día y moneda)
CREATE TABLE exchange_rates (
  day        date NOT NULL,
  base       text NOT NULL CHECK (base ~ '^[A-Z]{3}$'),
  rates      jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, base)
);
