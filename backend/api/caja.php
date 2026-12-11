<?php
/**
 * /api/caja.php  (apertura, movimientos y cierre de caja)
 *   GET                          Mi caja abierta con su resumen en vivo, o null               [ADMIN, CAJERO]
 *   GET  ?id=3                   Una caja con su resumen y movimientos (la propia, o ADMIN)    [ADMIN, CAJERO]
 *   GET  ?historial=1            Últimas cajas (ADMIN: de todos; CAJERO: las suyas)            [ADMIN, CAJERO]
 *   POST ?accion=abrir           { monto_apertura, nota? }                                     [ADMIN, CAJERO]
 *   POST ?accion=movimiento      { tipo: INGRESO|EGRESO, monto, motivo }  en mi caja abierta    [ADMIN, CAJERO]
 *   POST ?accion=cerrar[&id=3]   { efectivo_contado, nota? }  sin id = mi caja; con id = ADMIN  [ADMIN, CAJERO]
 *
 * Efectivo esperado = apertura + ventas en efectivo + abonos de fiado en efectivo + ingresos - egresos.
 * Las ventas anuladas no cuentan (el dinero se devolvió al cliente). Al cerrar se guarda una
 * foto del resumen: si después se anula una venta de esa caja, el cierre no cambia.
 */
require __DIR__ . '/_bootstrap.php';

$usuario = requerirUsuario();
const METODOS_CAJA = ['EFECTIVO', 'YAPE', 'PLIN', 'TARJETA', 'FIADO'];

const SELECT_CAJA = 'SELECT c.*, u.nombre AS usuario, uc.nombre AS cerrada_por_nombre
    FROM cajas c
    JOIN usuarios u ON u.id = c.usuario_id
    LEFT JOIN usuarios uc ON uc.id = c.cerrada_por';

