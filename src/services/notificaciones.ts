/**
 * Notificaciones locales de VendeYa (capacidad de la Unidad III).
 *
 * Necesidad del minimarket: el dueño no está mirando la pantalla de inventario todo el día.
 *  1. Stock bajo: al confirmar una venta que deja productos en el umbral o menos, llega un aviso
 *     inmediato al celular (aunque la app esté en segundo plano) para reponerlos.
 *  2. Vencimientos: cada producto con fecha de vencimiento programa un aviso a las 8:00 a. m.
 *     unos días antes de vencer (días configurables en Ajustes) y otro el mismo día.
 *
 * Son notificaciones LOCALES: las programa el propio celular, no necesitan servidor de push
 * ni internet, y siguen funcionando con la app cerrada.
 *
 * Caso adverso: si el usuario niega el permiso, la app no se rompe: los avisos se muestran
 * dentro de la app (Alert y tarjeta de stock bajo) y en Ajustes se explica cómo activarlo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import type { Producto } from '@/types';
import { fechaCorta, parseFechaISO, plural } from '@/utils/format';

export const CANAL_STOCK = 'stock-bajo';
export const CANAL_VENCIMIENTO = 'vencimientos';
const PREFIJO_VENCIMIENTO = 'venc-';
const CLAVE_PREFERENCIAS = 'vendeya.notificaciones';
const CLAVE_RESUMEN = 'vendeya.notificaciones.resumen';
const HORA_AVISO = 8;

export type EstadoPermiso = 'concedido' | 'denegado' | 'bloqueado' | 'sin-preguntar' | 'no-disponible';

export interface Preferencias {
  stockBajo: boolean;
  vencimientos: boolean;
}

const PREFERENCIAS_INICIALES: Preferencias = { stockBajo: true, vencimientos: true };

/** Las notificaciones del sistema no existen en la versión web. */
export const disponible = Platform.OS !== 'web';

