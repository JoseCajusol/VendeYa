import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, Text } from 'react-native';

import { Boton, Campo, Tarjeta } from '@/components/ui';
import { colors, spacing } from '@/constants/theme';
import { api, mensajeError } from '@/services/api';
import { useUsuario } from '@/store/useSesion';

export default function CuentaScreen() {
  const usuario = useUsuario();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    const e: Record<string, string> = {};
    if (!actual) e.actual = 'Escribe tu contraseña actual.';
    if (nueva.length < 6) e.nueva = 'Mínimo 6 caracteres.';
    else if (nueva === actual) e.nueva = 'Debe ser distinta de la actual.';
    if (repetir !== nueva) e.repetir = 'Las contraseñas no coinciden.';
    setErrores(e);
    if (Object.keys(e).length) return;
    setGuardando(true);
    try {
      await api.cambiarPassword(actual, nueva);
      Alert.alert('Contraseña cambiada', 'Se cerraron tus sesiones en otros celulares.');
      router.back();
    } catch (err) {
      Alert.alert('No se pudo cambiar', mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
        <Tarjeta>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{usuario?.nombre}</Text>
          <Text style={{ color: colors.textMuted }}>
            @{usuario?.usuario} · {usuario?.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}
          </Text>
        </Tarjeta>
        <Tarjeta>
          <Campo etiqueta="Contraseña actual" value={actual} onChangeText={setActual} secureTextEntry autoCapitalize="none" error={errores.actual} />
          <Campo etiqueta="Nueva contraseña" value={nueva} onChangeText={setNueva} secureTextEntry autoCapitalize="none" error={errores.nueva} />
          <Campo etiqueta="Repite la nueva contraseña" value={repetir} onChangeText={setRepetir} secureTextEntry autoCapitalize="none" error={errores.repetir} />
          <Boton titulo="Cambiar contraseña" icono="key-outline" cargando={guardando} onPress={guardar} />
        </Tarjeta>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
