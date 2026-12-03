<?php
/**
 * /api/auth.php
 *   POST    { usuario, password, dispositivo? }   Iniciar sesión -> { token, expira_en, usuario }
 *   GET                                           Usuario de la sesión actual
 *   PUT     { password_actual, password_nueva }   Cambiar mi contraseña
 *   DELETE                                        Cerrar sesión (invalida el token)
 *
 * Seguridad:
 *   - Contraseñas con password_hash()/password_verify() (bcrypt).
 *   - El token (64 caracteres aleatorios) se entrega una sola vez; en la BD solo queda su SHA-256.
 *   - 5 intentos fallidos bloquean el usuario 5 minutos.
 */
require __DIR__ . '/_bootstrap.php';

const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 5;

function validarPasswordNueva(?string $password): string
{
    if ($password === null || mb_strlen($password) < 6) {
        throw new ApiError('La contraseña debe tener al menos 6 caracteres.');
    }
    if (mb_strlen($password) > 72) {
        throw new ApiError('La contraseña no puede tener más de 72 caracteres.');
    }
    return $password;
}

switch (metodo()) {
    case 'POST':
        $d = cuerpo();
        $usuario = strtolower(texto($d, 'usuario', true, 40));
        $password = (string) ($d['password'] ?? '');
        if ($password === '') {
            throw new ApiError('Escribe tu contraseña.');
        }

        $st = db()->prepare('SELECT * FROM usuarios WHERE usuario = ?');
        $st->execute([$usuario]);
        $u = $st->fetch();

        // Mismo mensaje si el usuario no existe o la contraseña falla: no revela qué usuarios existen
        $mensajeFallo = 'Usuario o contraseña incorrectos.';
        if (!$u || !$u['activo']) {
            // Verificar contra un hash de relleno tarda lo mismo: no se puede adivinar qué usuarios existen midiendo el tiempo
            password_verify($password, '$2y$12$viVtPiBUeLY7zuzps.e1sOxb1fcjaLCGbROT2vFH4NzRhtbE5nd1S');
            throw new ApiError($mensajeFallo, 401);
        }
        if ($u['bloqueado_hasta'] !== null && strtotime($u['bloqueado_hasta']) > time()) {
            $minutos = (int) ceil((strtotime($u['bloqueado_hasta']) - time()) / 60);
            throw new ApiError("Demasiados intentos fallidos. Intenta de nuevo en $minutos minuto(s).", 429);
        }
        if (!password_verify($password, $u['password_hash'])) {
            $intentos = (int) $u['intentos_fallidos'] + 1;
            $bloqueo = $intentos >= MAX_INTENTOS ? date('Y-m-d H:i:s', time() + MINUTOS_BLOQUEO * 60) : null;
            db()->prepare('UPDATE usuarios SET intentos_fallidos = ?, bloqueado_hasta = ? WHERE id = ?')
                ->execute([$bloqueo ? 0 : $intentos, $bloqueo, $u['id']]);
            if ($bloqueo) {
                throw new ApiError('Demasiados intentos fallidos. El usuario quedó bloqueado ' . MINUTOS_BLOQUEO . ' minutos.', 429);
            }
            $restantes = MAX_INTENTOS - $intentos;
            throw new ApiError("$mensajeFallo Te quedan $restantes intento(s).", 401);
        }

        if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) {
            db()->prepare('UPDATE usuarios SET password_hash = ? WHERE id = ?')
                ->execute([password_hash($password, PASSWORD_DEFAULT), $u['id']]);
        }

        $token = bin2hex(random_bytes(32));
        $expira = date('Y-m-d H:i:s', time() + HORAS_SESION * 3600);
        db()->prepare('INSERT INTO sesiones (usuario_id, token_hash, dispositivo, expira_en) VALUES (?, ?, ?, ?)')
            ->execute([$u['id'], hash('sha256', $token), texto($d, 'dispositivo', false, 120), $expira]);
        db()->prepare('UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_acceso = ? WHERE id = ?')
            ->execute([ahora(), $u['id']]);
        // Limpieza de sesiones vencidas
        db()->exec('DELETE FROM sesiones WHERE expira_en < NOW()');

        $u['ultimo_acceso'] = ahora();
        responder(['token' => $token, 'expira_en' => $expira, 'usuario' => normalizarUsuario($u)], 201);

    case 'GET':
        responder(requerirUsuario());

    case 'PUT':
        $yo = requerirUsuario();
        $d = cuerpo();
        $st = db()->prepare('SELECT password_hash FROM usuarios WHERE id = ?');
        $st->execute([$yo['id']]);
        if (!password_verify((string) ($d['password_actual'] ?? ''), (string) $st->fetchColumn())) {
            throw new ApiError('La contraseña actual no es correcta.');
        }
        $nueva = validarPasswordNueva(isset($d['password_nueva']) ? (string) $d['password_nueva'] : null);
        db()->prepare('UPDATE usuarios SET password_hash = ? WHERE id = ?')
            ->execute([password_hash($nueva, PASSWORD_DEFAULT), $yo['id']]);
        // Cierra las demás sesiones abiertas de este usuario
        db()->prepare('DELETE FROM sesiones WHERE usuario_id = ? AND token_hash <> ?')
            ->execute([$yo['id'], hash('sha256', (string) tokenDeLaPeticion())]);
        responder(['cambiada' => true]);

    case 'DELETE':
        $token = tokenDeLaPeticion();
        if ($token !== null) {
            db()->prepare('DELETE FROM sesiones WHERE token_hash = ?')->execute([hash('sha256', $token)]);
        }
        responder(['sesion_cerrada' => true]);

    default:
        responderError('Método no permitido.', 405);
}
