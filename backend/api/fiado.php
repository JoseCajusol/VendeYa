<?php
/**
 * /api/fiado.php  (cuentas por cobrar)
 *   GET                      Clientes con deuda: total pendiente, n.º de ventas y la más antigua   [ADMIN, CAJERO]
 *   GET  ?cliente_id=4       Ventas al fiado con saldo pendiente de ese cliente                    [ADMIN, CAJERO]
 *   POST                     Registrar abono { venta_id, monto, metodo_pago }                      [ADMIN, CAJERO]
 *        Si el monto supera el saldo, se rechaza (no se guardan saldos negativos).
 *        Exige que el usuario tenga su caja abierta (409 si no): el abono queda en esa caja.
 */
require __DIR__ . '/_bootstrap.php';

$usuario = requerirUsuario();

const NOMBRE_CLIENTE = "COALESCE(c.razon_social, NULLIF(TRIM(CONCAT_WS(' ', c.nombres, c.apellido_paterno, c.apellido_materno)), ''), c.numero_documento)";

switch (metodo()) {
    case 'GET':
        if (!empty($_GET['cliente_id'])) {
            $st = db()->prepare("SELECT v.id, v.codigo, v.fecha, v.total, v.saldo_pendiente,
                    DATEDIFF(CURDATE(), DATE(v.fecha)) AS dias
                FROM ventas v WHERE v.cliente_id = ? AND v.estado = 'COMPLETADA' AND v.saldo_pendiente > 0
                ORDER BY v.fecha");
            $st->execute([(int) $_GET['cliente_id']]);
            responder(array_map(fn ($v) => [
                'id'              => (int) $v['id'],
                'codigo'          => $v['codigo'],
                'fecha'           => $v['fecha'],
                'total'           => (float) $v['total'],
                'saldo_pendiente' => (float) $v['saldo_pendiente'],
                'dias'            => (int) $v['dias'],
            ], $st->fetchAll()));
        }
        $filas = db()->query("SELECT c.id AS cliente_id, c.tipo_documento, c.numero_documento, " . NOMBRE_CLIENTE . " AS cliente,
                COUNT(v.id) AS ventas, SUM(v.saldo_pendiente) AS deuda, MIN(v.fecha) AS desde,
                DATEDIFF(CURDATE(), DATE(MIN(v.fecha))) AS dias
            FROM ventas v JOIN clientes c ON c.id = v.cliente_id
            WHERE v.estado = 'COMPLETADA' AND v.saldo_pendiente > 0
            GROUP BY c.id ORDER BY deuda DESC")->fetchAll();
        responder(array_map(fn ($f) => [
            'cliente_id'       => (int) $f['cliente_id'],
            'cliente'          => $f['cliente'],
            'tipo_documento'   => $f['tipo_documento'],
            'numero_documento' => $f['numero_documento'],
            'ventas'           => (int) $f['ventas'],
            'deuda'            => round((float) $f['deuda'], 2),
            'desde'            => $f['desde'],
            'dias'             => (int) $f['dias'],
        ], $filas));

    case 'POST':
        $d = cuerpo();
        $ventaId = entero($d, 'venta_id', true, 1);
        $monto = round((float) numero($d, 'monto', true, 0.01), 2);
        $metodo = strtoupper((string) ($d['metodo_pago'] ?? ''));
        if (!in_array($metodo, ['EFECTIVO', 'YAPE', 'PLIN', 'TARJETA'], true)) {
            throw new ApiError('El abono debe pagarse con EFECTIVO, YAPE, PLIN o TARJETA.');
        }
        $pdo = db();
        $pdo->beginTransaction();
        try {
            $cajaId = requerirCajaAbierta($pdo, $usuario);
            $st = $pdo->prepare('SELECT * FROM ventas WHERE id = ? FOR UPDATE');
            $st->execute([$ventaId]);
            $venta = $st->fetch();
            if (!$venta) {
                throw new ApiError('Venta no encontrada.', 404);
            }
            if ($venta['estado'] !== 'COMPLETADA' || $venta['metodo_pago'] !== 'FIADO') {
                throw new ApiError('Solo se pueden registrar abonos a ventas al fiado vigentes.');
            }
            $saldo = (float) $venta['saldo_pendiente'];
            if ($saldo <= 0) {
                throw new ApiError('Esta venta ya está pagada.', 409);
            }
            if ($monto > $saldo + 0.001) {
                throw new ApiError(sprintf('El abono (S/ %.2f) es mayor que la deuda pendiente (S/ %.2f).', $monto, $saldo));
            }
            $pdo->prepare('INSERT INTO pagos_fiado (venta_id, monto, metodo_pago, usuario_id, caja_id, fecha) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$ventaId, $monto, $metodo, $usuario['id'], $cajaId, ahora()]);
            $nuevo = max(0, round($saldo - $monto, 2));
            $pdo->prepare('UPDATE ventas SET saldo_pendiente = ? WHERE id = ?')->execute([$nuevo, $ventaId]);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
        responder(['venta_id' => $ventaId, 'abono' => $monto, 'saldo_pendiente' => $nuevo], 201);

    default:
        responderError('Método no permitido.', 405);
}
