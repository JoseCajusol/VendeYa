import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Diferencia, ResumenCaja } from '@/components/ResumenCaja';
import { Boton, Campo, Chip, EstadoVacio, Tarjeta } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { api, mensajeError } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';
import type { Caja, TipoMovimientoCaja } from '@/types';
import { compartirCierreCaja } from '@/utils/pdf';
import { aNumero, fechaHora, moneda } from '@/utils/format';

const MONTOS_APERTURA = [0, 20, 50, 100];

/** Convierte el texto del campo a soles con 2 decimales, o NaN si no es válido. */
const soles = (texto: string) => {
  const n = aNumero(texto);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

export default function MiCajaScreen() {
  const config = useAppStore((s) => s.config);
  // undefined = cargando, null = no hay caja abierta
  const [caja, setCaja] = useState<Caja | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Apertura
  const [apertura, setApertura] = useState('');
  const [notaApertura, setNotaApertura] = useState('');
  // Ingreso / egreso
  const [tipoMov, setTipoMov] = useState<TipoMovimientoCaja | null>(null);
  const [montoMov, setMontoMov] = useState('');
  const [motivoMov, setMotivoMov] = useState('');
  // Cierre
  const [cerrando, setCerrando] = useState(false);
  const [contado, setContado] = useState('');
  const [notaCierre, setNotaCierre] = useState('');

  const cargar = useCallback(async () => {
    try {
      setCaja(await api.miCaja());
      setError(null);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar]),
  );

  const historial = (
    <Stack.Screen
      options={{
        headerRight: () => (
          <Pressable onPress={() => router.push('/caja/historial')} hitSlop={10} accessibilityLabel="Historial de cajas">
            <Ionicons name="time-outline" size={24} color="#fff" />
          </Pressable>
        ),
      }}
    />
  );

  if (error) {
    return (
      <EstadoVacio icono="cloud-offline-outline" titulo="No se pudo cargar la caja" mensaje={error}>
        <Boton titulo="Reintentar" onPress={cargar} />
      </EstadoVacio>
    );
  }
  if (caja === undefined) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;

  // ------------------------------------------------------------------ Sin caja: apertura
  if (caja === null) {
    const monto = apertura.trim() === '' ? 0 : soles(apertura);
    const abrir = async () => {
      if (!Number.isFinite(monto) || monto < 0) {
        Alert.alert('Monto inicial', 'Ingresa con cuánto efectivo empiezas (puede ser 0).');
        return;
      }
      setGuardando(true);
      try {
        setCaja(await api.abrirCaja(monto, notaApertura.trim() || undefined));
        setApertura('');
        setNotaApertura('');
      } catch (e) {
        Alert.alert('No se pudo abrir la caja', mensajeError(e));
      } finally {
        setGuardando(false);
      }
    };
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {historial}
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
          <View style={[styles.cabecera, { backgroundColor: colors.textMuted }]}>
            <Ionicons name="lock-closed" size={28} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.cabeceraTitulo}>Caja cerrada</Text>
              <Text style={styles.cabeceraTexto}>Ábrela para empezar a vender y cobrar fiados.</Text>
            </View>
          </View>
          <Tarjeta>
            <Text style={styles.subtitulo}>Abrir caja</Text>
            <Campo
              etiqueta="Efectivo inicial (sencillo para dar vuelto)"
              value={apertura}
              onChangeText={setApertura}
              keyboardType="decimal-pad"
              placeholder="0.00"
              error={apertura.trim() && (!Number.isFinite(monto) || monto < 0) ? 'El monto no puede ser negativo' : undefined}
            />
            <View style={styles.chips}>
              {MONTOS_APERTURA.map((m) => (
                <Chip key={m} texto={moneda(m)} activo={monto === m && apertura !== ''} onPress={() => setApertura(m.toFixed(2))} />
              ))}
            </View>
            <Campo etiqueta="Nota (opcional)" value={notaApertura} onChangeText={setNotaApertura} placeholder="Ej.: turno mañana" maxLength={255} />
            <Boton titulo={`Abrir caja con ${moneda(Number.isFinite(monto) && monto > 0 ? monto : 0)}`} icono="lock-open" cargando={guardando} onPress={abrir} />
          </Tarjeta>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // ------------------------------------------------------------------ Caja abierta
  const esperado = caja.resumen?.efectivo.esperado ?? 0;
  const montoMovN = soles(montoMov);
  const movValido = Number.isFinite(montoMovN) && montoMovN > 0 && motivoMov.trim().length > 0;
  const contadoN = soles(contado);
  const contadoValido = contado.trim() !== '' && Number.isFinite(contadoN) && contadoN >= 0;

  const registrarMovimiento = async () => {
    if (!tipoMov || !movValido) return;
    setGuardando(true);
    try {
      setCaja(await api.movimientoCaja(tipoMov, montoMovN, motivoMov.trim()));
      setTipoMov(null);
      setMontoMov('');
      setMotivoMov('');
    } catch (e) {
      Alert.alert('No se pudo registrar', mensajeError(e));
    } finally {
      setGuardando(false);
    }
  };

  const cerrar = () => {
    if (!contadoValido) {
      Alert.alert('Efectivo contado', 'Cuenta el dinero de la caja e ingresa el total.');
      return;
    }
    const dif = Math.round((contadoN - esperado) * 100) / 100;
    const resultado = Math.abs(dif) < 0.005 ? 'La caja cuadra exacto.' : dif < 0 ? `Faltan ${moneda(-dif)}.` : `Sobran ${moneda(dif)}.`;
    Alert.alert('Cerrar caja', `Contaste ${moneda(contadoN)} y debería haber ${moneda(esperado)}.\n${resultado}\n\nDespués de cerrar ya no podrás cobrar en esta caja.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Cerrar caja',
        style: 'destructive',
        onPress: async () => {
          setGuardando(true);
          try {
            const cerrada = await api.cerrarCaja(contadoN, notaCierre.trim() || undefined);
            setCerrando(false);
            setContado('');
            setNotaCierre('');
            router.replace({ pathname: '/caja/[id]', params: { id: String(cerrada.id) } });
          } catch (e) {
            Alert.alert('No se pudo cerrar la caja', mensajeError(e));
          } finally {
            setGuardando(false);
          }
        },
      },
    ]);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      {historial}
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 }} keyboardShouldPersistTaps="handled">
        <View style={styles.cabecera}>
          <Ionicons name="lock-open" size={28} color="#fff" />
          <View style={{ flex: 1 }}>
            <Text style={styles.cabeceraTitulo}>Caja abierta</Text>
            <Text style={styles.cabeceraTexto}>
              Desde {fechaHora(caja.abierta_en)} · {caja.usuario}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.cabeceraTexto}>Efectivo</Text>
            <Text style={styles.cabeceraMonto}>{moneda(esperado)}</Text>
          </View>
        </View>

        <ResumenCaja caja={caja} />

        {/* Ingresos y egresos de efectivo */}
        <Tarjeta>
          <Text style={styles.subtitulo}>Mover efectivo</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Boton
              titulo="Ingreso"
              icono="arrow-down-circle-outline"
              compacto
              variante={tipoMov === 'INGRESO' ? 'primario' : 'secundario'}
              estilo={{ flex: 1 }}
              onPress={() => setTipoMov(tipoMov === 'INGRESO' ? null : 'INGRESO')}
            />
            <Boton
              titulo="Egreso"
              icono="arrow-up-circle-outline"
              compacto
              variante={tipoMov === 'EGRESO' ? 'peligro' : 'secundario'}
              estilo={{ flex: 1 }}
              onPress={() => setTipoMov(tipoMov === 'EGRESO' ? null : 'EGRESO')}
            />
          </View>
          {tipoMov && (
            <View style={{ marginTop: spacing.md }}>
              <Campo
                etiqueta={tipoMov === 'INGRESO' ? 'Monto que entra' : 'Monto que sale'}
                value={montoMov}
                onChangeText={setMontoMov}
                keyboardType="decimal-pad"
                placeholder="0.00"
                ayuda={tipoMov === 'EGRESO' ? `Máximo ${moneda(esperado)} (efectivo en caja)` : undefined}
              />
              <Campo
                etiqueta="Motivo"
                value={motivoMov}
                onChangeText={setMotivoMov}
                placeholder={tipoMov === 'INGRESO' ? 'Ej.: sencillo extra' : 'Ej.: pago al proveedor de gas'}
                maxLength={255}
              />
              <Boton
                titulo={`Registrar ${tipoMov === 'INGRESO' ? 'ingreso' : 'egreso'}`}
                icono="checkmark-circle"
                variante={tipoMov === 'EGRESO' ? 'peligro' : 'primario'}
                cargando={guardando}
                deshabilitado={!movValido}
                onPress={registrarMovimiento}
              />
            </View>
          )}
        </Tarjeta>

        {/* Cierre / arqueo */}
        {cerrando ? (
          <Tarjeta estilo={{ borderColor: colors.danger }}>
            <Text style={styles.subtitulo}>Cerrar caja</Text>
            <Text style={styles.ayuda}>Cuenta todo el efectivo (billetes y monedas) que hay ahora en la caja.</Text>
            <Campo etiqueta="Efectivo contado" value={contado} onChangeText={setContado} keyboardType="decimal-pad" placeholder={esperado.toFixed(2)} autoFocus />
            {contadoValido && <Diferencia diferencia={Math.round((contadoN - esperado) * 100) / 100} />}
            <View style={{ height: spacing.md }} />
            <Campo etiqueta="Nota (opcional)" value={notaCierre} onChangeText={setNotaCierre} placeholder="Ej.: faltante por un vuelto mal dado" maxLength={255} />
            <View style={{ gap: spacing.sm }}>
              <Boton titulo="Cerrar caja" icono="lock-closed" variante="peligro" cargando={guardando} deshabilitado={!contadoValido} onPress={cerrar} />
              <Boton titulo="Cancelar" variante="fantasma" onPress={() => setCerrando(false)} />
            </View>
          </Tarjeta>
        ) : (
          <View style={{ gap: spacing.sm }}>
            <Boton titulo="Cerrar caja (arqueo)" icono="lock-closed-outline" variante="peligroContorno" onPress={() => setCerrando(true)} estilo={styles.contorno} />
            <Boton titulo="Compartir resumen parcial" icono="share-outline" variante="secundario" onPress={() => compartirCierreCaja(caja, config).catch((e) => Alert.alert('PDF', mensajeError(e)))} />
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  cabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  cabeceraTitulo: { color: '#fff', fontSize: 18, fontWeight: '900' },
  cabeceraTexto: { color: '#E2E8F0', fontSize: 12, marginTop: 2 },
  cabeceraMonto: { color: '#fff', fontSize: 22, fontWeight: '900' },
  subtitulo: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: spacing.sm },
  ayuda: { color: colors.textMuted, fontSize: 13, marginBottom: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  contorno: { borderWidth: 1, borderColor: colors.danger },
});
