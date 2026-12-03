<?php
/**
 * /api/usuarios.php  (solo ADMIN)
 *   GET                 Lista de usuarios
 *   POST                Crear { nombre, usuario, password, rol }
 *   PUT    ?id=3        Editar { nombre?, rol?, activo?, password? }  (password = restablecer)
 */
require __DIR__ . '/_bootstrap.php';

$yo = requerirAdmin();
$id = isset($_GET['id']) ? (int) $_GET['id'] : null;

function obtenerUsuario(int $id): array
{
    $st = db()->prepare('SELECT * FROM usuarios WHERE id = ?');
    $st->execute([$id]);
    $u = $st->fetch();
    if (!$u) {
        throw new ApiError('Usuario no encontrado.', 404);
    }
    return normalizarUsuario($u);
}

function rolValido(mixed $rol): string
{
    $rol = strtoupper((string) $rol);
    if (!in_array($rol, ['ADMIN', 'CAJERO'], true)) {
        throw new ApiError('El rol debe ser ADMIN o CAJERO.');
    }
    return $rol;
}

function passwordValida(mixed $password): string
{
    $password = (string) $password;
    if (mb_strlen($password) < 6 || mb_strlen($password) > 72) {
        throw new ApiError('La contraseña debe tener entre 6 y 72 caracteres.');
    }
    return $password;
}

/** Evita dejar el sistema sin ningún administrador activo. */
function quedaOtroAdmin(int $excluirId): bool
{
    $st = db()->prepare("SELECT COUNT(*) FROM usuarios WHERE rol = 'ADMIN' AND activo = 1 AND id <> ?");
    $st->execute([$excluirId]);
    return (int) $st->fetchColumn() > 0;
}

switch (metodo()) {
    case 'GET':
        $filas = db()->query('SELECT * FROM usuarios ORDER BY activo DESC, rol, nombre')->fetchAll();
        responder(array_map('normalizarUsuario', $filas));

    case 'POST':
        $d = cuerpo();
        $usuario = strtolower(texto($d, 'usuario', true, 40));
        if (!preg_match('/^[a-z0-9._-]{3,40}$/', $usuario)) {
            throw new ApiError('El usuario debe tener de 3 a 40 letras, números, punto, guion o guion bajo (sin espacios).');
        }
        try {
            db()->prepare('INSERT INTO usuarios (nombre, usuario, password_hash, rol) VALUES (?, ?, ?, ?)')
                ->execute([
                    texto($d, 'nombre', true, 120),
                    $usuario,
                    password_hash(passwordValida($d['password'] ?? ''), PASSWORD_DEFAULT),
                    rolValido($d['rol'] ?? 'CAJERO'),
                ]);
        } catch (PDOException $e) {
            if (($e->errorInfo[1] ?? null) === 1062) {
                throw new ApiError("El usuario \"$usuario\" ya existe.", 409);
            }
            throw $e;
        }
        responder(obtenerUsuario((int) db()->lastInsertId()), 201);

    case 'PUT':
        if (!$id) {
            throw new ApiError('Falta el id del usuario.');
        }
        $actual = obtenerUsuario($id);
        $d = cuerpo();
        $nombre = texto($d, 'nombre', false, 120) ?? $actual['nombre'];
        $rol = isset($d['rol']) ? rolValido($d['rol']) : $actual['rol'];
        $activo = array_key_exists('activo', $d) ? (bool) $d['activo'] : $actual['activo'];

        $pierdeAdmin = $actual['rol'] === 'ADMIN' && $actual['activo'] && ($rol !== 'ADMIN' || !$activo);
        if ($pierdeAdmin && !quedaOtroAdmin($id)) {
            throw new ApiError('Debe quedar al menos un administrador activo.', 409);
        }

        db()->prepare('UPDATE usuarios SET nombre = ?, rol = ?, activo = ? WHERE id = ?')
            ->execute([$nombre, $rol, $activo ? 1 : 0, $id]);
        if (!empty($d['password'])) {
            db()->prepare('UPDATE usuarios SET password_hash = ?, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?')
                ->execute([password_hash(passwordValida($d['password']), PASSWORD_DEFAULT), $id]);
        }
        // Si se desactiva o cambia la contraseña, se cierran sus sesiones (salvo la mía)
        if (!$activo || !empty($d['password'])) {
            db()->prepare('DELETE FROM sesiones WHERE usuario_id = ? AND token_hash <> ?')
                ->execute([$id, hash('sha256', (string) tokenDeLaPeticion())]);
        }
        responder(obtenerUsuario($id));

    default:
        responderError('Método no permitido.', 405);
}
