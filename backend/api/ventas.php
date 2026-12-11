<?php
/**
 * /api/ventas.php
 *   GET                         Historial (filtros: desde, hasta, metodo, estado, cliente_id)   [ADMIN, CAJERO]
 *   GET  ?id=7                  Venta con su detalle, cliente, vendedor y abonos              [ADMIN, CAJERO]
 *   POST                        Registrar venta y descontar stock                              [ADMIN, CAJERO]
 *        { items: [{ producto_id, cantidad }], metodo_pago: EFECTIVO|YAPE|PLIN|TARJETA|FIADO,
 *          monto_recibido?, operacion?, cliente_id?, observacion? }
 *        - FIADO exige cliente_id: el total queda como saldo pendiente.
 *        - Exige que el usuario tenga su caja abierta (409 si no): la venta queda en esa caja.
 *   POST ?id=7&accion=anular    Anular venta y devolver el stock { motivo }                    [ADMIN]
 */
require __DIR__ . '/_bootstrap.php';

const METODOS_PAGO = ['EFECTIVO', 'YAPE', 'PLIN', 'TARJETA', 'FIADO'];

/** Columnas comunes: vendedor, quien anuló y nombre del cliente. */
const SELECT_VENTA = "SELECT v.*, u.nombre AS vendedor, ua.nombre AS anulada_por_nombre,
        COALESCE(c.razon_social, NULLIF(TRIM(CONCAT_WS(' ', c.nombres, c.apellido_paterno, c.apellido_materno)), '')) AS cliente,
        (SELECT COALESCE(SUM(d.cantidad), 0) FROM venta_detalle d WHERE d.venta_id = v.id) AS items_count
    FROM ventas v
    LEFT JOIN usuarios u ON u.id = v.usuario_id
    LEFT JOIN usuarios ua ON ua.id = v.anulada_por
    LEFT JOIN clientes c ON c.id = v.cliente_id";

$usuario = requerirUsuario();

function normalizarVenta(array $v): array
{
    $v['id'] = (int) $v['id'];
    $v['total'] = (float) $v['total'];
    $v['monto_recibido'] = $v['monto_recibido'] !== null ? (float) $v['monto_recibido'] : null;
    $v['vuelto'] = $v['vuelto'] !== null ? (float) $v['vuelto'] : null;
    $v['saldo_pendiente'] = (float) ($v['saldo_pendiente'] ?? 0);
    $v['cliente_id'] = $v['cliente_id'] !== null ? (int) $v['cliente_id'] : null;
    $v['usuario_id'] = isset($v['usuario_id']) ? (int) $v['usuario_id'] : null;
    $v['items_count'] = (int) ($v['items_count'] ?? 0);
    return $v;
}

