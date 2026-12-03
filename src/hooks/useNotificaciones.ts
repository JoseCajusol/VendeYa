import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Alert } from 'react-native';

import {
  configurarCanales,
  disponible,
  estadoPermiso,
  pedirPermiso,
  programarVencimientos,
  resumenVencimientosDelDia,
} from '@/services/notificaciones';
import { useAppStore } from '@/store/useAppStore';

/**
 * Se monta una sola vez (en el layout de las pestañas, ya con sesión iniciada):
 *  - crea los canales de Android,
 *  - abre la pantalla indicada al tocar una notificación (data.url),
 *  - reprograma los avisos de vencimiento cada vez que cambian los productos o los días de aviso.
 */
export function useNotificaciones() {
  const productos = useAppStore((s) => s.productos);
  const diasAviso = useAppStore((s) => s.config?.dias_aviso_vencimiento ?? 7);

  useEffect(() => {
    if (!disponible) return;
    configurarCanales().catch(() => undefined);

    // Primera vez: explicar para qué sirve antes de que Android muestre su diálogo de permiso
    estadoPermiso()
      .then((p) => {
        if (p !== 'sin-preguntar') return;
        Alert.alert(
          'Avisos de tu inventario',
          'VendeYa puede avisarte cuando un producto se esté acabando o esté por vencer, aunque la app esté cerrada. ¿Activamos las notificaciones?',
          [
            { text: 'Ahora no', style: 'cancel' },
            {
              text: 'Activar',
              onPress: async () => {
                try {
                  if ((await pedirPermiso()) !== 'concedido') return;
                  const s = useAppStore.getState();
                  await programarVencimientos(s.productos, s.config?.dias_aviso_vencimiento ?? 7);
                } catch (e) {
                  console.warn('[notificaciones] No se pudo activar', e);
                }
              },
            },
          ],
        );
      })
      .catch(() => undefined);

    const abrir = (r: Notifications.NotificationResponse | null) => {
      const url = r?.notification.request.content.data?.url;
      if (typeof url === 'string') router.push(url as Href);
    };
    // Si la app estaba cerrada y se abrió tocando la notificación
    Notifications.getLastNotificationResponseAsync().then(abrir).catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(abrir);
    return () => sub.remove();
  }, []);

  // Solo reprogramar cuando cambia algo relevante (id, fecha o stock), no en cada render
  const firma = useMemo(
    () =>
      productos
        .filter((p) => p.fecha_vencimiento)
        .map((p) => `${p.id}:${p.fecha_vencimiento}:${p.stock > 0 ? 1 : 0}`)
        .join('|'),
    [productos],
  );

  useEffect(() => {
    if (!disponible || productos.length === 0) return;
    const t = setTimeout(() => {
      const lista = useAppStore.getState().productos;
      programarVencimientos(lista, diasAviso)
        .then(() => resumenVencimientosDelDia(lista, diasAviso))
        .catch(() => undefined);
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firma, diasAviso]);
}
