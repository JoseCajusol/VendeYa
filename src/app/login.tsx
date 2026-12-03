import { Ionicons } from '@expo/vector-icons';
import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Boton, Campo, Tarjeta } from '@/components/ui';
import { colors, radius, spacing } from '@/constants/theme';
import { mensajeError, urlPorDefecto } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';
import { useSesion } from '@/store/useSesion';

export default function LoginScreen() {
  const iniciarSesion = useSesion((s) => s.iniciarSesion);
  const aviso = useSesion((s) => s.aviso);
  const apiUrl = useAppStore((s) => s.apiUrl);
  const cambiarApiUrl = useAppStore((s) => s.cambiarApiUrl);

  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);
  const [editarServidor, setEditarServidor] = useState(false);
  const [url, setUrl] = useState(apiUrl);
  const refPassword = useRef<ComponentRef<typeof TextInput>>(null);

  const entrar = async () => {
    if (!usuario.trim() || !password) {
      setError('Escribe tu usuario y tu contraseña.');
      return;
    }
    setEntrando(true);
    setError(null);
    try {
      if (url.trim() !== apiUrl) await cambiarApiUrl(url, false);
      await iniciarSesion(usuario, password);
      // Al haber sesión, Stack.Protected muestra las pestañas automáticamente
    } catch (e) {
      setError(mensajeError(e));
      setPassword('');
    } finally {
      setEntrando(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.primary }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <View style={styles.marca}>
            <View style={styles.logo}>
              <Ionicons name="storefront" size={40} color={colors.primary} />
            </View>
            <Text style={styles.titulo}>VendeYa</Text>
            <Text style={styles.subtitulo}>Ventas e inventario para tu minimarket</Text>
          </View>

          <Tarjeta>
            <Text style={styles.encabezado}>Iniciar sesión</Text>
            {aviso && !error ? (
              <View style={[styles.mensaje, { backgroundColor: colors.warningSoft }]}>
                <Ionicons name="time-outline" size={18} color={colors.warning} />
                <Text style={{ color: colors.warning, flex: 1 }}>{aviso}</Text>
              </View>
            ) : null}
            {error ? (
              <View style={[styles.mensaje, { backgroundColor: colors.dangerSoft }]}>
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text style={{ color: colors.danger, flex: 1 }}>{error}</Text>
              </View>
            ) : null}

            <Campo
              etiqueta="Usuario"
              value={usuario}
              onChangeText={setUsuario}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              returnKeyType="next"
              onSubmitEditing={() => refPassword.current?.focus()}
              placeholder="Ej: admin"
            />
            <Campo
              etiqueta="Contraseña"
              ref={refPassword}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!verPassword}
              autoCapitalize="none"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={entrar}
              derecha={
                <Pressable onPress={() => setVerPassword((v) => !v)} hitSlop={10} accessibilityLabel="Mostrar u ocultar contraseña">
                  <Ionicons name={verPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
                </Pressable>
              }
            />
            <Boton titulo="Entrar" icono="log-in-outline" cargando={entrando} onPress={entrar} />
          </Tarjeta>

          <Tarjeta>
            <Pressable style={styles.servidorFila} onPress={() => setEditarServidor((v) => !v)}>
              <Ionicons name="server-outline" size={18} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>Servidor</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={1}>
                  {url}
                </Text>
              </View>
              <Ionicons name={editarServidor ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
            </Pressable>
            {editarServidor && (
              <View style={{ marginTop: spacing.md }}>
                <Campo
                  etiqueta="URL de la API (XAMPP)"
                  value={url}
                  onChangeText={setUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  ayuda="Usa la IP de la PC con XAMPP (comando ipconfig). Ej: http://192.168.1.50/vendeya/api"
                />
                <Boton titulo="Usar la URL por defecto" variante="secundario" compacto onPress={() => setUrl(urlPorDefecto())} />
              </View>
            )}
          </Tarjeta>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: spacing.lg, gap: spacing.lg, flexGrow: 1, justifyContent: 'center' },
  marca: { alignItems: 'center', gap: 6, marginBottom: spacing.sm },
  logo: { width: 76, height: 76, borderRadius: radius.lg, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  titulo: { color: '#fff', fontSize: 32, fontWeight: '900' },
  subtitulo: { color: colors.primarySoft, fontSize: 14 },
  encabezado: { fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: spacing.md },
  mensaje: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  servidorFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
