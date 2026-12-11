import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type {
  Caja,
  Categoria,
  Cliente,
  Configuracion,
  Deudor,
  MetodoAbono,
  Movimiento,
  NuevaVenta,
  Periodo,
  Producto,
  ProductoInput,
  Proveedor,
  ProveedorInput,
  ReporteInventario,
  ReporteVentas,
  Rol,
  Sesion,
  TipoDocumento,
  TipoMovimientoCaja,
  Usuario,
  Venta,
  VentaPendiente,
} from '@/types';

/** Carpeta de XAMPP (htdocs) donde vive el backend: C:\xampp\htdocs\vendeya */
export const RUTA_BACKEND = '/vendeya/api';

/**
 * URL por defecto del Apache de XAMPP:
 *  - Versión web: el mismo equipo que abre la página.
 *  - Expo Go / desarrollo: la IP de la PC donde corre `npx expo start` (Expo Go ya la conoce).
 *  - APK instalado (sin Metro): no hay PC de desarrollo; se usa EXPO_PUBLIC_API_URL definida
 *    en eas.json al compilar. Siempre se puede cambiar desde la pantalla de inicio de sesión.
 */
export function urlPorDefecto(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `http://${window.location.hostname}${RUTA_BACKEND}`;
  }
  const host = (Constants.expoConfig?.hostUri ?? '').split(':')[0];
  if (host) return `http://${host}${RUTA_BACKEND}`;
  return process.env.EXPO_PUBLIC_API_URL || `http://192.168.1.50${RUTA_BACKEND}`;
}

let baseUrl = urlPorDefecto();
let token: string | null = null;
let alExpirarSesion: (() => void) | null = null;

export function setBaseUrl(url: string) {
  baseUrl = url.trim().replace(/\/+$/, '');
}

export function setToken(nuevo: string | null) {
  token = nuevo;
}

