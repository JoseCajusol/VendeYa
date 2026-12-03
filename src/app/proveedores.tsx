import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Boton, Campo, ErrorConexion, EstadoVacio, Tarjeta, BotonFlotante } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { api, mensajeError } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';
import { useEsAdmin } from '@/store/useSesion';
import type { Proveedor, ProveedorInput } from '@/types';
import { plural } from '@/utils/format';

const VACIO = { nombre: '', ruc: '', telefono: '', contacto: '', direccion: '' };

export default function ProveedoresScreen() {
  const proveedores = useAppStore((s) => s.proveedores);
  const cargarProveedores = useAppStore((s) => s.cargarProveedores);
  const datosCambiaron = useAppStore((s) => s.datosCambiaron);
  const esAdmin = useEsAdmin();
  const [editando, setEditando] = useState<Proveedor | 'nuevo' | null>(null);
  const [form, setForm] = useState(VACIO);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recargar = async () => {
    setCargando(true);
    try {
      await cargarProveedores();
      setError(null);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  };

  const abrir = (p: Proveedor | 'nuevo') => {
    setEditando(p);
    setErrores({});
    setForm(
      p === 'nuevo'
        ? VACIO
        : { nombre: p.nombre, ruc: p.ruc ?? '', telefono: p.telefono ?? '', contacto: p.contacto ?? '', direccion: p.direccion ?? '' },
    );
  };

  const set = (campo: keyof typeof VACIO) => (v: string) => setForm((f) => ({ ...f, [campo]: v }));

  const guardar = async () => {
    const e: Record<string, string> = {};
    if (form.nombre.trim().length < 2) e.nombre = 'Escribe el nombre o razón social.';
    if (form.ruc.trim() && !/^\d{11}$/.test(form.ruc.trim())) e.ruc = 'El RUC tiene 11 dígitos.';
    if (form.telefono.trim() && !/^[0-9 +()-]{6,20}$/.test(form.telefono.trim())) e.telefono = 'Teléfono inválido.';
    setErrores(e);
    if (Object.keys(e).length) return;

    const datos: ProveedorInput = {
      nombre: form.nombre.trim(),
      ruc: form.ruc.trim() || null,
      telefono: form.telefono.trim() || null,
      contacto: form.contacto.trim() || null,
      direccion: form.direccion.trim() || null,
    };
    setGuardando(true);
    try {
      if (editando === 'nuevo') await api.crearProveedor(datos);
      else if (editando) await api.actualizarProveedor(editando.id, datos);
      await cargarProveedores();
      setEditando(null);
    } catch (err) {
      Alert.alert('No se pudo guardar', mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = (p: Proveedor) =>
    Alert.alert('Eliminar proveedor', `¿Eliminar a "${p.nombre}"? Sus compras anteriores se conservan en el kardex.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.eliminarProveedor(p.id);
            await datosCambiaron();
            setEditando(null);
          } catch (err) {
            Alert.alert('No se pudo eliminar', mensajeError(err));
          }
        },
      },
    ]);

  if (editando) {
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <FlatList
          data={[]}
          renderItem={() => null}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
          ListHeaderComponent={
            <Tarjeta>
              <Text style={styles.titulo}>{editando === 'nuevo' ? 'Nuevo proveedor' : 'Editar proveedor'}</Text>
              <Campo etiqueta="Nombre o razón social *" value={form.nombre} onChangeText={set('nombre')} error={errores.nombre} />
              <Campo etiqueta="RUC" value={form.ruc} onChangeText={(v) => set('ruc')(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={11} error={errores.ruc} placeholder="Opcional" />
              <Campo etiqueta="Teléfono" value={form.telefono} onChangeText={set('telefono')} keyboardType="phone-pad" error={errores.telefono} placeholder="Opcional" />
              <Campo etiqueta="Persona de contacto" value={form.contacto} onChangeText={set('contacto')} placeholder="Opcional (ej: vendedor que visita)" />
              <Campo etiqueta="Dirección" value={form.direccion} onChangeText={set('direccion')} placeholder="Opcional" />
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Boton titulo="Cancelar" variante="secundario" onPress={() => setEditando(null)} estilo={{ flex: 1 }} />
                <Boton titulo="Guardar" icono="save-outline" cargando={guardando} onPress={guardar} estilo={{ flex: 1 }} />
              </View>
              {editando !== 'nuevo' && (
                <Boton titulo="Eliminar proveedor" icono="trash-outline" variante="fantasma" onPress={() => eliminar(editando)} estilo={{ marginTop: spacing.sm }} />
              )}
            </Tarjeta>
          }
        />
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {error && <ErrorConexion mensaje={error} onReintentar={recargar} />}
      <FlatList
        data={proveedores}
        keyExtractor={(p) => String(p.id)}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 96 }}
        refreshControl={<RefreshControl refreshing={cargando} onRefresh={recargar} colors={[colors.primary]} />}
        renderItem={({ item: p }) => (
          <Pressable style={styles.item} onPress={() => esAdmin && abrir(p)} disabled={!esAdmin}>
            <View style={styles.icono}>
              <Ionicons name="business" size={20} color={colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.nombre}>{p.nombre}</Text>
              <Text style={styles.detalle}>
                {[p.ruc && `RUC ${p.ruc}`, p.contacto, plural(p.productos ?? 0, 'producto')].filter(Boolean).join(' · ')}
              </Text>
            </View>
            {p.telefono ? (
              <Pressable onPress={() => Linking.openURL(`tel:${p.telefono!.replace(/[^0-9+]/g, '')}`)} hitSlop={8} style={styles.llamar} accessibilityLabel={`Llamar a ${p.nombre}`}>
                <Ionicons name="call" size={18} color="#fff" />
              </Pressable>
            ) : null}
          </Pressable>
        )}
        ListEmptyComponent={
          !cargando ? (
            <EstadoVacio
              icono="business-outline"
              titulo="Sin proveedores"
              mensaje={esAdmin ? 'Registra a tus distribuidores para saber de dónde vino cada entrada de mercadería.' : 'El administrador aún no registró proveedores.'}
            />
          ) : undefined
        }
      />
      {esAdmin && (
        <BotonFlotante icono="add" texto="Nuevo proveedor" onPress={() => abrir('nuevo')} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  titulo: { fontSize: 17, fontWeight: '800', color: colors.text, marginBottom: spacing.md },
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
  icono: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  nombre: { fontSize: 15, fontWeight: '700', color: colors.text },
  detalle: { fontSize: 12, color: colors.textMuted },
  llamar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
});