if (disponible) {
  // Mostrar el aviso también cuando la app está abierta en primer plano
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Canales que sí se pudieron crear. Si Android (o Expo Go, que maneja los canales a su manera)
 * rechaza crear uno, la notificación se envía por el canal por defecto en lugar de fallar.
 */
const canalesListos = new Set<string>();

async function crearCanal(id: string, nombre: string, descripcion: string, importancia: Notifications.AndroidImportance) {
  try {
    await Notifications.setNotificationChannelAsync(id, { name: nombre, description: descripcion, importance: importancia });
    canalesListos.add(id);
  } catch (e) {
    console.log(`[notificaciones] No se pudo crear el canal "${id}"; se usará el canal por defecto.`, e);
  }
}

/** Android 8+ usa canales: el usuario puede silenciar uno sin perder el otro. Nunca lanza error. */
export async function configurarCanales() {
  if (Platform.OS !== 'android') return;
  // eslint-disable-next-line import/namespace -- el enum se re-exporta desde un archivo de tipos
  const { HIGH, DEFAULT } = Notifications.AndroidImportance;
  await crearCanal(CANAL_STOCK, 'Stock bajo', 'Productos que quedaron en el mínimo después de una venta', HIGH);
  await crearCanal(CANAL_VENCIMIENTO, 'Productos por vencer', 'Recordatorios antes de la fecha de vencimiento', DEFAULT);
}

/** channelId solo si el canal existe; si no, Android usa el canal por defecto. */
function canal(id: string): { channelId?: string } {
  return Platform.OS === 'android' && canalesListos.has(id) ? { channelId: id } : {};
}

function disparoInmediato(id: string): Notifications.NotificationTriggerInput {
  const c = canal(id);
  return c.channelId ? { channelId: c.channelId } : null;
}

export async function estadoPermiso(): Promise<EstadoPermiso> {
  if (!disponible) return 'no-disponible';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'concedido';
  if (p.status === 'undetermined') return 'sin-preguntar';
  return p.canAskAgain ? 'denegado' : 'bloqueado';
}

/**
 * Pide el permiso (Android 13+ muestra el diálogo del sistema).
 * Si el usuario lo bloqueó ("No volver a preguntar"), solo se puede activar desde los ajustes del teléfono.
 */
export async function pedirPermiso(): Promise<EstadoPermiso> {
  if (!disponible) return 'no-disponible';
  const actual = await estadoPermiso();
  if (actual === 'concedido' || actual === 'bloqueado') return actual;
  await configurarCanales(); // en Android el diálogo aparece al crear el primer canal
  const p = await Notifications.requestPermissionsAsync();
  if (p.granted) return 'concedido';
  return p.canAskAgain ? 'denegado' : 'bloqueado';
}

export function abrirAjustesDelTelefono() {
  return Linking.openSettings();
}

export async function leerPreferencias(): Promise<Preferencias> {
  try {
    const guardadas = await AsyncStorage.getItem(CLAVE_PREFERENCIAS);
    return guardadas ? { ...PREFERENCIAS_INICIALES, ...JSON.parse(guardadas) } : PREFERENCIAS_INICIALES;
  } catch {
    return PREFERENCIAS_INICIALES;
  }
}

export async function guardarPreferencias(p: Preferencias) {
  await AsyncStorage.setItem(CLAVE_PREFERENCIAS, JSON.stringify(p));
}

/**
 * Aviso inmediato de stock bajo después de una venta.
 * Devuelve false si no se pudo mostrar (sin permiso o desactivado) para que la pantalla
 * use el aviso dentro de la app como respaldo.
 */
export async function notificarStockBajo(alertas: { producto_id: number; nombre: string; stock: number }[]): Promise<boolean> {
  if (!disponible || alertas.length === 0) return false;
  const [permiso, prefs] = await Promise.all([estadoPermiso(), leerPreferencias()]);
  if (permiso !== 'concedido' || !prefs.stockBajo) return false;
  const agotados = alertas.filter((a) => a.stock === 0);
  const titulo =
    agotados.length > 0
      ? `🛑 ${agotados.length === 1 ? `"${agotados[0].nombre}" se agotó` : `${agotados.length} productos se agotaron`}`
      : `⚠️ ${alertas.length === 1 ? `Queda poco de "${alertas[0].nombre}"` : `${alertas.length} productos con stock bajo`}`;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: titulo,
        body: alertas.map((a) => `${a.nombre}: ${a.stock === 0 ? 'agotado' : `quedan ${a.stock}`}`).join('\n'),
        data: { url: '/inventario?filtro=bajo' },
      },
      trigger: disparoInmediato(CANAL_STOCK),
    });
    return true;
  } catch (e) {
    console.log('[notificaciones] No se pudo mostrar el aviso de stock bajo', e);
    return false; // la pantalla mostrará el aviso dentro de la app
  }
}

function fechaAviso(vence: string, diasAntes: number) {
  const d = parseFechaISO(vence);
  d.setDate(d.getDate() - diasAntes);
  d.setHours(HORA_AVISO, 0, 0, 0);
  return d;
}

/**
 * Reprograma los avisos de vencimiento a partir de la lista actual de productos.
 * Se cancelan los anteriores (por si cambió una fecha o se vendió todo) y se programan de nuevo.
 * Devuelve cuántos avisos quedaron programados.
 */