/** La app registra aquí qué hacer cuando el servidor responde 401 (volver al login). */
export function onSesionExpirada(fn: () => void) {
  alExpirarSesion = fn;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

interface Opciones {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  query?: Query;
  body?: unknown;
  form?: FormData;
  timeoutMs?: number;
}

async function request<T>(archivo: string, { method = 'GET', query, body, form, timeoutMs = 15000 }: Opciones = {}): Promise<T> {
  const params = Object.entries(query ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  const url = `${baseUrl}/${archivo}${params ? `?${params}` : ''}`;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (!form) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      signal: controller.signal,
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch (e) {
    const agotado = e instanceof Error && e.name === 'AbortError';
    throw new ApiError(
      agotado
        ? `El servidor no respondió en ${Math.round(timeoutMs / 1000)} s (${baseUrl}). Revisa tu conexión Wi-Fi e inténtalo otra vez.`
        : `No se pudo conectar con el servidor (${baseUrl}). Verifica que Apache y MySQL estén encendidos en XAMPP y que el celular esté en la misma red Wi-Fi que la PC.`,
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  let json: { ok: boolean; data?: T; error?: string };
  try {
    json = await res.json();
  } catch {
    throw new ApiError(
      `El servidor respondió algo que no es JSON (código ${res.status}). Revisa que la URL apunte a la carpeta "api" del backend.`,
      res.status,
    );
  }
  if (res.status === 401 && token && archivo !== 'auth.php') {
    // Token vencido o revocado: se cierra la sesión local y la app vuelve al login
    alExpirarSesion?.();
  }
  if (!res.ok || !json.ok) {
    throw new ApiError(json.error ?? `Error ${res.status}`, res.status);
  }
  return json.data as T;
}

function archivoImagen(campo: string, uri: string, nombre: string, mimeType: string) {
  const form = new FormData();
  const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
  // React Native acepta { uri, name, type } como archivo dentro de FormData
  form.append(campo, { uri, name: `${nombre}.${ext}`, type: mimeType } as unknown as Blob);
  return form;
}

export const api = {
  // Sesión
  login: (usuario: string, password: string, dispositivo?: string) =>
    request<Sesion>('auth.php', { method: 'POST', body: { usuario, password, dispositivo } }),
  yo: () => request<Usuario>('auth.php'),
  cambiarPassword: (password_actual: string, password_nueva: string) =>
    request<{ cambiada: boolean }>('auth.php', { method: 'PUT', body: { password_actual, password_nueva } }),
  logout: () => request<{ sesion_cerrada: boolean }>('auth.php', { method: 'DELETE', timeoutMs: 5000 }),

  // Usuarios (solo ADMIN)
  usuarios: () => request<Usuario[]>('usuarios.php'),
  crearUsuario: (datos: { nombre: string; usuario: string; password: string; rol: Rol }) =>
    request<Usuario>('usuarios.php', { method: 'POST', body: datos }),
  actualizarUsuario: (id: number, datos: { nombre?: string; rol?: Rol; activo?: boolean; password?: string }) =>
    request<Usuario>('usuarios.php', { method: 'PUT', query: { id }, body: datos }),

  // Configuración
  obtenerConfig: () => request<Configuracion>('configuracion.php'),
  guardarConfig: (datos: Partial<Configuracion>) => request<Configuracion>('configuracion.php', { method: 'PUT', body: datos }),
  subirQrYape: (uri: string, mimeType = 'image/jpeg') =>
    request<Configuracion>('configuracion.php', { method: 'POST', form: archivoImagen('qr', uri, 'qr', mimeType), timeoutMs: 30000 }),
  quitarQrYape: () => request<Configuracion>('configuracion.php', { method: 'DELETE' }),

  // Categorías
  categorias: () => request<Categoria[]>('categorias.php'),
  crearCategoria: (nombre: string) => request<Categoria>('categorias.php', { method: 'POST', body: { nombre } }),

  // Proveedores
  proveedores: () => request<Proveedor[]>('proveedores.php'),
  crearProveedor: (datos: ProveedorInput) => request<Proveedor>('proveedores.php', { method: 'POST', body: datos }),
  actualizarProveedor: (id: number, datos: ProveedorInput) =>
    request<Proveedor>('proveedores.php', { method: 'PUT', query: { id }, body: datos }),
  eliminarProveedor: (id: number) => request<{ id: number }>('proveedores.php', { method: 'DELETE', query: { id } }),

  // Productos
  productos: (query?: { q?: string; categoria_id?: number; stock_bajo?: boolean; por_vencer?: boolean }) =>
    request<Producto[]>('productos.php', { query }),
  producto: (id: number) => request<Producto>('productos.php', { query: { id } }),
  productoPorCodigo: (codigo: string) => request<Producto>('productos.php', { query: { codigo } }),
  crearProducto: (datos: ProductoInput) => request<Producto>('productos.php', { method: 'POST', body: datos }),
  actualizarProducto: (id: number, datos: ProductoInput) =>
    request<Producto>('productos.php', { method: 'PUT', query: { id }, body: datos }),
  eliminarProducto: (id: number) => request<{ id: number }>('productos.php', { method: 'DELETE', query: { id } }),
  subirImagenProducto: (id: number, uri: string, mimeType = 'image/jpeg') =>
    request<Producto>('producto-imagen.php', {
      method: 'POST',
      query: { id },
      form: archivoImagen('imagen', uri, `producto-${id}`, mimeType),
      timeoutMs: 30000,
    }),
  quitarImagenProducto: (id: number) => request<Producto>('producto-imagen.php', { method: 'DELETE', query: { id } }),

  // Clientes / Factiliza Consulta: el token de Factiliza permanece exclusivamente en PHP.
  consultarDocumento: (tipo: TipoDocumento, numero: string) =>
    request<{ status: number; success: boolean; message: string; data: Record<string, unknown> }>('factiliza-consulta.php', {
      query: { tipo, numero },
      timeoutMs: 25000,
    }),
  buscarCliente: (tipo_documento: TipoDocumento, numero_documento: string) =>
    request<Cliente | null>('clientes.php', { query: { tipo_documento, numero_documento } }),
  guardarCliente: (cliente: Omit<Cliente, 'id'>) => request<Cliente>('clientes.php', { method: 'POST', body: cliente }),

  // Inventario
  movimientos: (query: { producto_id?: number; desde?: string; hasta?: string }) =>
    request<Movimiento[]>('inventario.php', { query: { movimientos: 1, ...query } }),
  registrarMovimiento: (datos: {
    producto_id: number;
    tipo: 'ENTRADA' | 'SALIDA' | 'AJUSTE';
    cantidad: number;
    motivo?: string;
    precio_compra?: number;
    proveedor_id?: number;
    fecha_vencimiento?: string;
  }) => request<Producto>('inventario.php', { method: 'POST', body: datos }),

  // Ventas
  ventas: (query?: { desde?: string; hasta?: string; metodo?: string; estado?: string; cliente_id?: number }) =>
    request<Venta[]>('ventas.php', { query }),
  venta: (id: number) => request<Venta>('ventas.php', { query: { id } }),
  registrarVenta: (datos: NuevaVenta) => request<Venta>('ventas.php', { method: 'POST', body: datos }),
  anularVenta: (id: number, motivo?: string) =>
    request<Venta>('ventas.php', { method: 'POST', query: { id, accion: 'anular' }, body: { motivo } }),

  // Fiado (cuentas por cobrar)
  deudores: () => request<Deudor[]>('fiado.php'),
  ventasPendientes: (cliente_id: number) => request<VentaPendiente[]>('fiado.php', { query: { cliente_id } }),
  registrarAbono: (venta_id: number, monto: number, metodo_pago: MetodoAbono) =>
    request<{ venta_id: number; abono: number; saldo_pendiente: number }>('fiado.php', {
      method: 'POST',
      body: { venta_id, monto, metodo_pago },
    }),

  // Caja: cada usuario abre y cierra la suya; el ADMIN ve y puede cerrar todas
  miCaja: () => request<Caja | null>('caja.php'),
  caja: (id: number) => request<Caja>('caja.php', { query: { id } }),
  historialCajas: () => request<Caja[]>('caja.php', { query: { historial: 1 } }),
  abrirCaja: (monto_apertura: number, nota?: string) =>
    request<Caja>('caja.php', { method: 'POST', query: { accion: 'abrir' }, body: { monto_apertura, nota } }),
  movimientoCaja: (tipo: TipoMovimientoCaja, monto: number, motivo: string) =>
    request<Caja>('caja.php', { method: 'POST', query: { accion: 'movimiento' }, body: { tipo, monto, motivo } }),
  /** Sin id cierra la caja propia; con id (solo ADMIN) la de otro usuario. */
  cerrarCaja: (efectivo_contado: number, nota?: string, id?: number) =>
    request<Caja>('caja.php', { method: 'POST', query: { accion: 'cerrar', id }, body: { efectivo_contado, nota } }),

  // Reportes (solo ADMIN)
  reporteVentas: (periodo: Periodo, fecha: string) =>
    request<ReporteVentas>('reportes.php', { query: { tipo: 'ventas', periodo, fecha } }),
  reporteInventario: (periodo: Periodo, fecha: string) =>
    request<ReporteInventario>('reportes.php', { query: { tipo: 'inventario', periodo, fecha } }),
};

export function mensajeError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return 'Ocurrió un error inesperado.';
}
