export type MetodoPago = 'EFECTIVO' | 'YAPE' | 'PLIN' | 'TARJETA' | 'FIADO';
/** Métodos con los que se puede abonar a una deuda (el fiado no se paga con fiado). */
export type MetodoAbono = Exclude<MetodoPago, 'FIADO'>;
export type EstadoVenta = 'COMPLETADA' | 'ANULADA';
export type TipoMovimiento = 'ENTRADA' | 'SALIDA' | 'AJUSTE' | 'VENTA' | 'ANULACION';
export type Periodo = 'diario' | 'semanal' | 'mensual' | 'anual';
export type TipoDocumento = 'DNI' | 'RUC';
export type Rol = 'ADMIN' | 'CAJERO';

export interface Usuario {
  id: number;
  nombre: string;
  usuario: string;
  rol: Rol;
  activo: boolean;
  ultimo_acceso: string | null;
}

export interface Sesion {
  token: string;
  expira_en: string;
  usuario: Usuario;
}

export interface Cliente {
  id: number;
  tipo_documento: TipoDocumento;
  numero_documento: string;
  nombres: string | null;
  apellido_paterno: string | null;
  apellido_materno: string | null;
  razon_social: string | null;
  direccion: string | null;
  estado: string | null;
  condicion: string | null;
}

export interface Configuracion {
  id: number;
  nombre_negocio: string;
  ruc: string | null;
  direccion: string | null;
  telefono: string | null;
  yape_numero: string | null;
  yape_titular: string | null;
  yape_qr: string | null;
  yape_qr_url: string | null;
  plin_numero: string | null;
  umbral_stock: number;
  dias_aviso_vencimiento: number;
  moneda: string;
}

export interface Categoria {
  id: number;
  nombre: string;
  productos: number;
}

export interface Proveedor {
  id: number;
  nombre: string;
  ruc: string | null;
  telefono: string | null;
  contacto: string | null;
  direccion: string | null;
  productos?: number;
}

export type ProveedorInput = Omit<Proveedor, 'id' | 'productos'>;

export interface Producto {
  id: number;
  codigo_barras: string | null;
  nombre: string;
  descripcion: string | null;
  categoria_id: number | null;
  categoria: string | null;
  proveedor_id: number | null;
  proveedor?: string | null;
  precio_compra: number;
  precio_venta: number;
  stock: number;
  unidad: string;
  activo: boolean;
  imagen_url: string | null;
  /** AAAA-MM-DD o null si el producto no vence. */
  fecha_vencimiento: string | null;
  /** Días que faltan para vencer (negativo = ya venció). */
  dias_para_vencer: number | null;
}

export interface ProductoInput {
  codigo_barras: string | null;
  nombre: string;
  descripcion: string | null;
  categoria_id: number | null;
  proveedor_id: number | null;
  precio_compra: number;
  precio_venta: number;
  unidad: string;
  fecha_vencimiento: string | null;
  stock?: number;
}

export interface ItemCarrito {
  producto_id: number;
  nombre: string;
  codigo_barras: string | null;
  precio: number;
  cantidad: number;
  stock: number;
}

export interface VentaItem {
  id: number;
  producto_id: number;
  nombre_producto: string;
  codigo_barras: string | null;
  precio_unitario: number;
  cantidad: number;
  subtotal: number;
}

export interface Abono {
  id: number;
  monto: number;
  metodo_pago: MetodoAbono;
  fecha: string;
  usuario: string | null;
}

export interface Venta {
  id: number;
  codigo: string;
  fecha: string;
  total: number;
  metodo_pago: MetodoPago;
  monto_recibido: number | null;
  vuelto: number | null;
  operacion: string | null;
  saldo_pendiente: number;
  estado: EstadoVenta;
  observacion: string | null;
  cliente_id: number | null;
  cliente: string | null;
  vendedor: string | null;
  anulada_en: string | null;
  anulada_por_nombre: string | null;
  motivo_anulacion: string | null;
  items_count?: number;
  items?: VentaItem[];
  abonos?: Abono[];
  alertas_stock?: { producto_id: number; nombre: string; stock: number }[];
}