function obtenerVenta(int $id): array
{
    $st = db()->prepare(SELECT_VENTA . ' WHERE v.id = ?');
    $st->execute([$id]);
    $v = $st->fetch();
    if (!$v) {
        throw new ApiError('Venta no encontrada.', 404);
    }
    $st = db()->prepare('SELECT id, producto_id, nombre_producto, codigo_barras, precio_unitario, cantidad, subtotal
        FROM venta_detalle WHERE venta_id = ? ORDER BY id');
    $st->execute([$id]);
    $v = normalizarVenta($v);
    $v['items'] = array_map(fn ($i) => [
        'id'              => (int) $i['id'],
        'producto_id'     => (int) $i['producto_id'],
        'nombre_producto' => $i['nombre_producto'],
        'codigo_barras'   => $i['codigo_barras'],
        'precio_unitario' => (float) $i['precio_unitario'],
        'cantidad'        => (int) $i['cantidad'],
        'subtotal'        => (float) $i['subtotal'],
    ], $st->fetchAll());
    $st = db()->prepare('SELECT p.id, p.monto, p.metodo_pago, p.fecha, u.nombre AS usuario
        FROM pagos_fiado p LEFT JOIN usuarios u ON u.id = p.usuario_id WHERE p.venta_id = ? ORDER BY p.fecha');
    $st->execute([$id]);
    $v['abonos'] = array_map(fn ($p) => ['id' => (int) $p['id'], 'monto' => (float) $p['monto']] + $p, $st->fetchAll());
    return $v;
}

$id = isset($_GET['id']) ? (int) $_GET['id'] : null;

switch (metodo()) {
    case 'GET':
        if ($id) {
            responder(obtenerVenta($id));
        }
        $where = ['1 = 1'];
        $params = [];
        if (!empty($_GET['desde'])) {
            $where[] = 'v.fecha >= ?';
            $params[] = $_GET['desde'] . ' 00:00:00';
        }
        if (!empty($_GET['hasta'])) {
            $where[] = 'v.fecha <= ?';
            $params[] = $_GET['hasta'] . ' 23:59:59';
        }
        if (!empty($_GET['metodo'])) {
            $where[] = 'v.metodo_pago = ?';
            $params[] = strtoupper((string) $_GET['metodo']);
        }
        if (!empty($_GET['estado'])) {
            $where[] = 'v.estado = ?';
            $params[] = strtoupper((string) $_GET['estado']);
        }
        if (!empty($_GET['cliente_id'])) {
            $where[] = 'v.cliente_id = ?';
            $params[] = (int) $_GET['cliente_id'];
        }
        $st = db()->prepare(SELECT_VENTA . ' WHERE ' . implode(' AND ', $where) . ' ORDER BY v.fecha DESC, v.id DESC LIMIT 300');
        $st->execute($params);
        responder(array_map('normalizarVenta', $st->fetchAll()));

    case 'POST':
        if ($id && ($_GET['accion'] ?? '') === 'anular') {
            anularVenta($id, requerirAdmin());
        }
        if ($id) {
            throw new ApiError('Acción no reconocida para la venta.');
        }
        registrarVenta($usuario);

    default:
        responderError('Método no permitido.', 405);
}

function registrarVenta(array $usuario): never
{
    $d = cuerpo();
    $metodo = strtoupper((string) ($d['metodo_pago'] ?? ''));
    if (!in_array($metodo, METODOS_PAGO, true)) {
        throw new ApiError('El método de pago debe ser ' . implode(', ', METODOS_PAGO) . '.');
    }
    $clienteId = entero($d, 'cliente_id', false, 1);
    if ($clienteId !== null) {
        $sc = db()->prepare('SELECT 1 FROM clientes WHERE id = ?');
        $sc->execute([$clienteId]);
        if (!$sc->fetchColumn()) {
            throw new ApiError('El cliente seleccionado no existe.', 404);
        }
    }
    if ($metodo === 'FIADO' && $clienteId === null) {
        throw new ApiError('Para vender al fiado primero registra al cliente (DNI o nombre).');
    }
    $operacion = texto($d, 'operacion', false, 30);

    $items = $d['items'] ?? [];
    if (!is_array($items) || count($items) === 0) {
        throw new ApiError('El carrito está vacío.');
    }
    // Agrupar por producto por si viene repetido
    $cantidades = [];
    foreach ($items as $i => $item) {
        if (!is_array($item)) {
            throw new ApiError("El producto #$i del carrito no es válido.");
        }
        $pid = entero($item, 'producto_id', true, 1);
        $cant = entero($item, 'cantidad', true, 1);
        $cantidades[$pid] = ($cantidades[$pid] ?? 0) + $cant;
    }

    $pdo = db();
    $pdo->beginTransaction();
    try {
        $cajaId = requerirCajaAbierta($pdo, $usuario);
        $fecha = ahora();
        $total = 0.0;
        $lineas = [];
        foreach ($cantidades as $pid => $cant) {
            // FOR UPDATE bloquea la fila: dos celulares no pueden vender el último producto a la vez
            $st = $pdo->prepare('SELECT * FROM productos WHERE id = ? AND activo = 1 FOR UPDATE');
            $st->execute([$pid]);
            $p = $st->fetch();
            if (!$p) {
                throw new ApiError("El producto con id $pid ya no existe.", 404);
            }
            if ((int) $p['stock'] < $cant) {
                throw new ApiError("Stock insuficiente de \"{$p['nombre']}\": pides $cant y solo hay {$p['stock']}.", 409);
            }
            $subtotal = round((float) $p['precio_venta'] * $cant, 2);
            $total += $subtotal;
            $lineas[] = ['p' => $p, 'cantidad' => $cant, 'subtotal' => $subtotal];
        }
        $total = round($total, 2);

        $recibido = null;
        $vuelto = null;
        if ($metodo === 'EFECTIVO') {
            $recibido = numero($d, 'monto_recibido') ?? $total;
            if ($recibido + 0.001 < $total) {
                throw new ApiError(sprintf('El monto recibido (S/ %.2f) es menor que el total (S/ %.2f).', $recibido, $total));
            }
            $vuelto = round($recibido - $total, 2);
        }
        $saldo = $metodo === 'FIADO' ? $total : 0.0;

        $pdo->prepare('INSERT INTO ventas (fecha, total, metodo_pago, monto_recibido, vuelto, operacion, saldo_pendiente,
                observacion, cliente_id, usuario_id, caja_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$fecha, $total, $metodo, $recibido, $vuelto, $operacion, $saldo,
                texto($d, 'observacion', false, 255), $clienteId, $usuario['id'], $cajaId]);
        $ventaId = (int) $pdo->lastInsertId();
        $codigo = 'V-' . str_pad((string) $ventaId, 6, '0', STR_PAD_LEFT);
        $pdo->prepare('UPDATE ventas SET codigo = ? WHERE id = ?')->execute([$codigo, $ventaId]);

        $umbral = umbralStock();
        $alertas = [];
        foreach ($lineas as $l) {
            $p = $l['p'];
            $anterior = (int) $p['stock'];
            $nuevo = $anterior - $l['cantidad'];
            $pdo->prepare('INSERT INTO venta_detalle
                (venta_id, producto_id, nombre_producto, codigo_barras, precio_unitario, precio_compra, cantidad, subtotal)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
                ->execute([$ventaId, $p['id'], $p['nombre'], $p['codigo_barras'], $p['precio_venta'],
                    $p['precio_compra'], $l['cantidad'], $l['subtotal']]);
            $pdo->prepare('UPDATE productos SET stock = ? WHERE id = ?')->execute([$nuevo, $p['id']]);
            $pdo->prepare("INSERT INTO movimientos_inventario
                (producto_id, tipo, cantidad, stock_anterior, stock_nuevo, venta_id, usuario_id, motivo, fecha)
                VALUES (?, 'VENTA', ?, ?, ?, ?, ?, ?, ?)")
                ->execute([$p['id'], -$l['cantidad'], $anterior, $nuevo, $ventaId, $usuario['id'], "Venta $codigo", $fecha]);
            if ($nuevo <= $umbral) {
                $alertas[] = ['producto_id' => (int) $p['id'], 'nombre' => $p['nombre'], 'stock' => $nuevo];
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    $venta = obtenerVenta($ventaId);
    $venta['alertas_stock'] = $alertas;
    responder($venta, 201);
}

/**
 * Anula la venta en una sola transacción: la marca ANULADA, devuelve cada producto al stock
 * (movimiento ANULACION en el kardex) y deja en cero el saldo de fiado.
 */
function anularVenta(int $id, array $admin): never
{
    $motivo = texto(cuerpo(), 'motivo', false, 255);
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $st = $pdo->prepare('SELECT * FROM ventas WHERE id = ? FOR UPDATE');
        $st->execute([$id]);
        $venta = $st->fetch();
        if (!$venta) {
            throw new ApiError('Venta no encontrada.', 404);
        }
        if ($venta['estado'] === 'ANULADA') {
            throw new ApiError('Esta venta ya fue anulada.', 409);
        }
        $st = $pdo->prepare("SELECT 1 FROM comprobantes WHERE venta_id = ? AND estado IN ('ACEPTADO','ENVIADO','OBSERVADO')");
        $st->execute([$id]);
        if ($st->fetchColumn()) {
            throw new ApiError('La venta tiene un comprobante electrónico enviado a SUNAT: debe anularse con una nota de crédito.', 409);
        }

        $fecha = ahora();
        $st = $pdo->prepare('SELECT producto_id, SUM(cantidad) AS cantidad FROM venta_detalle WHERE venta_id = ? GROUP BY producto_id');
        $st->execute([$id]);
        foreach ($st->fetchAll() as $linea) {
            $sp = $pdo->prepare('SELECT stock FROM productos WHERE id = ? FOR UPDATE');
            $sp->execute([$linea['producto_id']]);
            $anterior = $sp->fetchColumn();
            if ($anterior === false) {
                continue; // el producto se borró definitivamente: no hay stock que devolver
            }
            $anterior = (int) $anterior;
            $nuevo = $anterior + (int) $linea['cantidad'];
            $pdo->prepare('UPDATE productos SET stock = ? WHERE id = ?')->execute([$nuevo, $linea['producto_id']]);
            $pdo->prepare("INSERT INTO movimientos_inventario
                (producto_id, tipo, cantidad, stock_anterior, stock_nuevo, venta_id, usuario_id, motivo, fecha)
                VALUES (?, 'ANULACION', ?, ?, ?, ?, ?, ?, ?)")
                ->execute([$linea['producto_id'], (int) $linea['cantidad'], $anterior, $nuevo, $id, $admin['id'],
                    'Anulación ' . $venta['codigo'] . ($motivo ? ": $motivo" : ''), $fecha]);
        }
        $pdo->prepare("UPDATE ventas SET estado = 'ANULADA', anulada_en = ?, anulada_por = ?, motivo_anulacion = ?,
                saldo_pendiente = 0 WHERE id = ?")
            ->execute([$fecha, $admin['id'], $motivo, $id]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
    responder(obtenerVenta($id));
}
