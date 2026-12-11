import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/constants/theme';
import { useAppStore } from '@/store/useAppStore';
import { useSesion } from '@/store/useSesion';

export default function RootLayout() {
  const inicializar = useAppStore((s) => s.inicializar);
  const iniciado = useAppStore((s) => s.iniciado);
  const restaurar = useSesion((s) => s.restaurar);
  const restaurando = useSesion((s) => s.restaurando);
  const conSesion = useSesion((s) => s.sesion !== null);
  const esAdmin = useSesion((s) => s.sesion?.usuario.rol === 'ADMIN');
  // Android dibuja la app detrás de la barra de navegación (edge-to-edge): se reserva ese espacio
  // para que los botones del final de cada pantalla no queden tapados.
  const { bottom } = useSafeAreaInsets();
  const sinMargen = { contentStyle: { backgroundColor: colors.background, paddingBottom: 0 } };

  useEffect(() => {
    // Primero la URL del servidor, luego la sesión guardada (que necesita esa URL para validarse)
    inicializar().then(restaurar);
  }, [inicializar, restaurar]);

  if (!iniciado || restaurando) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, gap: 16 }}>
        <StatusBar style="light" />
        <Text style={{ color: '#fff', fontSize: 34, fontWeight: '900' }}>VendeYa</Text>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.primary },
          headerTintColor: '#fff',
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.background, paddingBottom: bottom },
        }}
      >
        {/* Sin sesión solo existe el login: las demás rutas no se pueden abrir (ni con un enlace de notificación) */}
        <Stack.Protected guard={!conSesion}>
          <Stack.Screen name="login" options={{ headerShown: false, ...sinMargen }} />
        </Stack.Protected>

        <Stack.Protected guard={conSesion}>
          {/* La barra de pestañas y el escáner ya manejan su propio margen inferior */}
          <Stack.Screen name="(tabs)" options={{ headerShown: false, ...sinMargen }} />
          <Stack.Screen
            name="escaner"
            options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom', ...sinMargen }}
          />
          <Stack.Screen name="cobrar" options={{ title: 'Cobrar' }} />
          <Stack.Screen name="movimiento/[id]" options={{ title: 'Movimiento de stock' }} />
          <Stack.Screen name="venta/[id]" options={{ title: 'Detalle de venta' }} />
          <Stack.Screen name="mas" options={{ title: 'Más opciones' }} />
          <Stack.Screen name="ajustes" options={{ title: 'Ajustes' }} />
          <Stack.Screen name="notificaciones" options={{ title: 'Notificaciones' }} />
          <Stack.Screen name="fiado/index" options={{ title: 'Fiados por cobrar' }} />
          <Stack.Screen name="fiado/[clienteId]" options={{ title: 'Deuda del cliente' }} />
          <Stack.Screen name="proveedores" options={{ title: 'Proveedores' }} />
          <Stack.Screen name="cuenta" options={{ title: 'Mi cuenta' }} />
          <Stack.Screen name="caja/index" options={{ title: 'Mi caja' }} />
          <Stack.Screen name="caja/historial" options={{ title: 'Historial de cajas' }} />
          <Stack.Screen name="caja/[id]" options={{ title: 'Caja' }} />

          {/* Pantallas solo para el administrador */}
          <Stack.Protected guard={esAdmin}>
            <Stack.Screen name="producto/[id]" options={{ title: 'Producto' }} />
            <Stack.Screen name="usuarios" options={{ title: 'Usuarios' }} />
          </Stack.Protected>
        </Stack.Protected>
      </Stack>
    </>
  );
}
