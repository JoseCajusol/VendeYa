import type { IconName } from '@/components/ui';
import type { MetodoPago } from '@/types';

import { colors } from './theme';

export const METODOS: { metodo: MetodoPago; titulo: string; icono: IconName; color: string; fondo: string }[] = [
  { metodo: 'EFECTIVO', titulo: 'Efectivo', icono: 'cash-outline', color: colors.efectivo, fondo: colors.successSoft },
  { metodo: 'YAPE', titulo: 'Yape', icono: 'qr-code-outline', color: colors.yape, fondo: colors.yapeSoft },
  { metodo: 'PLIN', titulo: 'Plin', icono: 'phone-portrait-outline', color: colors.plin, fondo: colors.plinSoft },
  { metodo: 'TARJETA', titulo: 'Tarjeta', icono: 'card-outline', color: colors.tarjeta, fondo: colors.tarjetaSoft },
  { metodo: 'FIADO', titulo: 'Fiado', icono: 'time-outline', color: colors.warning, fondo: colors.warningSoft },
];

export function infoMetodo(metodo: MetodoPago) {
  return METODOS.find((m) => m.metodo === metodo) ?? METODOS[0];
}
