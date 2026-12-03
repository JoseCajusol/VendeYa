<?php
/**
 * /api/proveedores.php
 *   GET                 Lista de proveedores activos (con cantidad de productos)   [ADMIN, CAJERO]
 *   POST                Crear { nombre, ruc?, telefono?, contacto?, direccion? }   [ADMIN]
 *   PUT    ?id=3        Editar                                                      [ADMIN]
 *   DELETE ?id=3        Desactivar (se conserva en el kardex)                       [ADMIN]
 */
require __DIR__ . '/_bootstrap.php';

$id = isset($_GET['id']) ? (int) $_GET['id'] : null;

function normalizarProveedor(array $p): array
{
    $p['id'] = (int) $p['id'];
    $p['activo'] = (bool) $p['activo'];
    if (isset($p['productos'])) {
        $p['productos'] = (int) $p['productos'];
    }
    return $p;
}

function datosProveedor(array $d): array
{
    $ruc = texto($d, 'ruc', false, 11);
    if ($ruc !== null && !preg_match('/^\d{11}$/', $ruc)) {
        throw new ApiError('El RUC del proveedor debe tener 11 dígitos.');
    }
    $telefono = texto($d, 'telefono', false, 20);
    if ($telefono !== null && !preg_match('/^[0-9 +()-]{6,20}$/', $telefono)) {
        throw new ApiError('El teléfono solo puede tener números, espacios y los signos + ( ) -.');
    }
    return [
        'nombre'    => texto($d, 'nombre', true, 150),
        'ruc'       => $ruc,
        'telefono'  => $telefono,
        'contacto'  => texto($d, 'contacto', false, 120),
        'direccion' => texto($d, 'direccion', false, 200),
    ];
}

function obtenerProveedor(int $id): array
{
    $st = db()->prepare('SELECT * FROM proveedores WHERE id = ? AND activo = 1');
    $st->execute([$id]);
    $p = $st->fetch();
    if (!$p) {
        throw new ApiError('Proveedor no encontrado.', 404);
    }
    return normalizarProveedor($p);
}

switch (metodo()) {
    case 'GET':
        requerirUsuario();
        $filas = db()->query('SELECT pr.*,
                (SELECT COUNT(*) FROM productos p WHERE p.proveedor_id = pr.id AND p.activo = 1) AS productos
            FROM proveedores pr WHERE pr.activo = 1 ORDER BY pr.nombre')->fetchAll();
        responder(array_map('normalizarProveedor', $filas));

    case 'POST':
        requerirAdmin();
        try {
            db()->prepare('INSERT INTO proveedores (nombre, ruc, telefono, contacto, direccion)
                VALUES (:nombre, :ruc, :telefono, :contacto, :direccion)')->execute(datosProveedor(cuerpo()));
        } catch (PDOException $e) {
            if (($e->errorInfo[1] ?? null) === 1062) {
                throw new ApiError('Ya hay un proveedor registrado con ese RUC.', 409);
            }
            throw $e;
        }
        responder(obtenerProveedor((int) db()->lastInsertId()), 201);

    case 'PUT':
        requerirAdmin();
        if (!$id) {
            throw new ApiError('Falta el id del proveedor.');
        }
        obtenerProveedor($id);
        db()->prepare('UPDATE proveedores SET nombre = :nombre, ruc = :ruc, telefono = :telefono,
            contacto = :contacto, direccion = :direccion WHERE id = :id')->execute(datosProveedor(cuerpo()) + ['id' => $id]);
        responder(obtenerProveedor($id));

    case 'DELETE':
        requerirAdmin();
        if (!$id) {
            throw new ApiError('Falta el id del proveedor.');
        }
        obtenerProveedor($id);
        // Se desactiva (y se libera el RUC) para no perder el historial de compras
        db()->prepare('UPDATE proveedores SET activo = 0, ruc = NULL WHERE id = ?')->execute([$id]);
        db()->prepare('UPDATE productos SET proveedor_id = NULL WHERE proveedor_id = ?')->execute([$id]);
        responder(['id' => $id, 'eliminado' => true]);

    default:
        responderError('Método no permitido.', 405);
}