/** Totales de la caja calculados desde las ventas, abonos y movimientos ligados a ella. */
function resumenCaja(PDO $pdo, array $caja): array
{
    $id = (int) $caja['id'];
    $porMetodo = array_fill_keys(METODOS_CAJA, ['ventas' => 0, 'total' => 0.0]);
    $st = $pdo->prepare("SELECT metodo_pago, COUNT(*) AS n, COALESCE(SUM(total), 0) AS total
        FROM ventas WHERE caja_id = ? AND estado = 'COMPLETADA' GROUP BY metodo_pago");
    $st->execute([$id]);
    foreach ($st->fetchAll() as $r) {
        $porMetodo[$r['metodo_pago']] = ['ventas' => (int) $r['n'], 'total' => round((float) $r['total'], 2)];
    }
    $st = $pdo->prepare("SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS total FROM ventas WHERE caja_id = ? AND estado = 'ANULADA'");
    $st->execute([$id]);
    $anuladas = $st->fetch();

    $abonos = array_fill_keys(['EFECTIVO', 'YAPE', 'PLIN', 'TARJETA'], ['cantidad' => 0, 'total' => 0.0]);
    $st = $pdo->prepare('SELECT metodo_pago, COUNT(*) AS n, COALESCE(SUM(monto), 0) AS total FROM pagos_fiado WHERE caja_id = ? GROUP BY metodo_pago');
    $st->execute([$id]);
    foreach ($st->fetchAll() as $r) {
        $abonos[$r['metodo_pago']] = ['cantidad' => (int) $r['n'], 'total' => round((float) $r['total'], 2)];
    }

    $st = $pdo->prepare('SELECT tipo, COALESCE(SUM(monto), 0) AS total FROM caja_movimientos WHERE caja_id = ? GROUP BY tipo');
    $st->execute([$id]);
    $mov = ['INGRESO' => 0.0, 'EGRESO' => 0.0];
    foreach ($st->fetchAll() as $r) {
        $mov[$r['tipo']] = round((float) $r['total'], 2);
    }

    $apertura = round((float) $caja['monto_apertura'], 2);
    $esperado = round($apertura + $porMetodo['EFECTIVO']['total'] + $abonos['EFECTIVO']['total'] + $mov['INGRESO'] - $mov['EGRESO'], 2);
    $ventasTotal = round(array_sum(array_column($porMetodo, 'total')), 2);
    $abonosTotal = round(array_sum(array_column($abonos, 'total')), 2);

    return [
        'ventas'         => ['cantidad' => array_sum(array_column($porMetodo, 'ventas')), 'total' => $ventasTotal],
        'por_metodo'     => array_map(fn ($m) => ['metodo' => $m] + $porMetodo[$m], METODOS_CAJA),
        'anuladas'       => ['cantidad' => (int) $anuladas['n'], 'total' => round((float) $anuladas['total'], 2)],
        'abonos'         => array_map(fn ($m) => ['metodo' => $m] + $abonos[$m], array_keys($abonos)),
        'abonos_total'   => $abonosTotal,
        'ingresos'       => $mov['INGRESO'],
        'egresos'        => $mov['EGRESO'],
        // Dinero que realmente entró (lo fiado todavía no se cobró)
        'total_cobrado'  => round($ventasTotal - $porMetodo['FIADO']['total'] + $abonosTotal, 2),
        'efectivo'       => [
            'apertura' => $apertura,
            'ventas'   => $porMetodo['EFECTIVO']['total'],
            'abonos'   => $abonos['EFECTIVO']['total'],
            'ingresos' => $mov['INGRESO'],
            'egresos'  => $mov['EGRESO'],
            'esperado' => $esperado,
        ],
    ];
}

function normalizarCaja(array $c): array
{
    $n = fn ($v) => $v === null ? null : round((float) $v, 2);
    return [
        'id'                 => (int) $c['id'],
        'usuario_id'         => (int) $c['usuario_id'],
        'usuario'            => $c['usuario'],
        'estado'             => $c['estado'],
        'abierta_en'         => $c['abierta_en'],
        'monto_apertura'     => (float) $c['monto_apertura'],
        'nota_apertura'      => $c['nota_apertura'],
        'cerrada_en'         => $c['cerrada_en'],
        'cerrada_por_nombre' => $c['cerrada_por_nombre'],
        'efectivo_esperado'  => $n($c['efectivo_esperado']),
        'efectivo_contado'   => $n($c['efectivo_contado']),
        'diferencia'         => $n($c['diferencia']),
        'nota_cierre'        => $c['nota_cierre'],
    ];
}

/** Caja completa: datos + resumen (en vivo si está abierta, la foto del cierre si está cerrada) + movimientos. */
function detalleCaja(PDO $pdo, int $id): array
{
    $st = $pdo->prepare(SELECT_CAJA . ' WHERE c.id = ?');
    $st->execute([$id]);
    $c = $st->fetch();
    if (!$c) {
        throw new ApiError('Caja no encontrada.', 404);
    }
    $caja = normalizarCaja($c);
    $guardado = $c['resumen_json'] ? json_decode($c['resumen_json'], true) : null;
    $caja['resumen'] = $c['estado'] === 'CERRADA' && is_array($guardado) ? $guardado : resumenCaja($pdo, $c);
    $st = $pdo->prepare('SELECT m.id, m.tipo, m.monto, m.motivo, m.fecha, u.nombre AS usuario
        FROM caja_movimientos m LEFT JOIN usuarios u ON u.id = m.usuario_id WHERE m.caja_id = ? ORDER BY m.fecha, m.id');
    $st->execute([$id]);
    $caja['movimientos'] = array_map(fn ($m) => ['id' => (int) $m['id'], 'monto' => (float) $m['monto']] + $m, $st->fetchAll());
    return $caja;
}

function cajaAbiertaId(PDO $pdo, int $usuarioId): ?int
{
    $st = $pdo->prepare("SELECT id FROM cajas WHERE usuario_id = ? AND estado = 'ABIERTA'");
    $st->execute([$usuarioId]);
    $id = $st->fetchColumn();
    return $id === false ? null : (int) $id;
}

/** Ejecuta $fn dentro de una transacción y deshace todo si algo falla. */
function enTransaccion(callable $fn): mixed
{
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $r = $fn($pdo);
        $pdo->commit();
        return $r;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

$id = isset($_GET['id']) ? (int) $_GET['id'] : null;
$accion = (string) ($_GET['accion'] ?? '');
$esAdmin = $usuario['rol'] === 'ADMIN';

switch (metodo()) {
    case 'GET':
        if ($id) {
            $caja = detalleCaja(db(), $id);
            if (!$esAdmin && $caja['usuario_id'] !== $usuario['id']) {
                throw new ApiError('Solo puedes ver tus propias cajas.', 403);
            }
            responder($caja);
        }
        if (!empty($_GET['historial'])) {
            $sql = SELECT_CAJA . ($esAdmin ? '' : ' WHERE c.usuario_id = ?') . ' ORDER BY c.abierta_en DESC, c.id DESC LIMIT 60';
            $st = db()->prepare($sql);
            $st->execute($esAdmin ? [] : [$usuario['id']]);
            $filas = $st->fetchAll();
            // Para las cajas abiertas se calcula el esperado en vivo (las cerradas ya lo tienen guardado)
            responder(array_map(function (array $c): array {
                $caja = normalizarCaja($c);
                $caja['total_ventas'] = $c['resumen_json']
                    ? (float) (json_decode($c['resumen_json'], true)['ventas']['total'] ?? 0)
                    : resumenCaja(db(), $c)['ventas']['total'];
                return $caja;
            }, $filas));
        }
        $abierta = cajaAbiertaId(db(), $usuario['id']);
        responder($abierta ? detalleCaja(db(), $abierta) : null);

    case 'POST':
        $d = cuerpo();
        if ($accion === 'abrir') {
            $monto = round((float) numero($d, 'monto_apertura', true, 0), 2);
            $nota = texto($d, 'nota', false, 255);
            $nueva = enTransaccion(function (PDO $pdo) use ($usuario, $monto, $nota): int {
                $st = $pdo->prepare("SELECT id FROM cajas WHERE usuario_id = ? AND estado = 'ABIERTA' FOR UPDATE");
                $st->execute([$usuario['id']]);
                if ($st->fetchColumn() !== false) {
                    throw new ApiError('Ya tienes una caja abierta. Ciérrala antes de abrir otra.', 409);
                }
                $pdo->prepare('INSERT INTO cajas (usuario_id, abierta_en, monto_apertura, nota_apertura) VALUES (?, ?, ?, ?)')
                    ->execute([$usuario['id'], ahora(), $monto, $nota]);
                return (int) $pdo->lastInsertId();
            });
            responder(detalleCaja(db(), $nueva), 201);
        }

        if ($accion === 'movimiento') {
            $tipo = strtoupper((string) ($d['tipo'] ?? ''));
            if (!in_array($tipo, ['INGRESO', 'EGRESO'], true)) {
                throw new ApiError('El movimiento debe ser INGRESO o EGRESO.');
            }
            $monto = round((float) numero($d, 'monto', true, 0.01), 2);
            $motivo = texto($d, 'motivo', true, 255);
            $cajaId = enTransaccion(function (PDO $pdo) use ($usuario, $tipo, $monto, $motivo): int {
                $cajaId = requerirCajaAbierta($pdo, $usuario);
                if ($tipo === 'EGRESO') {
                    $st = $pdo->prepare('SELECT * FROM cajas WHERE id = ?');
                    $st->execute([$cajaId]);
                    $disponible = resumenCaja($pdo, $st->fetch())['efectivo']['esperado'];
                    if ($monto > $disponible + 0.001) {
                        throw new ApiError(sprintf('No puedes sacar S/ %.2f: en la caja debería haber solo S/ %.2f en efectivo.', $monto, $disponible), 409);
                    }
                }
                $pdo->prepare('INSERT INTO caja_movimientos (caja_id, tipo, monto, motivo, usuario_id, fecha) VALUES (?, ?, ?, ?, ?, ?)')
                    ->execute([$cajaId, $tipo, $monto, $motivo, $usuario['id'], ahora()]);
                return $cajaId;
            });
            responder(detalleCaja(db(), $cajaId), 201);
        }

        if ($accion === 'cerrar') {
            $contado = round((float) numero($d, 'efectivo_contado', true, 0), 2);
            $nota = texto($d, 'nota', false, 255);
            $cajaId = enTransaccion(function (PDO $pdo) use ($usuario, $esAdmin, $id, $contado, $nota): int {
                $cajaId = $id ?: cajaAbiertaId($pdo, $usuario['id']);
                if (!$cajaId) {
                    throw new ApiError('No tienes una caja abierta.', 409);
                }
                $st = $pdo->prepare('SELECT * FROM cajas WHERE id = ? FOR UPDATE');
                $st->execute([$cajaId]);
                $caja = $st->fetch();
                if (!$caja) {
                    throw new ApiError('Caja no encontrada.', 404);
                }
                if ((int) $caja['usuario_id'] !== $usuario['id'] && !$esAdmin) {
                    throw new ApiError('Solo el administrador puede cerrar la caja de otro usuario.', 403);
                }
                if ($caja['estado'] !== 'ABIERTA') {
                    throw new ApiError('Esta caja ya fue cerrada.', 409);
                }
                $resumen = resumenCaja($pdo, $caja);
                $esperado = $resumen['efectivo']['esperado'];
                $pdo->prepare("UPDATE cajas SET estado = 'CERRADA', cerrada_en = ?, cerrada_por = ?, efectivo_esperado = ?,
                        efectivo_contado = ?, diferencia = ?, nota_cierre = ?, resumen_json = ? WHERE id = ?")
                    ->execute([ahora(), $usuario['id'], $esperado, $contado, round($contado - $esperado, 2), $nota,
                        json_encode($resumen, JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION), $cajaId]);
                return $cajaId;
            });
            responder(detalleCaja(db(), $cajaId));
        }
        throw new ApiError('Acción no reconocida. Usa abrir, movimiento o cerrar.');

    default:
        responderError('Método no permitido.', 405);
}
