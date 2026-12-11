import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Boton, Campo, EstadoVacio, Tarjeta } from '@/components/ui';
import { METODOS } from '@/constants/pagos';
import { colors, radius, spacing } from '@/constants/theme';
import { api, ApiError, mensajeError } from '@/services/api';
import { notificarStockBajo } from '@/services/notificaciones';
import { totalCarrito, useAppStore } from '@/store/useAppStore';
import type { Cliente, MetodoPago, TipoDocumento } from '@/types';
import { aNumero, moneda, nombreCliente, plural } from '@/utils/format';

const BILLETES = [10, 20, 50, 100, 200];

export default function CobrarScreen() {
  const carrito = useAppStore((s) => s.carrito);
  const config = useAppStore((s) => s.config);
  const vaciarCarrito = useAppStore((s) => s.vaciarCarrito);
  const datosCambiaron = useAppStore((s) => s.datosCambiaron);
  const [metodo, setMetodo] = useState<MetodoPago>('EFECTIVO');
  const [recibido, setRecibido] = useState('');
  const [operacion, setOperacion] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento>('DNI');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [consultando, setConsultando] = useState(false);
  /** Si Factiliza no responde o no está configurado, se pide el nombre a mano. */
  const [nombreManual, setNombreManual] = useState<string | null>(null);
  /** Para cobrar hay que tener la caja abierta (null = todavía no se sabe o no hay conexión). */
  const [cajaAbierta, setCajaAbierta] = useState<boolean | null>(null);

  useFocusEffect(
    useCallback(() => {
      api
        .miCaja()
        .then((c) => setCajaAbierta(c !== null))
        .catch(() => setCajaAbierta(null));
    }, []),
  );

  const total = totalCarrito(carrito);
  const montoRecibido = recibido.trim() === '' ? total : aNumero(recibido);
  const vuelto = Number.isFinite(montoRecibido) ? Math.round((montoRecibido - total) * 100) / 100 : NaN;
  const efectivoInvalido = metodo === 'EFECTIVO' && (!Number.isFinite(montoRecibido) || vuelto < 0);
  const fiadoSinCliente = metodo === 'FIADO' && !cliente;
  const digitos = tipoDocumento === 'DNI' ? 8 : 11;

  const limpiarCliente = () => {
    setCliente(null);
    setNombreManual(null);
  };

  const consultarCliente = async () => {
    const numero = numeroDocumento.trim();
    if (!new RegExp(`^\\d{${digitos}}$`).test(numero)) {
      Alert.alert('Documento inválido', `Ingresa un ${tipoDocumento} de ${digitos} dígitos.`);
      return;
    }
    setConsultando(true);
    try {
      // 1) ¿Ya es cliente del negocio? (no gasta consultas de Factiliza)
      const local = await api.buscarCliente(tipoDocumento, numero);
      if (local) {
        setCliente(local);
        return;
      }
      // 2) Consultar RENIEC/SUNAT por medio de Factiliza (el token vive solo en el servidor)
      const resultado = await api.consultarDocumento(tipoDocumento, numero);
      const d = resultado.data;
      const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
      const guardado = await api.guardarCliente({
        tipo_documento: tipoDocumento,
        numero_documento: numero,
        nombres: texto(d.nombres),
        apellido_paterno: texto(d.apellido_paterno),
        apellido_materno: texto(d.apellido_materno),
        razon_social: texto(d.nombre_o_razon_social),
        direccion: texto(d.direccion_completa) ?? texto(d.direccion),
        estado: texto(d.estado),
        condicion: texto(d.condicion),
      });
      setCliente(guardado);
    } catch (e) {
      // Caso adverso: sin internet o sin token de Factiliza. La venta no se bloquea: se registra a mano.
      setNombreManual('');
      Alert.alert('No se pudo consultar el documento', `${mensajeError(e)}\n\nPuedes escribir el nombre del cliente a mano.`);
    } finally {
      setConsultando(false);
    }
  };

  const guardarManual = async () => {
    const nombre = (nombreManual ?? '').trim();
    if (nombre.length < 3) {
      Alert.alert('Nombre', 'Escribe el nombre completo del cliente.');
      return;
    }
    setConsultando(true);
    try {
      const guardado = await api.guardarCliente({
        tipo_documento: tipoDocumento,
        numero_documento: numeroDocumento.trim(),
        nombres: tipoDocumento === 'DNI' ? nombre : null,
        apellido_paterno: null,
        apellido_materno: null,
        razon_social: tipoDocumento === 'RUC' ? nombre : null,
        direccion: null,
        estado: null,
        condicion: null,
      });
      setCliente(guardado);
      setNombreManual(null);
    } catch (e) {
      Alert.alert('No se pudo guardar el cliente', mensajeError(e));
    } finally {
      setConsultando(false);
    }
  };

  if (carrito.length === 0) {
    return (
      <EstadoVacio icono="cart-outline" titulo="No hay productos para cobrar">
        <Boton titulo="Volver" onPress={() => router.back()} />
      </EstadoVacio>
    );
  }

  const confirmar = async () => {
    if (fiadoSinCliente) {
      Alert.alert('Falta el cliente', 'Para vender al fiado registra primero al cliente con su DNI.');
      return;
    }
    setEnviando(true);
    try {
      const venta = await api.registrarVenta({
        items: carrito.map((i) => ({ producto_id: i.producto_id, cantidad: i.cantidad })),
        metodo_pago: metodo,
        monto_recibido: metodo === 'EFECTIVO' ? montoRecibido : undefined,
        operacion: (metodo === 'TARJETA' || metodo === 'PLIN') && operacion.trim() ? operacion.trim() : undefined,
        cliente_id: cliente?.id,
      });
      vaciarCarrito();
      await datosCambiaron();
      router.replace({ pathname: '/venta/[id]', params: { id: String(venta.id), nueva: '1' } });
      const alertas = venta.alertas_stock ?? [];
      if (alertas.length > 0) {
        // Capacidad U3: notificación local. Si no hay permiso, se usa el aviso dentro de la app.
        const notificado = await notificarStockBajo(alertas).catch(() => false);
        if (!notificado) {
          Alert.alert('⚠️ Stock bajo', `Debes comprar más de:\n\n${alertas.map((a) => `• ${a.nombre}: quedan ${a.stock}`).join('\n')}`);
        }
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && /caja/i.test(e.message)) {
        setCajaAbierta(false);
        Alert.alert('Caja cerrada', e.message, [
          { text: 'Ahora no', style: 'cancel' },
          { text: 'Abrir caja', onPress: () => router.push('/caja') },
        ]);
        return;
      }
      Alert.alert('No se pudo registrar la venta', mensajeError(e));
      datosCambiaron();
    } finally {
      setEnviando(false);
    }
  };

  const info = METODOS.find((m) => m.metodo === metodo)!;
  const tituloBoton: Record<MetodoPago, string> = {
    EFECTIVO: 'Confirmar venta',
    YAPE: 'Ya recibí el Yape — Confirmar',
    PLIN: 'Ya recibí el Plin — Confirmar',
    TARJETA: 'Pago aprobado — Confirmar',
    FIADO: 'Registrar venta al fiado',
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
        {cajaAbierta === false && (
          <Pressable onPress={() => router.push('/caja')} style={styles.avisoCaja} accessibilityRole="button">
            <Ionicons name="lock-closed" size={22} color={colors.danger} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.danger, fontWeight: '800' }}>Tu caja está cerrada</Text>
              <Text style={{ color: colors.text, fontSize: 13 }}>Ábrela para poder registrar esta venta.</Text>
            </View>
            <Text style={{ color: colors.primary, fontWeight: '800' }}>Abrir caja</Text>
          </Pressable>
        )}
        <Tarjeta estilo={{ alignItems: 'center' }}>
          <Text style={{ color: colors.textMuted }}>Total a cobrar</Text>
          <Text style={styles.total}>{moneda(total)}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>
            {plural(carrito.reduce((t, i) => t + i.cantidad, 0), 'unidad', 'unidades')} · {plural(carrito.length, 'producto')}
          </Text>
        </Tarjeta>

        <View>
          <Text style={styles.subtitulo}>Método de pago</Text>
          <View style={styles.metodos}>
            {METODOS.map((m) => (
              <Pressable
                key={m.metodo}
                onPress={() => setMetodo(m.metodo)}
                style={[styles.opcion, metodo === m.metodo && { borderColor: m.color, backgroundColor: m.color + '14' }]}
                accessibilityRole="radio"
                accessibilityState={{ selected: metodo === m.metodo }}
              >
                <Ionicons name={m.icono} size={26} color={metodo === m.metodo ? m.color : colors.textMuted} />
                <Text style={[styles.opcionTexto, { color: metodo === m.metodo ? m.color : colors.text }]}>{m.titulo}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Tarjeta estilo={metodo === 'FIADO' ? { borderColor: colors.warning } : undefined}>
          <Text style={styles.subtitulo}>Cliente {metodo === 'FIADO' ? '(obligatorio para fiar)' : '(opcional)'}</Text>
          {cliente ? (
            <View style={styles.clienteFila}>
              <Ionicons name="person-circle" size={36} color={colors.success} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: colors.text }}>{nombreCliente(cliente)}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                  {cliente.tipo_documento} {cliente.numero_documento}
                </Text>
              </View>
              <Pressable onPress={limpiarCliente} hitSlop={10}>
                <Ionicons name="close-circle" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.documentos}>
                {(['DNI', 'RUC'] as TipoDocumento[]).map((tipo) => (
                  <Pressable
                    key={tipo}
                    style={[styles.documento, tipoDocumento === tipo && styles.documentoActivo]}
                    onPress={() => {
                      setTipoDocumento(tipo);
                      setNumeroDocumento('');
                      limpiarCliente();
                    }}
                  >
                    <Text style={[styles.documentoTexto, tipoDocumento === tipo && { color: colors.primary }]}>{tipo}</Text>
                  </Pressable>
                ))}
              </View>
              <Campo
                etiqueta={`Número de ${tipoDocumento}`}
                value={numeroDocumento}
                onChangeText={(v) => {
                  setNumeroDocumento(v.replace(/\D/g, ''));
                  limpiarCliente();
                }}
                keyboardType="number-pad"
                maxLength={digitos}
                placeholder={`${digitos} dígitos`}
              />
              {nombreManual === null ? (
                <Boton titulo={`Buscar ${tipoDocumento}`} icono="search-outline" variante="secundario" cargando={consultando} onPress={consultarCliente} />
              ) : (
                <>
                  <Campo
                    etiqueta={tipoDocumento === 'DNI' ? 'Nombre completo' : 'Razón social'}
                    value={nombreManual}
                    onChangeText={setNombreManual}
                    autoCapitalize="words"
                    placeholder={tipoDocumento === 'DNI' ? 'Ej: María López Díaz' : 'Ej: Distribuidora San Juan S.A.C.'}
                  />
                  <Boton titulo="Guardar cliente" icono="person-add-outline" variante="secundario" cargando={consultando} onPress={guardarManual} />
                  {/* Si la consulta falló por la red o el servidor, se puede reintentar sin borrar el número */}
                  <Boton titulo={`Volver a buscar ${tipoDocumento}`} icono="refresh" variante="fantasma" compacto deshabilitado={consultando} onPress={consultarCliente} />
                </>
              )}
            </>
          )}
        </Tarjeta>

        {metodo === 'EFECTIVO' && (
          <Tarjeta>
            <Campo
              etiqueta="¿Con cuánto paga el cliente?"
              placeholder={total.toFixed(2)}
              keyboardType="decimal-pad"
              value={recibido}
              onChangeText={setRecibido}
              ayuda="Déjalo vacío si paga el monto exacto."
              error={efectivoInvalido ? 'El monto recibido es menor que el total.' : undefined}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <Pressable style={styles.billete} onPress={() => setRecibido(total.toFixed(2))}>
                <Text style={styles.billeteTexto}>Exacto</Text>
              </Pressable>
              {BILLETES.filter((b) => b >= total).map((b) => (
                <Pressable key={b} style={styles.billete} onPress={() => setRecibido(String(b))}>
                  <Text style={styles.billeteTexto}>S/ {b}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.vuelto}>
              <Text style={{ fontSize: 16, color: colors.text }}>Vuelto</Text>
              <Text style={[styles.vueltoMonto, efectivoInvalido && { color: colors.danger }]}>
                {Number.isFinite(vuelto) ? moneda(Math.max(0, vuelto)) : '—'}
              </Text>
            </View>
          </Tarjeta>
        )}

        {metodo === 'YAPE' && (
          <Tarjeta estilo={{ alignItems: 'center', borderColor: colors.yape }}>
            <Text style={[styles.subtitulo, { color: colors.yape }]}>Muestra este QR al cliente</Text>
            {config?.yape_qr_url ? (
              <Image source={{ uri: config.yape_qr_url }} style={styles.qr} resizeMode="contain" />
            ) : (
              <View style={styles.sinQr}>
                <Ionicons name="qr-code-outline" size={56} color={colors.yape} />
                <Text style={{ textAlign: 'center', color: colors.text }}>Aún no se subió el QR de Yape. El administrador puede subirlo en Ajustes.</Text>
              </View>
            )}
            <Text style={[styles.montoGrande, { color: colors.yape }]}>{moneda(total)}</Text>
            {config?.yape_titular ? <Text style={styles.dato}>A nombre de: {config.yape_titular}</Text> : null}
            {config?.yape_numero ? <Text style={styles.dato}>Celular: {config.yape_numero}</Text> : null}
            <Text style={styles.nota}>Confirma la venta solo cuando veas la notificación del Yape recibido en tu celular.</Text>
          </Tarjeta>
        )}

        {metodo === 'PLIN' && (
          <Tarjeta estilo={{ alignItems: 'center', borderColor: colors.plin }}>
            <Ionicons name="phone-portrait-outline" size={40} color={colors.plin} />
            <Text style={[styles.montoGrande, { color: colors.plin }]}>{moneda(total)}</Text>
            <Text style={styles.dato}>{config?.plin_numero ? `Plin al número ${config.plin_numero}` : 'Configura tu número de Plin en Ajustes.'}</Text>
            <View style={{ alignSelf: 'stretch', marginTop: spacing.md }}>
              <Campo etiqueta="N.º de operación (opcional)" value={operacion} onChangeText={setOperacion} keyboardType="number-pad" maxLength={30} />
            </View>
          </Tarjeta>
        )}

        {metodo === 'TARJETA' && (
          <Tarjeta estilo={{ borderColor: colors.tarjeta }}>
            <Text style={styles.dato}>Cobra {moneda(total)} en tu POS (Izipay, Niubiz u otro) y anota el número de operación del voucher.</Text>
            <View style={{ marginTop: spacing.md }}>
              <Campo etiqueta="N.º de operación del voucher (opcional)" value={operacion} onChangeText={setOperacion} keyboardType="number-pad" maxLength={30} />
            </View>
          </Tarjeta>
        )}

        {metodo === 'FIADO' && (
          <View style={styles.avisoFiado}>
            <Ionicons name="information-circle" size={22} color={colors.warning} />
            <Text style={{ flex: 1, color: colors.text }}>
              El total quedará como deuda del cliente. Podrás registrar sus abonos en Más &gt; Fiados por cobrar.
            </Text>
          </View>
        )}

        <Boton
          titulo={tituloBoton[metodo]}
          icono="checkmark-circle"
          variante={metodo === 'YAPE' ? 'yape' : 'primario'}
          estilo={metodo === 'PLIN' || metodo === 'TARJETA' || metodo === 'FIADO' ? { backgroundColor: info.color } : undefined}
          cargando={enviando}
          deshabilitado={efectivoInvalido || fiadoSinCliente}
          onPress={confirmar}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  avisoCaja: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  total: { fontSize: 40, fontWeight: '900', color: colors.text, marginVertical: 4 },
  subtitulo: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: spacing.sm },
  metodos: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  opcion: {
    flexGrow: 1,
    flexBasis: '30%',
    alignItems: 'center',
    gap: 4,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  opcionTexto: { fontSize: 14, fontWeight: '800' },
  billete: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: colors.successSoft },
  billeteTexto: { color: colors.success, fontWeight: '700' },
  vuelto: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  vueltoMonto: { fontSize: 26, fontWeight: '900', color: colors.success },
  qr: { width: 240, height: 240, borderRadius: radius.md, marginVertical: spacing.sm },
  sinQr: { alignItems: 'center', gap: spacing.sm, padding: spacing.lg },
  montoGrande: { fontSize: 30, fontWeight: '900' },
  dato: { color: colors.text, fontSize: 14, textAlign: 'center' },
  nota: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: spacing.sm },
  documentos: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  documento: { flex: 1, alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  documentoActivo: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  documentoTexto: { fontWeight: '800', color: colors.textMuted },
  clienteFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avisoFiado: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', backgroundColor: colors.warningSoft, padding: spacing.md, borderRadius: radius.lg },
});
