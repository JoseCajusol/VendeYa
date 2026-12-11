import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Boton, Campo, Chip, EstadoVacio, Tarjeta } from '@/components/ui';
import { METODOS } from '@/constants/pagos';
import { colors, radius, spacing } from '@/constants/theme';
import { api, ApiError, mensajeError } from '@/services/api';
import type { MetodoAbono, VentaPendiente } from '@/types';
import { aNumero, fechaCorta, haceDias, moneda } from '@/utils/format';

const METODOS_ABONO = METODOS.filter((m) => m.metodo !== 'FIADO');

export default function DeudaClienteScreen() {
  const { clienteId, nombre } = useLocalSearchParams<{ clienteId: string; nombre?: string }>();
  const [ventas, setVentas] = useState<VentaPendiente[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seleccionada, setSeleccionada] = useState<VentaPendiente | null>(null);
  const [monto, setMonto] = useState('');
  const [metodo, setMetodo] = useState<MetodoAbono>('EFECTIVO');
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const lista = await api.ventasPendientes(Number(clienteId));
      setVentas(lista);
      setError(null);
      // Se propone la deuda más antigua para abonar primero
      setSeleccionada((s) => lista.find((v) => v.id === s?.id) ?? lista[0] ?? null);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, [clienteId]);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar]),
  );

  if (error) {
    return (
      <EstadoVacio icono="cloud-offline-outline" titulo="No se pudo cargar la deuda" mensaje={error}>
        <Boton titulo="Reintentar" onPress={cargar} />
      </EstadoVacio>
    );
  }
  if (!ventas) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  const total = ventas.reduce((t, v) => t + v.saldo_pendiente, 0);
  const n = aNumero(monto);
  const montoValido = Number.isFinite(n) && n > 0 && seleccionada !== null && n <= seleccionada.saldo_pendiente + 0.001;

  const abonar = async () => {
    if (!seleccionada) return;
    if (!montoValido) {
      Alert.alert('Monto', `Ingresa un monto entre S/ 0.01 y ${moneda(seleccionada.saldo_pendiente)}.`);
      return;
    }
    setGuardando(true);
    try {
      const r = await api.registrarAbono(seleccionada.id, Math.round(n * 100) / 100, metodo);
      setMonto('');
      Alert.alert(
        'Abono registrado',
        r.saldo_pendiente > 0 ? `Queda por pagar ${moneda(r.saldo_pendiente)} de ${seleccionada.codigo}.` : `${seleccionada.codigo} quedó pagada.`,
      );
      await cargar();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && /caja/i.test(e.message)) {
        Alert.alert('Caja cerrada', e.message, [
          { text: 'Ahora no', style: 'cancel' },
          { text: 'Abrir caja', onPress: () => router.push('/caja') },
        ]);
        return;
      }
      Alert.alert('No se pudo registrar el abono', mensajeError(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Stack.Screen options={{ title: nombre ?? 'Deuda del cliente' }} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        <View style={styles.total}>
          <Text style={{ color: '#FEF3C7' }}>Deuda total</Text>
          <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900' }}>{moneda(total)}</Text>
        </View>

        {ventas.length === 0 ? (
          <EstadoVacio icono="checkmark-done-circle-outline" titulo="Todo pagado" mensaje="Este cliente ya no tiene deudas pendientes.">
            <Boton titulo="Volver" onPress={() => router.back()} />
          </EstadoVacio>
        ) : (
          <>
            <Text style={styles.subtitulo}>Elige la venta a la que abona</Text>
            {ventas.map((v) => {
              const activa = seleccionada?.id === v.id;
              return (
                <Pressable key={v.id} onPress={() => setSeleccionada(v)} style={[styles.venta, activa && styles.ventaActiva]}>
                  <Ionicons name={activa ? 'radio-button-on' : 'radio-button-off'} size={20} color={activa ? colors.warning : colors.textMuted} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: colors.text }}>{v.codigo}</Text>
                    <Text style={styles.detalle}>
                      {fechaCorta(v.fecha)} · total {moneda(v.total)} · {haceDias(v.dias)}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: '900', color: colors.warning }}>{moneda(v.saldo_pendiente)}</Text>
                  <Pressable onPress={() => router.push({ pathname: '/venta/[id]', params: { id: String(v.id) } })} hitSlop={8}>
                    <Ionicons name="receipt-outline" size={20} color={colors.primary} />
                  </Pressable>
                </Pressable>
              );
            })}

            {seleccionada && (
              <Tarjeta>
                <Text style={styles.subtitulo}>Abono a {seleccionada.codigo}</Text>
                <Campo
                  etiqueta="Monto"
                  value={monto}
                  onChangeText={setMonto}
                  keyboardType="decimal-pad"
                  placeholder={seleccionada.saldo_pendiente.toFixed(2)}
                  error={monto.trim() && !montoValido ? `Máximo ${moneda(seleccionada.saldo_pendiente)}` : undefined}
                />
                <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
                  <Chip texto="Todo" activo={false} onPress={() => setMonto(seleccionada.saldo_pendiente.toFixed(2))} />
                  <Chip texto="La mitad" activo={false} onPress={() => setMonto((seleccionada.saldo_pendiente / 2).toFixed(2))} />
                </View>
                <Text style={styles.etiqueta}>Paga con</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>
                  {METODOS_ABONO.map((m) => (
                    <Chip key={m.metodo} texto={m.titulo} icono={m.icono} activo={metodo === m.metodo} onPress={() => setMetodo(m.metodo as MetodoAbono)} />
                  ))}
                </View>
                <Boton titulo="Registrar abono" icono="checkmark-circle" cargando={guardando} deshabilitado={!montoValido} onPress={abonar} />
              </Tarjeta>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  total: { backgroundColor: colors.warning, borderRadius: radius.lg, padding: spacing.lg },
  subtitulo: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: spacing.sm },
  etiqueta: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: 6 },
  venta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.border,
  },
  ventaActiva: { borderColor: colors.warning, backgroundColor: colors.warningSoft },
  detalle: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
