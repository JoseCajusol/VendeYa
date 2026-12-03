-- =====================================================================
--  VendeYa - Migración 004 (Unidad III)
--  Usuarios y roles, sesiones, proveedores, fechas de vencimiento,
--  más métodos de pago (Plin, tarjeta, fiado) y abonos de fiado.
--
--  Se puede ejecutar varias veces sin romper nada (usa IF NOT EXISTS).
--  phpMyAdmin > vendeya_db > Importar > este archivo
--  o: C:\xampp\mysql\bin\mysql.exe -u root vendeya_db < 004_usuarios_proveedores_fiado.sql
--
--  Usuarios iniciales (cambien las contraseñas desde la app: Más > Usuarios):
--    admin  / admin123   (ADMIN)
--    cajero / cajero123  (CAJERO)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Usuarios del sistema
--   ADMIN  = todo: productos, inventario, reportes, usuarios, anular ventas
--   CAJERO = vender, cobrar fiados, registrar entradas de mercadería
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  nombre            VARCHAR(120) NOT NULL,
  usuario           VARCHAR(40)  NOT NULL,
  password_hash     VARCHAR(255) NOT NULL,
  rol               ENUM('ADMIN','CAJERO') NOT NULL DEFAULT 'CAJERO',
  activo            TINYINT(1)   NOT NULL DEFAULT 1,
  intentos_fallidos TINYINT UNSIGNED NOT NULL DEFAULT 0,
  bloqueado_hasta   DATETIME     NULL COMMENT 'Bloqueo temporal tras 5 intentos fallidos',
  ultimo_acceso     DATETIME     NULL,
  creado_en         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_usuario (usuario)
) ENGINE=InnoDB;

-- Contraseñas guardadas con password_hash() de PHP (bcrypt), nunca en texto plano
INSERT IGNORE INTO usuarios (nombre, usuario, password_hash, rol) VALUES
  ('Administrador', 'admin',  '$2y$12$P3wGsJ9GAjbJ.bwXrDkCZOwfSOVviqxenYsKJmaLB.e3UjN9QePgS', 'ADMIN'),
  ('Cajero',        'cajero', '$2y$12$.XS4mKesDKl6cZSrewxhN.ASFpZ4BtSjFqxi6Zzt8xhaPpBGNGga2', 'CAJERO');

-- ---------------------------------------------------------------------
-- Sesiones: la app guarda el token; la BD solo guarda su hash SHA-256
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sesiones (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  usuario_id  INT UNSIGNED NOT NULL,
  token_hash  CHAR(64)     NOT NULL,
  dispositivo VARCHAR(120) NULL,
  creado_en   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expira_en   DATETIME     NOT NULL,
  UNIQUE KEY uq_sesion_token (token_hash),
  KEY idx_sesion_usuario (usuario_id),
  CONSTRAINT fk_sesion_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Proveedores
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS proveedores (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  nombre     VARCHAR(150) NOT NULL,
  ruc        VARCHAR(11)  NULL,
  telefono   VARCHAR(20)  NULL,
  contacto   VARCHAR(120) NULL,
  direccion  VARCHAR(200) NULL,
  activo     TINYINT(1)   NOT NULL DEFAULT 1,
  creado_en  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_proveedor_ruc (ruc)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Productos: fecha de vencimiento y proveedor habitual
-- ---------------------------------------------------------------------
ALTER TABLE productos
  ADD COLUMN IF NOT EXISTS fecha_vencimiento DATE NULL AFTER unidad,
  ADD COLUMN IF NOT EXISTS proveedor_id INT UNSIGNED NULL AFTER categoria_id,
  ADD INDEX IF NOT EXISTS idx_producto_vencimiento (fecha_vencimiento);

ALTER TABLE productos
  ADD CONSTRAINT fk_producto_proveedor FOREIGN KEY IF NOT EXISTS (proveedor_id)
    REFERENCES proveedores (id) ON UPDATE CASCADE ON DELETE SET NULL;

-- ---------------------------------------------------------------------
-- Ventas: nuevos métodos de pago, usuario que vendió y saldo de fiado
-- ---------------------------------------------------------------------
ALTER TABLE ventas
  MODIFY COLUMN metodo_pago ENUM('EFECTIVO','YAPE','PLIN','TARJETA','FIADO') NOT NULL,
  ADD COLUMN IF NOT EXISTS operacion VARCHAR(30) NULL COMMENT 'N.º de operación de tarjeta o Plin' AFTER vuelto,
  ADD COLUMN IF NOT EXISTS saldo_pendiente DECIMAL(10,2) NOT NULL DEFAULT 0.00 COMMENT 'Solo ventas al fiado' AFTER operacion,
  ADD COLUMN IF NOT EXISTS usuario_id INT UNSIGNED NULL AFTER cliente_id,
  ADD COLUMN IF NOT EXISTS anulada_por INT UNSIGNED NULL AFTER anulada_en,
  ADD COLUMN IF NOT EXISTS motivo_anulacion VARCHAR(255) NULL AFTER anulada_por;

ALTER TABLE ventas
  ADD CONSTRAINT fk_venta_usuario FOREIGN KEY IF NOT EXISTS (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_venta_anulada_por FOREIGN KEY IF NOT EXISTS (anulada_por) REFERENCES usuarios (id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------
-- Kardex: quién registró el movimiento y de qué proveedor vino
-- ---------------------------------------------------------------------
ALTER TABLE movimientos_inventario
  ADD COLUMN IF NOT EXISTS usuario_id INT UNSIGNED NULL AFTER venta_id,
  ADD COLUMN IF NOT EXISTS proveedor_id INT UNSIGNED NULL AFTER usuario_id;

ALTER TABLE movimientos_inventario
  ADD CONSTRAINT fk_mov_usuario FOREIGN KEY IF NOT EXISTS (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_mov_proveedor FOREIGN KEY IF NOT EXISTS (proveedor_id) REFERENCES proveedores (id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------
-- Abonos a ventas al fiado
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pagos_fiado (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  venta_id    INT UNSIGNED  NOT NULL,
  monto       DECIMAL(10,2) NOT NULL,
  metodo_pago ENUM('EFECTIVO','YAPE','PLIN','TARJETA') NOT NULL,
  usuario_id  INT UNSIGNED  NULL,
  fecha       DATETIME      NOT NULL,
  KEY idx_pago_venta (venta_id),
  CONSTRAINT fk_pago_venta FOREIGN KEY (venta_id) REFERENCES ventas (id) ON DELETE CASCADE,
  CONSTRAINT fk_pago_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL,
  CONSTRAINT chk_pago_monto CHECK (monto > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Configuración: Plin y días de aviso antes del vencimiento
-- ---------------------------------------------------------------------
ALTER TABLE configuracion
  ADD COLUMN IF NOT EXISTS plin_numero VARCHAR(15) NULL AFTER yape_qr,
  ADD COLUMN IF NOT EXISTS dias_aviso_vencimiento INT UNSIGNED NOT NULL DEFAULT 7 AFTER umbral_stock;

-- ---------------------------------------------------------------------
-- Vista: productos por vencer (según los días de aviso configurados)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_productos_por_vencer AS
SELECT p.id, p.nombre, p.stock, p.fecha_vencimiento,
       DATEDIFF(p.fecha_vencimiento, CURDATE()) AS dias_restantes
FROM productos p
CROSS JOIN configuracion c
WHERE p.activo = 1
  AND p.fecha_vencimiento IS NOT NULL
  AND p.fecha_vencimiento <= CURDATE() + INTERVAL c.dias_aviso_vencimiento DAY;
