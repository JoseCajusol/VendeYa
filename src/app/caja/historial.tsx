import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { infoDiferencia } from '@/components/ResumenCaja';
import { Boton, EstadoVacio, Insignia } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { api, mensajeError } from '@/services/api';
import { useSesion } from '@/store/useSesion';
import type { Caja } from '@/types';
import { fechaHora, hora, moneda } from '@/utils/format';

export default function HistorialCajasScreen() {
  const esAdmin = useSesion((s) => s.sesion?.usuario.rol === 'ADMIN');
  const [cajas, setCajas] = useState<Caja[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setCajas(await api.historialCajas());
      setError(null);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setRefrescando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar]),
  );

  if (error) {
    return (
      <EstadoVacio icono="cloud-offline-outline" titulo="No se pudo cargar el historial" mensaje={error}>
        <Boton titulo="Reintentar" onPress={cargar} />
      </EstadoVacio>
    );
  }
  if (!cajas) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  return (
    <FlatList
      data={cajas}
      keyExtractor={(c) => String(c.id)}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1 }}
      refreshControl={<RefreshControl refreshing={refrescando} onRefresh={() => { setRefrescando(true); cargar(); }} />}
      ListHeaderComponent={
        <Text style={styles.ayuda}>{esAdmin ? 'Cajas de todos los usuarios (las 60 más recientes).' : 'Tus cajas (hasta las 60 más recientes).'}</Text>
      }
      ListEmptyComponent={<EstadoVacio icono="file-tray-outline" titulo="Aún no hay cajas" mensaje="Cuando abras tu primera caja aparecerá aquí." />}
      renderItem={({ item: c }) => {
        const abierta = c.estado === 'ABIERTA';
        const dif = c.diferencia !== null ? infoDiferencia(c.diferencia) : null;
        return (
          <Pressable
            onPress={() => router.push({ pathname: '/caja/[id]', params: { id: String(c.id) } })}
            style={({ pressed }) => [styles.fila, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name={abierta ? 'lock-open' : 'lock-closed'} size={22} color={abierta ? colors.success : colors.textMuted} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.titulo}>
                Caja #{c.id} · {c.usuario}
              </Text>
              <Text style={styles.detalle}>
                {fechaHora(c.abierta_en)}
                {c.cerrada_en ? ` → ${hora(c.cerrada_en)}` : ''} · ventas {moneda(c.total_ventas ?? 0)}
              </Text>
            </View>
            {abierta ? (
              <Insignia texto="Abierta" color={colors.success} fondo={colors.successSoft} />
            ) : dif ? (
              <Insignia texto={dif.texto} color={dif.color} fondo={dif.fondo} />
            ) : null}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  ayuda: { color: colors.textMuted, fontSize: 13, marginBottom: spacing.xs },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  titulo: { fontWeight: '800', color: colors.text },
  detalle: { fontSize: 12, color: colors.textMuted },
});
