import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Diferencia, ResumenCaja } from '@/components/ResumenCaja';
import { Boton, Campo, EstadoVacio, Tarjeta } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { api, mensajeError } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';
import { useSesion } from '@/store/useSesion';
import type { Caja } from '@/types';
import { aNumero, fechaHora, moneda } from '@/utils/format';
import { compartirCierreCaja } from '@/utils/pdf';

export default function DetalleCajaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const config = useAppStore((s) => s.config);
  const usuario = useSesion((s) => s.sesion?.usuario);
  const [caja, setCaja] = useState<Caja | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [contado, setContado] = useState('');
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [compartiendo, setCompartiendo] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setCaja(await api.caja(Number(id)));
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
      <EstadoVacio icono="cloud-offline-outline" titulo="No se pudo cargar la caja" mensaje={error}>
        <Boton titulo="Reintentar" onPress={cargar} />
      </EstadoVacio>
    );
  }
  if (!caja) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  const abierta = caja.estado === 'ABIERTA';
  // El administrador puede cerrar la caja que un cajero olvidó cerrar
  const puedeCerrarAjena = abierta && usuario?.rol === 'ADMIN' && caja.usuario_id !== usuario.id;
  const esperado = caja.resumen?.efectivo.esperado ?? 0;
  const contadoN = Math.round(aNumero(contado) * 100) / 100;
  const contadoValido = contado.trim() !== '' && Number.isFinite(contadoN) && contadoN >= 0;

  const compartir = async () => {
    setCompartiendo(true);
    try {
      await compartirCierreCaja(caja, config);
    } catch (e) {
      Alert.alert('No se pudo generar el PDF', mensajeError(e));
    } finally {
      setCompartiendo(false);
    }
  };

  const cerrarAjena = () =>
    Alert.alert('Cerrar caja de ' + caja.usuario, `Contado ${moneda(contadoN)} · debería haber ${moneda(esperado)}.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Cerrar caja',
        style: 'destructive',
        onPress: async () => {
          setGuardando(true);
          try {
            setCaja(await api.cerrarCaja(contadoN, nota.trim() || undefined, caja.id));
          } catch (e) {
            Alert.alert('No se pudo cerrar la caja', mensajeError(e));
          } finally {
            setGuardando(false);
          }
        },
      },
    ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Stack.Screen options={{ title: `Caja #${caja.id}` }} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }} keyboardShouldPersistTaps="handled">
        <View style={[styles.cabecera, { backgroundColor: abierta ? colors.primary : colors.text }]}>
          <Ionicons name={abierta ? 'lock-open' : 'lock-closed'} size={26} color="#fff" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.cabeceraTitulo}>
              {abierta ? 'Caja abierta' : 'Caja cerrada'} · {caja.usuario}
            </Text>
            <Text style={styles.cabeceraTexto}>Apertura: {fechaHora(caja.abierta_en)} con {moneda(caja.monto_apertura)}</Text>
            {caja.cerrada_en && (
              <Text style={styles.cabeceraTexto}>
                Cierre: {fechaHora(caja.cerrada_en)}
                {caja.cerrada_por_nombre && caja.cerrada_por_nombre !== caja.usuario ? ` por ${caja.cerrada_por_nombre}` : ''}
              </Text>
            )}
          </View>
        </View>

        {(caja.nota_apertura || caja.nota_cierre) && (
          <Tarjeta>
            {caja.nota_apertura ? <Text style={styles.nota}>Apertura: {caja.nota_apertura}</Text> : null}
            {caja.nota_cierre ? <Text style={styles.nota}>Cierre: {caja.nota_cierre}</Text> : null}
          </Tarjeta>
        )}

        <ResumenCaja caja={caja} />

        {puedeCerrarAjena && (
          <Tarjeta estilo={{ borderColor: colors.danger }}>
            <Text style={styles.subtitulo}>Cerrar esta caja</Text>
            <Text style={styles.ayuda}>{caja.usuario} no cerró su caja. Cuenta el efectivo y ciérrala en su lugar.</Text>
            <Campo etiqueta="Efectivo contado" value={contado} onChangeText={setContado} keyboardType="decimal-pad" placeholder={esperado.toFixed(2)} />
            {contadoValido && <Diferencia diferencia={Math.round((contadoN - esperado) * 100) / 100} />}
            <View style={{ height: spacing.md }} />
            <Campo etiqueta="Nota (opcional)" value={nota} onChangeText={setNota} maxLength={255} />
            <Boton titulo="Cerrar caja" icono="lock-closed" variante="peligro" cargando={guardando} deshabilitado={!contadoValido} onPress={cerrarAjena} />
          </Tarjeta>
        )}

        <Boton titulo={abierta ? 'Compartir resumen parcial (PDF)' : 'Compartir cierre de caja (PDF)'} icono="share-outline" variante="secundario" cargando={compartiendo} onPress={compartir} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radius.lg, padding: spacing.lg },
  cabeceraTitulo: { color: '#fff', fontSize: 17, fontWeight: '900' },
  cabeceraTexto: { color: '#E2E8F0', fontSize: 12 },
  subtitulo: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: spacing.sm },
  ayuda: { color: colors.textMuted, fontSize: 13, marginBottom: spacing.md },
  nota: { color: colors.text, fontSize: 13 },
});
