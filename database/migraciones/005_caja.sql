-- =====================================================================
--  VendeYa - Migración 005: apertura y cierre de caja
--
--  Cada usuario (cajero o administrador) trabaja con su propia caja:
--    1. La abre con el efectivo inicial (sencillo para dar vuelto).
--    2. Vende y cobra fiados: cada venta y abono queda ligado a su caja.
--    3. Registra ingresos o egresos de efectivo (pago a un proveedor, retiro, etc.).
--    4. Al cerrar cuenta el efectivo real; el sistema calcula el esperado y la diferencia.
--
--  Se puede ejecutar varias veces sin romper nada (usa IF NOT EXISTS).
--  phpMyAdmin > vendeya_db > Importar > este archivo
--  o: C:\xampp\mysql\bin\mysql.exe -u root vendeya_db < 005_caja.sql
-- =====================================================================

CREATE TABLE IF NOT EXISTS cajas (
  id                  INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  usuario_id          INT UNSIGNED  NOT NULL COMMENT 'Dueño de la caja (quien la abrió)',
  estado              ENUM('ABIERTA','CERRADA') NOT NULL DEFAULT 'ABIERTA',
  abierta_en          DATETIME      NOT NULL,
  monto_apertura      DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  nota_apertura       VARCHAR(255)  NULL,
  cerrada_en          DATETIME      NULL,
  cerrada_por         INT UNSIGNED  NULL COMMENT 'Puede ser un ADMIN que cerró la caja de un cajero',
  efectivo_esperado   DECIMAL(10,2) NULL,
  efectivo_contado    DECIMAL(10,2) NULL,
  diferencia          DECIMAL(10,2) NULL COMMENT 'contado - esperado (negativo = falta dinero)',
  nota_cierre         VARCHAR(255)  NULL,
  resumen_json        JSON          NULL COMMENT 'Foto del resumen al momento del cierre',
  -- Solo una caja ABIERTA por usuario (en las cerradas la columna queda NULL y no choca)
  abierta_usuario     INT UNSIGNED  AS (IF(estado = 'ABIERTA', usuario_id, NULL)) STORED,
  UNIQUE KEY uq_caja_abierta_usuario (abierta_usuario),
  KEY idx_caja_usuario (usuario_id, abierta_en),
  CONSTRAINT fk_caja_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id),
  CONSTRAINT fk_caja_cerrada_por FOREIGN KEY (cerrada_por) REFERENCES usuarios (id) ON DELETE SET NULL,
  CONSTRAINT chk_caja_apertura CHECK (monto_apertura >= 0)
) ENGINE=InnoDB;

-- Ingresos y egresos de efectivo que no son ventas (pago al proveedor del gas, retiro del dueño...)
CREATE TABLE IF NOT EXISTS caja_movimientos (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  caja_id     INT UNSIGNED  NOT NULL,
  tipo        ENUM('INGRESO','EGRESO') NOT NULL,
  monto       DECIMAL(10,2) NOT NULL,
  motivo      VARCHAR(255)  NOT NULL,
  usuario_id  INT UNSIGNED  NULL,
  fecha       DATETIME      NOT NULL,
  KEY idx_cajamov_caja (caja_id),
  CONSTRAINT fk_cajamov_caja FOREIGN KEY (caja_id) REFERENCES cajas (id) ON DELETE CASCADE,
  CONSTRAINT fk_cajamov_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL,
  CONSTRAINT chk_cajamov_monto CHECK (monto > 0)
) ENGINE=InnoDB;

-- Cada venta y cada abono de fiado quedan ligados a la caja en la que se cobraron
ALTER TABLE ventas
  ADD COLUMN IF NOT EXISTS caja_id INT UNSIGNED NULL AFTER usuario_id,
  ADD INDEX IF NOT EXISTS idx_venta_caja (caja_id);
ALTER TABLE ventas
  ADD CONSTRAINT fk_venta_caja FOREIGN KEY IF NOT EXISTS (caja_id) REFERENCES cajas (id) ON DELETE SET NULL;

ALTER TABLE pagos_fiado
  ADD COLUMN IF NOT EXISTS caja_id INT UNSIGNED NULL AFTER usuario_id,
  ADD INDEX IF NOT EXISTS idx_pago_caja (caja_id);
ALTER TABLE pagos_fiado
  ADD CONSTRAINT fk_pago_caja FOREIGN KEY IF NOT EXISTS (caja_id) REFERENCES cajas (id) ON DELETE SET NULL;
