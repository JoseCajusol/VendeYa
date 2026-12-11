import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { ErrorConexion, EstadoVacio, Insignia } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { api, mensajeError } from '@/services/api';
import type { Deudor } from '@/types';
import { haceDias, moneda, plural } from '@/utils/format';

export default function FiadosScreen() {
  const [deudores, setDeudores] = useState<Deudor[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setDeudores(await api.deudores());
      setError(null);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar]),
  );

  const total = deudores.reduce((t, d) => t + d.deuda, 0);

  return (
    <View style={{ flex: 1 }}>
      {error && <ErrorConexion mensaje={error} onReintentar={cargar} />}
      <FlatList
        data={deudores}
        keyExtractor={(d) => String(d.cliente_id)}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
        refreshControl={<RefreshControl refreshing={cargando} onRefresh={cargar} colors={[colors.primary]} />}
        ListHeaderComponent={
          deudores.length > 0 ? (
            <View style={styles.resumen}>
              <Text style={{ color: '#FEF3C7', fontSize: 12 }}>Total por cobrar</Text>
              <Text style={styles.resumenTotal}>{moneda(total)}</Text>
              <Text style={{ color: '#fff' }}>{plural(deudores.length, 'cliente')} con deuda</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: d }) => (
          <Pressable
            style={styles.item}
            onPress={() => router.push({ pathname: '/fiado/[clienteId]', params: { clienteId: String(d.cliente_id), nombre: d.cliente } })}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarTexto}>{d.cliente.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.nombre} numberOfLines={1}>
                {d.cliente}
              </Text>
              <Text style={styles.detalle}>
                {d.tipo_documento} {d.numero_documento} · {plural(d.ventas, 'venta')}
              </Text>
              {d.dias >= 15 ? (
                <Insignia texto={`Debe hace ${d.dias} días`} color={colors.danger} fondo={colors.dangerSoft} />
              ) : (
                <Text style={styles.detalle}>Debe desde {haceDias(d.dias)}</Text>
              )}
            </View>
            <Text style={styles.deuda}>{moneda(d.deuda)}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        )}
        ListEmptyComponent={
          !cargando && !error ? (
            <EstadoVacio
              icono="happy-outline"
              titulo="Nadie te debe"
              mensaje="Cuando vendas con el método Fiado, el cliente aparecerá aquí hasta que termine de pagar."
            />
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  resumen: { backgroundColor: colors.warning, borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.sm },
  resumenTotal: { color: '#fff', fontSize: 28, fontWeight: '900' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.warningSoft, alignItems: 'center', justifyContent: 'center' },
  avatarTexto: { color: colors.warning, fontWeight: '900', fontSize: 18 },
  nombre: { fontSize: 15, fontWeight: '700', color: colors.text },
  detalle: { fontSize: 12, color: colors.textMuted },
  deuda: { fontSize: 16, fontWeight: '900', color: colors.warning },
});
