import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Tarjeta } from '@/components/ui';
import { infoMetodo } from '@/constants/pagos';
import { colors, radius, spacing } from '@/constants/theme';
import type { Caja } from '@/types';
import { hora, moneda, plural } from '@/utils/format';

function Fila({ texto, valor, signo, fuerte, color }: { texto: string; valor: number; signo?: '+' | '−'; fuerte?: boolean; color?: string }) {
  return (
    <View style={styles.fila}>
      <Text style={[styles.filaTexto, fuerte && styles.fuerte]}>{texto}</Text>
      <Text style={[styles.filaValor, fuerte && styles.fuerte, color ? { color } : null]}>
        {signo && valor > 0 ? `${signo} ` : ''}
        {moneda(valor)}
      </Text>
    </View>
  );
}

/** Texto y color de la diferencia del arqueo (contado − esperado). */
export function infoDiferencia(diferencia: number) {
  if (Math.abs(diferencia) < 0.005) return { texto: 'Cuadra exacto', color: colors.success, fondo: colors.successSoft, icono: 'checkmark-circle' as const };
  if (diferencia < 0) return { texto: `Faltan ${moneda(-diferencia)}`, color: colors.danger, fondo: colors.dangerSoft, icono: 'alert-circle' as const };
  return { texto: `Sobran ${moneda(diferencia)}`, color: colors.warning, fondo: colors.warningSoft, icono: 'information-circle' as const };
}

/** Resumen de una caja: cuadre del efectivo, ventas por método, abonos de fiado y movimientos. */
export function ResumenCaja({ caja }: { caja: Caja }) {
  const r = caja.resumen;
  if (!r) return null;
  const e = r.efectivo;
  const metodos = r.por_metodo.filter((m) => m.ventas > 0);
  const abonos = r.abonos.filter((a) => a.cantidad > 0);

  return (
    <>
      <Tarjeta>
        <Text style={styles.titulo}>Efectivo en caja</Text>
        <Fila texto="Apertura" valor={e.apertura} />
        <Fila texto="Ventas en efectivo" valor={e.ventas} signo="+" />
        <Fila texto="Abonos de fiado en efectivo" valor={e.abonos} signo="+" />
        <Fila texto="Ingresos de efectivo" valor={e.ingresos} signo="+" />
        <Fila texto="Egresos de efectivo" valor={e.egresos} signo="−" color={e.egresos > 0 ? colors.danger : undefined} />
        <View style={styles.separador} />
        <Fila texto="Debería haber" valor={e.esperado} fuerte />
        {caja.estado === 'CERRADA' && caja.efectivo_contado !== null && caja.diferencia !== null && (
          <>
            <Fila texto="Contado al cerrar" valor={caja.efectivo_contado} fuerte />
            <Diferencia diferencia={caja.diferencia} />
          </>
        )}
      </Tarjeta>

      <Tarjeta>
        <Text style={styles.titulo}>
          Ventas · {plural(r.ventas.cantidad, 'venta')} · {moneda(r.ventas.total)}
        </Text>
        {metodos.length === 0 ? (
          <Text style={styles.vacio}>Todavía no hay ventas en esta caja.</Text>
        ) : (
          metodos.map((m) => {
            const info = infoMetodo(m.metodo);
            return (
              <View key={m.metodo} style={styles.metodo}>
                <View style={[styles.icono, { backgroundColor: info.fondo }]}>
                  <Ionicons name={info.icono} size={16} color={info.color} />
                </View>
                <Text style={styles.filaTexto}>
                  {info.titulo} <Text style={styles.gris}>({m.ventas})</Text>
                </Text>
                <Text style={styles.filaValor}>{moneda(m.total)}</Text>
              </View>
            );
          })
        )}
        {r.anuladas.cantidad > 0 && (
          <Text style={[styles.gris, { marginTop: spacing.sm }]}>
            {plural(r.anuladas.cantidad, 'venta anulada', 'ventas anuladas')} ({moneda(r.anuladas.total)}) no se cuentan.
          </Text>
        )}
        {abonos.length > 0 && (
          <>
            <View style={styles.separador} />
            <Text style={[styles.filaTexto, styles.fuerte, { marginBottom: 4 }]}>Abonos de fiado cobrados</Text>
            {abonos.map((a) => (
              <Fila key={a.metodo} texto={`${infoMetodo(a.metodo).titulo} (${a.cantidad})`} valor={a.total} />
            ))}
          </>
        )}
        <View style={styles.separador} />
        <Fila texto="Total cobrado (sin lo fiado)" valor={r.total_cobrado} fuerte color={colors.primary} />
      </Tarjeta>

      {(caja.movimientos?.length ?? 0) > 0 && (
        <Tarjeta>
          <Text style={styles.titulo}>Ingresos y egresos de efectivo</Text>
          {caja.movimientos!.map((m) => (
            <View key={m.id} style={styles.metodo}>
              <Ionicons
                name={m.tipo === 'INGRESO' ? 'arrow-down-circle' : 'arrow-up-circle'}
                size={20}
                color={m.tipo === 'INGRESO' ? colors.success : colors.danger}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.filaTexto}>{m.motivo}</Text>
                <Text style={styles.gris}>
                  {hora(m.fecha)}
                  {m.usuario ? ` · ${m.usuario}` : ''}
                </Text>
              </View>
              <Text style={[styles.filaValor, { color: m.tipo === 'INGRESO' ? colors.success : colors.danger }]}>
                {m.tipo === 'INGRESO' ? '+' : '−'} {moneda(m.monto)}
              </Text>
            </View>
          ))}
        </Tarjeta>
      )}
    </>
  );
}

export function Diferencia({ diferencia }: { diferencia: number }) {
  const d = infoDiferencia(diferencia);
  return (
    <View style={[styles.diferencia, { backgroundColor: d.fondo }]}>
      <Ionicons name={d.icono} size={20} color={d.color} />
      <Text style={{ color: d.color, fontWeight: '800', fontSize: 15 }}>{d.texto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  titulo: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: spacing.sm },
  fila: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  filaTexto: { flex: 1, color: colors.text, fontSize: 14 },
  filaValor: { color: colors.text, fontSize: 14, fontWeight: '600' },
  fuerte: { fontWeight: '800', fontSize: 15 },
  separador: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
  metodo: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 5 },
  icono: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  gris: { color: colors.textMuted, fontSize: 12 },
  vacio: { color: colors.textMuted },
  diferencia: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
  },
});
