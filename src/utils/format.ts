import type { Cliente, Periodo } from '@/types';

export function moneda(valor: number, simbolo = 'S/') {
  return `${simbolo} ${valor.toFixed(2)}`;
}

/** Fecha local en formato AAAA-MM-DD (lo que espera la API). */
export function fechaISO(d: Date = new Date()) {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Convierte "AAAA-MM-DD" a Date local (sin problemas de zona horaria). */
export function parseFechaISO(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** "2026-11-03 20:02:52" -> "03/11/2026 20:02" */
export function fechaHora(mysql: string) {
  const [f, h = ''] = mysql.split(' ');
  const [y, m, d] = f.split('-');
  return `${d}/${m}/${y} ${h.slice(0, 5)}`.trim();
}

export function hora(mysql: string) {
  return (mysql.split(' ')[1] ?? '').slice(0, 5);
}

export function fechaCorta(mysql: string) {
  const [y, m, d] = mysql.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** Mueve la fecha un periodo hacia adelante (+1) o atrás (-1). */
export function moverFecha(iso: string, periodo: Periodo, paso: 1 | -1) {
  const d = parseFechaISO(iso);
  if (periodo === 'diario') d.setDate(d.getDate() + paso);
  if (periodo === 'semanal') d.setDate(d.getDate() + 7 * paso);
  if (periodo === 'mensual') {
    d.setDate(1);
    d.setMonth(d.getMonth() + paso);
  }
  if (periodo === 'anual') d.setFullYear(d.getFullYear() + paso);
  return fechaISO(d);
}

/** Inicio del periodo actual, para filtros rápidos del historial. */
export function inicioDe(periodo: 'hoy' | 'semana' | 'mes') {
  const d = new Date();
  if (periodo === 'semana') {
    const dia = (d.getDay() + 6) % 7; // lunes = 0
    d.setDate(d.getDate() - dia);
  }
  if (periodo === 'mes') d.setDate(1);
  return fechaISO(d);
}

/** Acepta "12,50" o "12.50" y devuelve número o NaN. */
export function aNumero(texto: string) {
  const limpio = texto.replace(',', '.').trim();
  return limpio === '' ? NaN : Number(limpio);
}

/** Nombre visible del cliente: razón social (RUC) o nombres y apellidos (DNI). */
export function nombreCliente(c: Pick<Cliente, 'razon_social' | 'nombres' | 'apellido_paterno' | 'apellido_materno' | 'numero_documento'>) {
  return c.razon_social || [c.nombres, c.apellido_paterno, c.apellido_materno].filter(Boolean).join(' ') || c.numero_documento;
}

/** "AAAA-MM-DD" -> "DD/MM/AAAA" para mostrar en un campo de texto. */
export function isoADmy(iso: string | null) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/**
 * "DD/MM/AAAA" -> "AAAA-MM-DD". Devuelve null si está vacío y undefined si la fecha no existe
 * (por ejemplo 31/02/2027), para poder mostrar el error en el formulario.
 */
export function dmyAIso(texto: string): string | null | undefined {
  const t = texto.trim();
  if (!t) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (!m) return undefined;
  const [d, mes, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(y, mes - 1, d);
  if (f.getFullYear() !== y || f.getMonth() !== mes - 1 || f.getDate() !== d) return undefined;
  return fechaISO(f);
}

/** Inserta las barras mientras se escribe: "1503" -> "15/03". */
export function mascaraFecha(texto: string) {
  const n = texto.replace(/\D/g, '').slice(0, 8);
  if (n.length <= 2) return n;
  if (n.length <= 4) return `${n.slice(0, 2)}/${n.slice(2)}`;
  return `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4)}`;
}

/** Nombre de la unidad según la cantidad: 1 → "unidad", 24 → "unidades"; "kg" no cambia. */
export function nombreUnidad(n: number, unidad = 'unidad') {
  if (n === 1 || ['kg', 'g', 'l', 'ml'].includes(unidad.toLowerCase())) return unidad;
  return /[aeiou]$/i.test(unidad) ? `${unidad}s` : `${unidad}es`;
}

/** "1 unidad", "24 unidades", "3 kg" */
export const cantidadConUnidad = (n: number, unidad?: string) => `${n} ${nombreUnidad(n, unidad)}`;

/** "1 venta", "3 ventas" */
export const plural = (n: number, singular: string, pluralTexto = `${singular}s`) => `${n} ${n === 1 ? singular : pluralTexto}`;

/** 0 → 'hoy', 1 → 'hace 1 día', n → 'hace n días' */
export const haceDias = (n: number) => (n <= 0 ? 'hoy' : `hace ${plural(n, 'día', 'días')}`);
