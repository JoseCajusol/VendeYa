-- Clientes consultados con Factiliza (DNI/RUC) y relación con ventas.
-- Solo hace falta si tu base se creó antes de esta tabla; vendeya_db.sql ya la incluye.
CREATE TABLE IF NOT EXISTS clientes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tipo_documento ENUM('DNI','RUC') NOT NULL,
  numero_documento VARCHAR(11) NOT NULL,
  nombres VARCHAR(120) NULL,
  apellido_paterno VARCHAR(80) NULL,
  apellido_materno VARCHAR(80) NULL,
  razon_social VARCHAR(180) NULL,
  direccion VARCHAR(255) NULL,
  estado VARCHAR(60) NULL,
  condicion VARCHAR(60) NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cliente_documento (tipo_documento, numero_documento)
) ENGINE=InnoDB;

ALTER TABLE ventas ADD COLUMN IF NOT EXISTS cliente_id INT UNSIGNED NULL AFTER observacion;
ALTER TABLE ventas ADD CONSTRAINT fk_venta_cliente FOREIGN KEY IF NOT EXISTS (cliente_id) REFERENCES clientes (id) ON DELETE SET NULL;
