-- Registrar pago con varios artículos (fase 10): se eligen los artículos, se puede poner el total real del
-- recibo y agregar adicionales (impuestos, bolsas…), y pueden entrar artículos sin precio o de otras listas.

-- Un artículo sin precio entra en el pago con 0: su costo va en el total
ALTER TABLE list_payment_items DROP CONSTRAINT list_payment_items_amount_check;
ALTER TABLE list_payment_items ADD CONSTRAINT list_payment_items_amount_check CHECK (amount >= 0);

-- Adicionales del pago: [{"label": "Impuestos", "amount": 1250}] y la diferencia con el total escrito
-- ({"label": null, "amount": …, "difference": true})
ALTER TABLE list_payments ADD COLUMN extras jsonb NOT NULL DEFAULT '[]'::jsonb;