export interface NuevaVenta {
  items: { producto_id: number; cantidad: number }[];
  metodo_pago: MetodoPago;
  monto_recibido?: number;
  operacion?: string;
  observacion?: string;
  cliente_id?: number;
}

export interface Deudor {
  cliente_id: number;
  cliente: string;
  tipo_documento: TipoDocumento;
  numero_documento: string;
  ventas: number;
  deuda: number;
  desde: string;
  dias: number;
}

export interface VentaPendiente {
  id: number;
  codigo: string;
  fecha: string;
  total: number;
  saldo_pendiente: number;
  dias: number;
}

export interface Movimiento {
  id: number;
  producto_id: number;
  producto: string;
  tipo: TipoMovimiento;
  cantidad: number;
  stock_anterior: number;
  stock_nuevo: number;
  venta_id: number | null;
  venta_codigo: string | null;
  usuario: string | null;
  proveedor: string | null;
  motivo: string | null;
  fecha: string;
}

export interface RangoReporte {
  periodo: Periodo;
  desde: string;
  hasta: string;
  etiqueta: string;
}

export interface ReporteVentas {
  rango: RangoReporte;
  resumen: {
    ventas: number;
    total: number;
    ticket_promedio: number;
    unidades: number;
    costo: number;
    ganancia: number;
    margen: number;
    por_cobrar: number;
    abonos_cobrados: number;
    anuladas: number;
  };
  por_metodo: { metodo: MetodoPago; ventas: number; total: number }[];
  top_productos: { producto_id: number; nombre: string; cantidad: number; total: number; ganancia: number }[];
  serie: { etiqueta: string; ventas: number; total: number }[];
}

export interface ProductoReporte extends Producto {
  entradas: number;
  salidas: number;
  vendidos: number;
  estado: 'OK' | 'BAJO' | 'AGOTADO';
}

export interface ReporteInventario {
  rango: RangoReporte;
  umbral: number;
  resumen: {
    productos: number;
    unidades: number;
    valor_costo: number;
    valor_venta: number;
    stock_bajo: number;
    agotados: number;
    entradas: number;
    salidas: number;
    vendidos: number;
  };
  stock_bajo: ProductoReporte[];
  productos: ProductoReporte[];
}

// ---------------------------------------------------------------------
// Caja (apertura, movimientos de efectivo y cierre)
// ---------------------------------------------------------------------
export type EstadoCaja = 'ABIERTA' | 'CERRADA';
export type TipoMovimientoCaja = 'INGRESO' | 'EGRESO';

export interface MovimientoCaja {
  id: number;
  tipo: TipoMovimientoCaja;
  monto: number;
  motivo: string;
  fecha: string;
  usuario: string | null;
}

export interface ResumenCaja {
  ventas: { cantidad: number; total: number };
  por_metodo: { metodo: MetodoPago; ventas: number; total: number }[];
  anuladas: { cantidad: number; total: number };
  abonos: { metodo: MetodoAbono; cantidad: number; total: number }[];
  abonos_total: number;
  ingresos: number;
  egresos: number;
  /** Dinero que realmente entró: ventas que no son fiado + abonos de fiado. */
  total_cobrado: number;
  efectivo: { apertura: number; ventas: number; abonos: number; ingresos: number; egresos: number; esperado: number };
}

export interface Caja {
  id: number;
  usuario_id: number;
  usuario: string;
  estado: EstadoCaja;
  abierta_en: string;
  monto_apertura: number;
  nota_apertura: string | null;
  cerrada_en: string | null;
  cerrada_por_nombre: string | null;
  efectivo_esperado: number | null;
  efectivo_contado: number | null;
  /** contado - esperado: negativo = falta dinero, positivo = sobra. */
  diferencia: number | null;
  nota_cierre: string | null;
  /** Solo en el detalle. */
  resumen?: ResumenCaja;
  movimientos?: MovimientoCaja[];
  /** Solo en el historial. */
  total_ventas?: number;
}
