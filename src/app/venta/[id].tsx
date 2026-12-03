import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Boton, Campo, Chip, EstadoVacio, Insignia, Tarjeta } from '@/components/ui';
import { infoMetodo } from '@/constants/pagos';
import { colors, radius, spacing } from '@/constants/theme';
import { api, mensajeError } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';
import { useEsAdmin } from '@/store/useSesion';
import type { Venta } from '@/types';
import { fechaHora, moneda } from '@/utils/format';
import { compartirTicket } from '@/utils/pdf';

const MOTIVOS_ANULACION = ['Error al cobrar', 'Cliente devolvió', 'Venta duplicada'];

export default function VentaDetalleScreen() {
  const { id, nueva } = useLocalSearchParams<{ id: string; nueva?: string }>();
  const config = useAppStore((s) => s.config);
  const datosCambiaron = useAppStore((s) => s.datosCambiaron);
  const esAdmin = useEsAdmin();
  const [venta, setVenta] = useState<Venta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setVenta(await api.venta(Number(id)));
      setError(null);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar]),
  );

  if (error) {
    return (
      <EstadoVacio icono="alert-circle-outline" titulo="No se pudo cargar la venta" mensaje={error}>
        <Boton titulo="Reintentar" onPress={cargar} />
      </EstadoVacio>
    );
  }
  if (!venta) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  const anulada = venta.estado === 'ANULADA';
  const metodo = infoMetodo(venta.metodo_pago);
  const abonado = (venta.abonos ?? []).reduce((t, a) => t + a.monto, 0);

  const compartir = async () => {
    try {
      await compartirTicket(venta, config);
    } catch (e) {
      Alert.alert('No se pudo generar el PDF', mensajeError(e));
    }
  };

  const confirmarAnulacion = () => {
    const texto = (motivo ?? '').trim();
    if (texto.length < 3) {
      Alert.alert('Motivo', 'Escribe o elige el motivo de la anulación.');
      return;
    }
    Alert.alert(
      'Anular venta',
      `¿Anular ${venta.codigo} por ${moneda(venta.total)}? Los productos volverán al inventario.` +
        (abonado > 0 ? `\n\nEl cliente ya abonó ${moneda(abonado)}: devuélveselo.` : ''),
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, anular',
          style: 'destructive',
          onPress: async () => {
            setAnulando(true);
            try {
              setVenta(await api.anularVenta(venta.id, texto));
              setMotivo(null);
              await datosCambiaron();
            } catch (e) {
              Alert.alert('No se pudo anular', mensajeError(e));
            } finally {
              setAnulando(false);
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
      {nueva === '1' && !anulada && (
        <View style={styles.exito}>
          <Ionicons name="checkmark-circle" size={40} color={colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.success }}>¡Venta registrada!</Text>
            <Text style={{ color: colors.text }}>
              {venta.metodo_pago === 'FIADO' ? `Quedó como deuda de ${venta.cliente ?? 'el cliente'}.` : 'El inventario ya fue actualizado.'}
            </Text>
          </View>
        </View>
      )}

      <Tarjeta>
        <View style={{ alignItems: 'center', marginBottom: spacing.md }}>
          <Text style={styles.negocio}>{config?.nombre_negocio ?? 'VendeYa'}</Text>
          {config?.ruc ? <Text style={styles.muted}>RUC {config.ruc}</Text> : null}
          {config?.direccion ? <Text style={styles.muted}>{config.direccion}</Text> : null}
        </View>
        <View style={styles.fila}>
          <Text style={styles.codigo}>{venta.codigo}</Text>
          {anulada ? (
            <Insignia texto="ANULADA" color={colors.danger} fondo={colors.dangerSoft} />
          ) : (
            <Insignia texto="COMPLETADA" color={colors.success} fondo={colors.successSoft} />
          )}
        </View>
        <Text style={styles.muted}>
          {fechaHora(venta.fecha)}
          {venta.vendedor ? ` · Atendió: ${venta.vendedor}` : ''}
        </Text>
        {venta.cliente ? <Text style={styles.muted}>Cliente: {venta.cliente}</Text> : null}

        <View style={styles.separador} />
        {(venta.items ?? []).map((i) => (
          <View key={i.id} style={[styles.fila, { marginBottom: spacing.sm }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', color: colors.text }}>{i.nombre_producto}</Text>
              <Text style={styles.muted}>
                {i.cantidad} × {moneda(i.precio_unitario)}
              </Text>
            </View>
            <Text style={{ fontWeight: '700', color: colors.text }}>{moneda(i.subtotal)}</Text>
          </View>
        ))}
        <View style={styles.separador} />

        <View style={styles.fila}>
          <Text style={styles.totalTexto}>TOTAL</Text>
          <Text style={styles.totalTexto}>{moneda(venta.total)}</Text>
        </View>
        <View style={[styles.fila, { marginTop: spacing.sm }]}>
          <Text style={styles.muted}>Método de pago</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name={metodo.icono} size={16} color={metodo.color} />
            <Text style={{ fontWeight: '700', color: metodo.color }}>{metodo.titulo}</Text>
          </View>
        </View>
        {venta.metodo_pago === 'EFECTIVO' && (
          <>
            <Fila etiqueta="Recibido" valor={moneda(venta.monto_recibido ?? venta.total)} />
            <Fila etiqueta="Vuelto" valor={moneda(venta.vuelto ?? 0)} />
          </>
        )}
        {venta.operacion ? <Fila etiqueta="N.º de operación" valor={venta.operacion} /> : null}
        {venta.metodo_pago === 'FIADO' && !anulada && (
          <>
            <Fila etiqueta="Abonado" valor={moneda(abonado)} />
            <View style={styles.fila}>
              <Text style={{ fontWeight: '800', color: colors.warning }}>Saldo pendiente</Text>
              <Text style={{ fontWeight: '900', color: venta.saldo_pendiente > 0 ? colors.warning : colors.success }}>
                {venta.saldo_pendiente > 0 ? moneda(venta.saldo_pendiente) : 'Pagado'}
              </Text>
            </View>
          </>
        )}
        {anulada && (
          <View style={styles.anulada}>
            <Text style={{ color: colors.danger, fontWeight: '700' }}>
              Anulada el {venta.anulada_en ? fechaHora(venta.anulada_en) : '—'}
              {venta.anulada_por_nombre ? ` por ${venta.anulada_por_nombre}` : ''}
            </Text>
            {venta.motivo_anulacion ? <Text style={{ color: colors.text }}>Motivo: {venta.motivo_anulacion}</Text> : null}
          </View>
        )}
      </Tarjeta>

      {(venta.abonos ?? []).length > 0 && (
        <Tarjeta>
          <Text style={{ fontWeight: '800', color: colors.text, marginBottom: spacing.sm }}>Abonos</Text>
          {venta.abonos!.map((a) => (
            <View key={a.id} style={[styles.fila, { marginBottom: 6 }]}>
              <Text style={styles.muted}>
                {fechaHora(a.fecha)} · {infoMetodo(a.metodo_pago).titulo}
                {a.usuario ? ` · ${a.usuario}` : ''}
              </Text>
              <Text style={{ fontWeight: '700', color: colors.success }}>{moneda(a.monto)}</Text>
            </View>
          ))}
        </Tarjeta>
      )}

      <Boton titulo="Compartir ticket (PDF)" icono="share-social-outline" variante="secundario" onPress={compartir} />
      {venta.metodo_pago === 'FIADO' && !anulada && venta.saldo_pendiente > 0 && venta.cliente_id && (
        <Boton
          titulo="Registrar abono"
          icono="cash-outline"
          estilo={{ backgroundColor: colors.warning }}
          onPress={() => router.push({ pathname: '/fiado/[clienteId]', params: { clienteId: String(venta.cliente_id) } })}
        />
      )}
      {nueva === '1' && <Boton titulo="Nueva venta" icono="cart-outline" onPress={() => router.back()} />}

      {esAdmin && !anulada && (
        <Tarjeta estilo={{ borderColor: '#FECACA' }}>
          {motivo === null ? (
            <Boton titulo="Anular venta" icono="close-circle-outline" variante="peligroContorno" estilo={{ minHeight: 40 }} onPress={() => setMotivo('')} />
          ) : (
            <>
              <Text style={{ fontWeight: '800', color: colors.danger, marginBottom: spacing.sm }}>Anular {venta.codigo}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm }}>
                {MOTIVOS_ANULACION.map((m) => (
                  <Chip key={m} texto={m} activo={motivo === m} onPress={() => setMotivo(m)} />
                ))}
              </View>
              <Campo etiqueta="Motivo" value={motivo} onChangeText={setMotivo} placeholder="¿Por qué se anula?" maxLength={255} />
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Boton titulo="Cancelar" variante="secundario" onPress={() => setMotivo(null)} estilo={{ flex: 1 }} />
                <Boton titulo="Anular" icono="close-circle" variante="peligro" cargando={anulando} onPress={confirmarAnulacion} estilo={{ flex: 1 }} />
              </View>
            </>
          )}
        </Tarjeta>
      )}
    </ScrollView>
  );
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <View style={styles.fila}>
      <Text style={styles.muted}>{etiqueta}</Text>
      <Text style={{ color: colors.text }}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  exito: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.successSoft,
    padding: spacing.lg,
    borderRadius: 16,
  },
  negocio: { fontSize: 18, fontWeight: '800', color: colors.text },
  muted: { color: colors.textMuted, fontSize: 13 },
  fila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  codigo: { fontSize: 16, fontWeight: '800', color: colors.text },
  separador: { height: 1, backgroundColor: colors.border, marginVertical: spacing.md },
  totalTexto: { fontSize: 20, fontWeight: '900', color: colors.text },
  anulada: { marginTop: spacing.md, padding: spacing.md, backgroundColor: colors.dangerSoft, borderRadius: radius.md, gap: 2 },
});
