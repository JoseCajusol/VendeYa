import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FilaMenu, Insignia, Seccion, Tarjeta } from '@/components/ui';
import { colors, spacing } from '@/constants/theme';
import { api } from '@/services/api';
import { estadoPermiso, MENSAJE_PERMISO, type EstadoPermiso } from '@/services/notificaciones';
import { useSesion } from '@/store/useSesion';
import type { Caja } from '@/types';
import { hora, moneda, plural } from '@/utils/format';

export default function MasScreen() {
  const usuario = useSesion((s) => s.sesion?.usuario);
  const cerrarSesion = useSesion((s) => s.cerrarSesion);
  const esAdmin = usuario?.rol === 'ADMIN';
  const [permiso, setPermiso] = useState<EstadoPermiso | null>(null);
  const [deuda, setDeuda] = useState<{ clientes: number; total: number } | null>(null);
  // undefined = no se pudo consultar; null = caja cerrada
  const [caja, setCaja] = useState<Caja | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      estadoPermiso().then(setPermiso).catch(() => setPermiso(null));
      api
        .deudores()
        .then((d) => setDeuda({ clientes: d.length, total: d.reduce((t, x) => t + x.deuda, 0) }))
        .catch(() => setDeuda(null));
      api
        .miCaja()
        .then(setCaja)
        .catch(() => setCaja(undefined));
    }, []),
  );

  const salir = () =>
    Alert.alert(
      'Cerrar sesión',
      caja
        ? 'Tu caja sigue ABIERTA. Puedes salir y continuar luego con la misma caja, o cerrarla primero en Más > Caja.\n\n¿Salir de todos modos?'
        : '¿Seguro que quieres salir? El carrito actual se vaciará.',
      [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: () => cerrarSesion() },
    ]);

  if (!usuario) return null;

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl * 2 }}>
      <Tarjeta estilo={styles.usuario}>
        <View style={styles.avatar}>
          <Text style={styles.avatarTexto}>{usuario.nombre.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>{usuario.nombre}</Text>
          <Text style={{ color: colors.textMuted }}>@{usuario.usuario}</Text>
          <Insignia
            texto={esAdmin ? 'Administrador' : 'Cajero'}
            color={esAdmin ? colors.primary : colors.yape}
            fondo={esAdmin ? colors.primarySoft : colors.yapeSoft}
          />
        </View>
      </Tarjeta>

      <Seccion titulo="Negocio" />
      <FilaMenu
        icono={caja ? 'lock-open-outline' : 'lock-closed-outline'}
        titulo="Caja"
        detalle={
          caja
            ? `Abierta desde las ${hora(caja.abierta_en)} · efectivo ${moneda(caja.resumen?.efectivo.esperado ?? 0)}`
            : caja === null
              ? 'Ábrela para empezar a vender'
              : 'Apertura, ingresos, egresos y cierre'
        }
        color={caja ? colors.success : caja === null ? colors.danger : colors.primary}
        derecha={
          caja !== undefined ? (
            <Insignia
              texto={caja ? 'Abierta' : 'Cerrada'}
              color={caja ? colors.success : colors.danger}
              fondo={caja ? colors.successSoft : colors.dangerSoft}
            />
          ) : undefined
        }
        onPress={() => router.push('/caja')}
      />
      <FilaMenu
        icono="people-outline"
        titulo="Fiados por cobrar"
        detalle={deuda ? (deuda.clientes ? `${plural(deuda.clientes, 'cliente')} ${deuda.clientes === 1 ? 'debe' : 'deben'} ${moneda(deuda.total)}` : 'Nadie te debe') : 'Clientes con deuda y abonos'}
        color={colors.warning}
        onPress={() => router.push('/fiado')}
      />
      <FilaMenu icono="business-outline" titulo="Proveedores" detalle="A quién le compras la mercadería" onPress={() => router.push('/proveedores')} />
      {esAdmin && (
        <FilaMenu icono="bar-chart-outline" titulo="Reportes y ganancias" detalle="Ventas, margen e inventario" onPress={() => router.navigate('/reportes')} />
      )}

      <Seccion titulo="Configuración" />
      <FilaMenu
        icono="notifications-outline"
        titulo="Notificaciones"
        detalle="Stock bajo y productos por vencer"
        color={permiso === 'concedido' ? colors.success : colors.danger}
        derecha={
          permiso ? (
            <Insignia
              texto={MENSAJE_PERMISO[permiso]}
              color={permiso === 'concedido' ? colors.success : colors.danger}
              fondo={permiso === 'concedido' ? colors.successSoft : colors.dangerSoft}
            />
          ) : undefined
        }
        onPress={() => router.push('/notificaciones')}
      />
      {esAdmin && <FilaMenu icono="people-circle-outline" titulo="Usuarios" detalle="Cajeros, administradores y contraseñas" onPress={() => router.push('/usuarios')} />}
      <FilaMenu
        icono="settings-outline"
        titulo="Ajustes"
        detalle={esAdmin ? 'Servidor, datos del negocio, Yape y Plin' : 'Conexión con el servidor'}
        onPress={() => router.push('/ajustes')}
      />
      <FilaMenu icono="key-outline" titulo="Mi cuenta" detalle="Cambiar mi contraseña" onPress={() => router.push('/cuenta')} />
      <FilaMenu icono="log-out-outline" titulo="Cerrar sesión" color={colors.danger} onPress={salir} />

      <View style={{ alignItems: 'center', marginTop: spacing.lg, gap: 2 }}>
        <Ionicons name="storefront-outline" size={18} color={colors.textMuted} />
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>VendeYa v{Constants.expoConfig?.version ?? '1.1.0'}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  usuario: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarTexto: { color: '#fff', fontSize: 24, fontWeight: '900' },
});
