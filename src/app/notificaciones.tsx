import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, AppState, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Boton, Tarjeta } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { plural } from '@/utils/format';
import {
  abrirAjustesDelTelefono,
  cantidadProgramadas,
  enviarPrueba,
  estadoPermiso,
  guardarPreferencias,
  leerPreferencias,
  MENSAJE_PERMISO,
  pedirPermiso,
  programarVencimientos,
  type EstadoPermiso,
  type Preferencias,
} from '@/services/notificaciones';
import { useAppStore } from '@/store/useAppStore';

export default function NotificacionesScreen() {
  const productos = useAppStore((s) => s.productos);
  const diasAviso = useAppStore((s) => s.config?.dias_aviso_vencimiento ?? 7);
  const [permiso, setPermiso] = useState<EstadoPermiso | null>(null);
  const [prefs, setPrefs] = useState<Preferencias | null>(null);
  const [programadas, setProgramadas] = useState(0);
  const [probando, setProbando] = useState(false);

  const cargar = useCallback(async () => {
    const [p, pr, n] = await Promise.all([estadoPermiso(), leerPreferencias(), cantidadProgramadas()]);
    setPermiso(p);
    setPrefs(pr);
    setProgramadas(n);
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
      // Al volver de los ajustes del teléfono, refrescar el estado del permiso
      const sub = AppState.addEventListener('change', (estado) => estado === 'active' && cargar());
      return () => sub.remove();
    }, [cargar]),
  );

  const reprogramar = async () => {
    const n = await programarVencimientos(productos, diasAviso);
    setProgramadas(n);
  };

  const activar = async () => {
    const p = await pedirPermiso();
    setPermiso(p);
    if (p === 'concedido') {
      await reprogramar();
      Alert.alert('Listo', 'Te avisaremos del stock bajo y de los productos por vencer.');
    } else if (p === 'bloqueado') {
      Alert.alert(
        'Permiso bloqueado',
        'Android ya no muestra el diálogo. Ábrelo en Ajustes del teléfono > Aplicaciones > VendeYa > Notificaciones.',
        [
          { text: 'Ahora no', style: 'cancel' },
          { text: 'Abrir ajustes', onPress: () => abrirAjustesDelTelefono() },
        ],
      );
    }
  };

  const cambiar = async (campo: keyof Preferencias, valor: boolean) => {
    if (!prefs) return;
    const nuevas = { ...prefs, [campo]: valor };
    setPrefs(nuevas);
    await guardarPreferencias(nuevas);
    if (campo === 'vencimientos') await reprogramar();
  };

  const probar = async () => {
    setProbando(true);
    try {
      const p = await enviarPrueba();
      setPermiso(p);
      if (p !== 'concedido') await activar();
    } catch (e) {
      Alert.alert('No se pudo enviar', e instanceof Error ? e.message : 'Error desconocido');
    } finally {
      setProbando(false);
    }
  };

  if (!permiso || !prefs) return null;

  if (permiso === 'no-disponible') {
    return (
      <View style={{ padding: spacing.lg }}>
        <Tarjeta>
          <Text style={{ color: colors.text }}>
            Las notificaciones solo funcionan en el celular (APK o Expo Go). En la versión web los avisos de stock bajo se
            muestran dentro de la app.
          </Text>
        </Tarjeta>
      </View>
    );
  }

  const concedido = permiso === 'concedido';
  const porVencer = productos.filter((p) => p.dias_para_vencer !== null && p.dias_para_vencer <= diasAviso && p.stock > 0).length;

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}>
      <View style={[styles.estado, { backgroundColor: concedido ? colors.successSoft : colors.dangerSoft }]}>
        <Ionicons name={concedido ? 'notifications' : 'notifications-off'} size={28} color={concedido ? colors.success : colors.danger} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '800', fontSize: 16, color: concedido ? colors.success : colors.danger }}>{MENSAJE_PERMISO[permiso]}</Text>
          <Text style={{ color: colors.text, marginTop: 2 }}>
            {concedido
              ? 'Recibirás avisos aunque la app esté cerrada.'
              : 'Sin permiso, los avisos solo se verán dentro de la app (alertas y tarjeta de stock bajo).'}
          </Text>
        </View>
      </View>

      {!concedido && (
        <Boton
          titulo={permiso === 'bloqueado' ? 'Abrir ajustes del teléfono' : 'Permitir notificaciones'}
          icono="notifications-outline"
          onPress={permiso === 'bloqueado' ? abrirAjustesDelTelefono : activar}
        />
      )}

      <Tarjeta>
        <Opcion
          titulo="Stock bajo"
          detalle="Al vender, si un producto queda en el mínimo o se agota."
          valor={prefs.stockBajo}
          onCambiar={(v) => cambiar('stockBajo', v)}
          deshabilitado={!concedido}
        />
        <View style={styles.separador} />
        <Opcion
          titulo="Productos por vencer"
          detalle={`A las 8:00 a. m., ${plural(diasAviso, 'día', 'días')} antes y el mismo día del vencimiento.`}
          valor={prefs.vencimientos}
          onCambiar={(v) => cambiar('vencimientos', v)}
          deshabilitado={!concedido}
        />
      </Tarjeta>

      <Tarjeta>
        <Text style={styles.dato}>
          <Text style={{ fontWeight: '800' }}>{programadas}</Text> {programadas === 1 ? 'aviso de vencimiento programado' : 'avisos de vencimiento programados'} en este celular
        </Text>
        <Text style={styles.dato}>
          <Text style={{ fontWeight: '800' }}>{porVencer}</Text> {porVencer === 1 ? 'producto vence' : 'productos vencen'} en los próximos {diasAviso} días
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: spacing.sm }}>
          Los días de aviso se cambian en Ajustes (administrador).
        </Text>
      </Tarjeta>

      <Boton titulo="Enviar notificación de prueba" icono="paper-plane-outline" variante="secundario" cargando={probando} onPress={probar} />
    </ScrollView>
  );
}

function Opcion({
  titulo,
  detalle,
  valor,
  onCambiar,
  deshabilitado,
}: {
  titulo: string;
  detalle: string;
  valor: boolean;
  onCambiar: (v: boolean) => void;
  deshabilitado: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, opacity: deshabilitado ? 0.5 : 1 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', fontSize: 15, color: colors.text }}>{titulo}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 2 }}>{detalle}</Text>
      </View>
      <Switch value={valor && !deshabilitado} onValueChange={onCambiar} disabled={deshabilitado} trackColor={{ true: colors.primary }} />
    </View>
  );
}

const styles = StyleSheet.create({
  estado: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg },
  separador: { height: 1, backgroundColor: colors.border, marginVertical: spacing.md },
  dato: { color: colors.text, fontSize: 14, marginBottom: 4 },
});
