import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { api, ApiError, onSesionExpirada, setToken } from '@/services/api';
import type { Sesion, Usuario } from '@/types';

import { useAppStore } from './useAppStore';

const CLAVE_SESION = 'vendeya.sesion';

/**
 * El token se guarda cifrado con expo-secure-store (Keystore de Android).
 * En la versión web no existe SecureStore, así que se usa AsyncStorage (localStorage).
 */
const almacen = {
  leer: (): Promise<string | null> =>
    Platform.OS === 'web' ? AsyncStorage.getItem(CLAVE_SESION) : SecureStore.getItemAsync(CLAVE_SESION),
  guardar: (valor: string): Promise<void> =>
    Platform.OS === 'web' ? AsyncStorage.setItem(CLAVE_SESION, valor) : SecureStore.setItemAsync(CLAVE_SESION, valor),
  borrar: (): Promise<void> =>
    Platform.OS === 'web' ? AsyncStorage.removeItem(CLAVE_SESION) : SecureStore.deleteItemAsync(CLAVE_SESION),
};

interface SesionState {
  sesion: Sesion | null;
  /** true mientras se lee la sesión guardada al abrir la app. */
  restaurando: boolean;
  /** Mensaje para el login cuando la sesión se cerró sola (venció o el admin la revocó). */
  aviso: string | null;
  restaurar: () => Promise<void>;
  iniciarSesion: (usuario: string, password: string) => Promise<void>;
  cerrarSesion: (aviso?: string) => Promise<void>;
  actualizarUsuario: (usuario: Usuario) => void;
}

export const useSesion = create<SesionState>()((set, get) => ({
  sesion: null,
  restaurando: true,
  aviso: null,

  restaurar: async () => {
    try {
      const guardada = await almacen.leer();
      if (!guardada) return;
      const sesion = JSON.parse(guardada) as Sesion;
      if (new Date(sesion.expira_en.replace(' ', 'T')) <= new Date()) {
        await almacen.borrar();
        set({ aviso: 'Tu sesión venció. Vuelve a iniciar sesión.' });
        return;
      }
      setToken(sesion.token);
      set({ sesion });
      // Confirmar con el servidor que el token sigue vigente y traer el rol actualizado.
      // Si no hay red, se mantiene la sesión local y las pantallas muestran el aviso de conexión.
      try {
        const usuario = await api.yo();
        get().actualizarUsuario(usuario);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          await get().cerrarSesion('Tu sesión venció. Vuelve a iniciar sesión.');
          return;
        }
      }
      await useAppStore.getState().refrescarTodo();
    } catch {
      await almacen.borrar().catch(() => undefined);
    } finally {
      set({ restaurando: false });
    }
  },

  iniciarSesion: async (usuario, password) => {
    const dispositivo = [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || Platform.OS;
    const sesion = await api.login(usuario.trim().toLowerCase(), password, dispositivo);
    setToken(sesion.token);
    await almacen.guardar(JSON.stringify(sesion));
    set({ sesion, aviso: null });
    await useAppStore.getState().refrescarTodo();
  },

  cerrarSesion: async (aviso) => {
    if (get().sesion) {
      api.logout().catch(() => undefined); // si no hay red, el token igual vence solo en el servidor
    }
    setToken(null);
    await almacen.borrar().catch(() => undefined);
    useAppStore.getState().limpiarDatos();
    set({ sesion: null, aviso: aviso ?? null });
  },

  actualizarUsuario: (usuario) => {
    const sesion = get().sesion;
    if (!sesion) return;
    const nueva = { ...sesion, usuario };
    set({ sesion: nueva });
    almacen.guardar(JSON.stringify(nueva)).catch(() => undefined);
  },
}));

// Cualquier 401 de la API (token vencido o revocado) devuelve al login
onSesionExpirada(() => {
  useSesion.getState().cerrarSesion('Tu sesión venció o fue cerrada por el administrador. Vuelve a iniciar sesión.');
});

export function useUsuario() {
  return useSesion((s) => s.sesion?.usuario ?? null);
}

export function useEsAdmin() {
  return useSesion((s) => s.sesion?.usuario.rol === 'ADMIN');
}