export async function programarVencimientos(productos: Producto[], diasAntes: number): Promise<number> {
  if (!disponible) return 0;
  const programadas = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    programadas
      .filter((n) => n.identifier.startsWith(PREFIJO_VENCIMIENTO))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  const [permiso, prefs] = await Promise.all([estadoPermiso(), leerPreferencias()]);
  if (permiso !== 'concedido' || !prefs.vencimientos) return 0;

  const ahora = Date.now();
  let total = 0;
  // Android permite ~500 alarmas por app: se limita a los 60 vencimientos más próximos con stock
  const conFecha = productos
    .filter((p) => p.fecha_vencimiento && p.stock > 0)
    .sort((a, b) => (a.fecha_vencimiento! < b.fecha_vencimiento! ? -1 : 1))
    .slice(0, 60);
  for (const p of conFecha) {
    const avisos: { id: string; fecha: Date; titulo: string; cuerpo: string }[] = [
      {
        id: `${PREFIJO_VENCIMIENTO}${p.id}-antes`,
        fecha: fechaAviso(p.fecha_vencimiento!, diasAntes),
        titulo: `📅 "${p.nombre}" vence en ${diasAntes} día${diasAntes === 1 ? '' : 's'}`,
        cuerpo: `Vence el ${fechaCorta(p.fecha_vencimiento!)} y tienes ${p.stock} ${p.unidad}. Ofrécelo o haz una promoción.`,
      },
      {
        id: `${PREFIJO_VENCIMIENTO}${p.id}-hoy`,
        fecha: fechaAviso(p.fecha_vencimiento!, 0),
        titulo: `⛔ "${p.nombre}" vence hoy`,
        cuerpo: `Retíralo de la venta y registra la salida por "Producto vencido".`,
      },
    ];
    for (const a of avisos) {
      if (a.fecha.getTime() <= ahora) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: a.id,
        content: { title: a.titulo, body: a.cuerpo, data: { url: `/movimiento/${p.id}` } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: a.fecha,
          ...canal(CANAL_VENCIMIENTO),
        },
      });
      total++;
    }
  }
  return total;
}

/**
 * Resumen inmediato (una vez al día) de lo que ya está dentro del plazo de aviso o vencido,
 * porque esos avisos programados ya pasaron.
 */
export async function resumenVencimientosDelDia(productos: Producto[], diasAntes: number): Promise<boolean> {
  if (!disponible) return false;
  const hoy = new Date().toDateString();
  if ((await AsyncStorage.getItem(CLAVE_RESUMEN)) === hoy) return false;
  const [permiso, prefs] = await Promise.all([estadoPermiso(), leerPreferencias()]);
  if (permiso !== 'concedido' || !prefs.vencimientos) return false;
  const proximos = productos.filter((p) => p.dias_para_vencer !== null && p.dias_para_vencer <= diasAntes && p.stock > 0);
  if (proximos.length === 0) return false;
  const vencidos = proximos.filter((p) => (p.dias_para_vencer ?? 0) < 0).length;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: vencidos > 0 ? `⛔ ${plural(vencidos, 'producto vencido', 'productos vencidos')} en tu inventario` : `📅 ${plural(proximos.length, 'producto')} por vencer`,
      body: proximos
        .slice(0, 5)
        .map((p) => `${p.nombre}: ${(p.dias_para_vencer ?? 0) < 0 ? 'vencido' : p.dias_para_vencer === 0 ? 'vence hoy' : `en ${plural(p.dias_para_vencer ?? 0, 'día', 'días')}`}`)
        .join('\n'),
      data: { url: '/inventario?filtro=vencer' },
    },
    trigger: disparoInmediato(CANAL_VENCIMIENTO),
  });
  await AsyncStorage.setItem(CLAVE_RESUMEN, hoy);
  return true;
}

/** Botón "Probar notificación" de Ajustes: sirve para la demostración y para verificar el permiso. */
export async function enviarPrueba(): Promise<EstadoPermiso> {
  const permiso = await pedirPermiso();
  if (permiso !== 'concedido') return permiso;
  await Notifications.scheduleNotificationAsync({
    content: { title: '✅ Notificaciones activas', body: 'VendeYa te avisará del stock bajo y de los productos por vencer.' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, ...canal(CANAL_STOCK) },
  });
  return permiso;
}

export async function cantidadProgramadas(): Promise<number> {
  if (!disponible) return 0;
  const todas = await Notifications.getAllScheduledNotificationsAsync();
  return todas.filter((n) => n.identifier.startsWith(PREFIJO_VENCIMIENTO)).length;
}

export const MENSAJE_PERMISO: Record<EstadoPermiso, string> = {
  concedido: 'Activadas',
  'sin-preguntar': 'Aún no diste permiso',
  denegado: 'Permiso denegado',
  bloqueado: 'Bloqueadas en el teléfono',
  'no-disponible': 'No disponibles en la versión web',
};
