import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Pressable, RefreshControl, StyleSheet, Switch, Text, View } from 'react-native';

import { Boton, Campo, Chip, ErrorConexion, Insignia, Tarjeta, BotonFlotante } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { api, mensajeError } from '@/services/api';
import { useUsuario } from '@/store/useSesion';
import type { Rol, Usuario } from '@/types';
import { fechaHora } from '@/utils/format';

const VACIO = { nombre: '', usuario: '', password: '', rol: 'CAJERO' as Rol, activo: true };

export default function UsuariosScreen() {
  const yo = useUsuario();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<Usuario | 'nuevo' | null>(null);
  const [form, setForm] = useState(VACIO);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setUsuarios(await api.usuarios());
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

  const abrir = (u: Usuario | 'nuevo') => {
    setEditando(u);
    setErrores({});
    setForm(u === 'nuevo' ? VACIO : { nombre: u.nombre, usuario: u.usuario, password: '', rol: u.rol, activo: u.activo });
  };

  const guardar = async () => {
    const nuevo = editando === 'nuevo';
    const e: Record<string, string> = {};
    if (form.nombre.trim().length < 3) e.nombre = 'Escribe el nombre completo.';
    if (nuevo && !/^[a-z0-9._-]{3,40}$/.test(form.usuario.trim().toLowerCase()))
      e.usuario = 'De 3 a 40 letras, números, punto o guion, sin espacios.';
    if ((nuevo || form.password) && form.password.length < 6) e.password = 'Mínimo 6 caracteres.';
    setErrores(e);
    if (Object.keys(e).length) return;

    setGuardando(true);
    try {
      if (nuevo) {
        await api.crearUsuario({ nombre: form.nombre.trim(), usuario: form.usuario.trim().toLowerCase(), password: form.password, rol: form.rol });
      } else if (editando) {
        await api.actualizarUsuario(editando.id, {
          nombre: form.nombre.trim(),
          rol: form.rol,
          activo: form.activo,
          ...(form.password ? { password: form.password } : {}),
        });
      }
      setEditando(null);
      await cargar();
    } catch (err) {
      Alert.alert('No se pudo guardar', mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  if (editando) {
    const nuevo = editando === 'nuevo';
    const soyYo = !nuevo && editando.id === yo?.id;
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <FlatList
          data={[]}
          renderItem={() => null}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: spacing.lg }}
          ListHeaderComponent={
            <Tarjeta>
              <Text style={styles.titulo}>{nuevo ? 'Nuevo usuario' : `Editar @${editando.usuario}`}</Text>
              <Campo etiqueta="Nombre completo *" value={form.nombre} onChangeText={(v) => setForm((f) => ({ ...f, nombre: v }))} error={errores.nombre} />
              {nuevo && (
                <Campo
                  etiqueta="Usuario para iniciar sesión *"
                  value={form.usuario}
                  onChangeText={(v) => setForm((f) => ({ ...f, usuario: v.toLowerCase().replace(/\s/g, '') }))}
                  autoCapitalize="none"
                  autoCorrect={false}
                  error={errores.usuario}
                  placeholder="Ej: rosa.cajera"
                />
              )}
              <Campo
                etiqueta={nuevo ? 'Contraseña *' : 'Nueva contraseña'}
                value={form.password}
                onChangeText={(v) => setForm((f) => ({ ...f, password: v }))}
                secureTextEntry
                autoCapitalize="none"
                error={errores.password}
                ayuda={nuevo ? 'Mínimo 6 caracteres. Entrégasela a la persona en privado.' : 'Déjala vacía para no cambiarla. Si la cambias, se cerrarán sus sesiones.'}
              />
              <Text style={styles.etiqueta}>Rol</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm }}>
                <Chip texto="Cajero" icono="cart-outline" activo={form.rol === 'CAJERO'} onPress={() => setForm((f) => ({ ...f, rol: 'CAJERO' }))} />
                <Chip texto="Administrador" icono="shield-checkmark-outline" activo={form.rol === 'ADMIN'} onPress={() => setForm((f) => ({ ...f, rol: 'ADMIN' }))} />
              </View>
              <Text style={styles.ayuda}>
                {form.rol === 'ADMIN'
                  ? 'Puede todo: productos, ajustes de stock, reportes, usuarios y anular ventas.'
                  : 'Puede vender, cobrar fiados y registrar entradas de mercadería. No ve costos ni ganancias.'}
              </Text>
              {!nuevo && !soyYo && (
                <View style={styles.activo}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: colors.text }}>Usuario activo</Text>
                    <Text style={styles.ayuda}>Si lo desactivas, ya no podrá iniciar sesión.</Text>
                  </View>
                  <Switch value={form.activo} onValueChange={(v) => setForm((f) => ({ ...f, activo: v }))} trackColor={{ true: colors.primary }} />
                </View>
              )}
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
                <Boton titulo="Cancelar" variante="secundario" onPress={() => setEditando(null)} estilo={{ flex: 1 }} />
                <Boton titulo="Guardar" icono="save-outline" cargando={guardando} onPress={guardar} estilo={{ flex: 1 }} />
              </View>
            </Tarjeta>
          }
        />
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {error && <ErrorConexion mensaje={error} onReintentar={cargar} />}
      <FlatList
        data={usuarios}
        keyExtractor={(u) => String(u.id)}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 96 }}
        refreshControl={<RefreshControl refreshing={cargando} onRefresh={cargar} colors={[colors.primary]} />}
        renderItem={({ item: u }) => (
          <Pressable style={[styles.item, !u.activo && { opacity: 0.55 }]} onPress={() => abrir(u)}>
            <View style={[styles.avatar, { backgroundColor: u.rol === 'ADMIN' ? colors.primarySoft : colors.yapeSoft }]}>
              <Ionicons name={u.rol === 'ADMIN' ? 'shield-checkmark' : 'person'} size={20} color={u.rol === 'ADMIN' ? colors.primary : colors.yape} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.nombre}>
                {u.nombre}
                {u.id === yo?.id ? ' (tú)' : ''}
              </Text>
              <Text style={styles.detalle}>
                @{u.usuario} · {u.ultimo_acceso ? `último acceso ${fechaHora(u.ultimo_acceso)}` : 'nunca inició sesión'}
              </Text>
            </View>
            {u.activo ? (
              <Insignia
                texto={u.rol === 'ADMIN' ? 'Admin' : 'Cajero'}
                color={u.rol === 'ADMIN' ? colors.primary : colors.yape}
                fondo={u.rol === 'ADMIN' ? colors.primarySoft : colors.yapeSoft}
              />
            ) : (
              <Insignia texto="Inactivo" color={colors.textMuted} fondo={colors.border} />
            )}
          </Pressable>
        )}
      />
      <BotonFlotante icono="person-add-outline" texto="Nuevo usuario" onPress={() => abrir('nuevo')} />
    </View>
  );
}

const styles = StyleSheet.create({
  titulo: { fontSize: 17, fontWeight: '800', color: colors.text, marginBottom: spacing.md },
  etiqueta: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: 6 },
  ayuda: { fontSize: 12, color: colors.textMuted },
  activo: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg },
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
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  nombre: { fontSize: 15, fontWeight: '700', color: colors.text },
  detalle: { fontSize: 12, color: colors.textMuted },
});
