<?php
/**
 * Código común a todos los endpoints de la API de VendeYa:
 * cabeceras CORS, respuestas JSON, lectura del cuerpo, conexión PDO
 * y manejo centralizado de errores.
 */
declare(strict_types=1);

$config = require __DIR__ . '/../config/database.php';
date_default_timezone_set($config['timezone']);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

/** Error de negocio con código HTTP (400, 404, 409...). */
final class ApiError extends RuntimeException
{
    public function __construct(string $message, public readonly int $status = 400)
    {
        parent::__construct($message);
    }
}

function responder(mixed $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode(['ok' => true, 'data' => $data], JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    exit;
}

function responderError(string $mensaje, int $status = 400): never
{
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $mensaje], JSON_UNESCAPED_UNICODE);
    exit;
}

set_exception_handler(function (Throwable $e): void {
    if ($e instanceof ApiError) {
        responderError($e->getMessage(), $e->status);
    }
    if ($e instanceof PDOException && ($e->errorInfo[1] ?? null) === 1062) {
        responderError('Ya existe un registro con ese dato (por ejemplo, el código de barras).', 409);
    }
    // El detalle técnico queda solo en el log de Apache (C:\xampp\apache\logs\error.log);
    // no se envía al celular porque podría revelar rutas, tablas o datos internos.
    error_log('[VendeYa] ' . $e);
    responderError('Ocurrió un error interno en el servidor. Intenta nuevamente.', 500);
});

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        global $config;
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=%s',
            $config['host'], $config['port'], $config['database'], $config['charset']
        );
        try {
            $pdo = new PDO($dsn, $config['user'], $config['password'], [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ]);
        } catch (PDOException $e) {
            throw new ApiError('No se pudo conectar a MySQL. ¿Está encendido en XAMPP? ' . $e->getMessage(), 500);
        }
        $offset = (new DateTime())->format('P');
        $pdo->exec("SET time_zone = '$offset'");
    }
    return $pdo;
}

function metodo(): string
{
    return $_SERVER['REQUEST_METHOD'] ?? 'GET';
}

/** Cuerpo JSON de la petición como arreglo asociativo. */
function cuerpo(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        throw new ApiError('El cuerpo de la petición debe ser JSON válido.');
    }
    return $data;
}

function ahora(): string
{
    return date('Y-m-d H:i:s');
}

function texto(array $d, string $campo, bool $requerido = false, int $max = 255): ?string
{
    $v = isset($d[$campo]) ? trim((string) $d[$campo]) : '';
    if ($v === '') {
        if ($requerido) {
            throw new ApiError("El campo \"$campo\" es obligatorio.");
        }
        return null;
    }
    if (mb_strlen($v) > $max) {
        throw new ApiError("El campo \"$campo\" no puede tener más de $max caracteres.");
    }
    return $v;
}

function numero(array $d, string $campo, bool $requerido = false, float $min = 0): ?float
{
    if (!isset($d[$campo]) || $d[$campo] === '' || $d[$campo] === null) {
        if ($requerido) {
            throw new ApiError("El campo \"$campo\" es obligatorio.");
        }
        return null;
    }
    if (!is_numeric($d[$campo])) {
        throw new ApiError("El campo \"$campo\" debe ser un número.");
    }
    $n = (float) $d[$campo];
    if ($n < $min) {
        throw new ApiError("El campo \"$campo\" no puede ser menor que $min.");
    }
    return $n;
}

function entero(array $d, string $campo, bool $requerido = false, int $min = 0): ?int
{
    $n = numero($d, $campo, $requerido, $min);
    if ($n === null) {
        return null;
    }
    if (floor($n) !== $n) {
        throw new ApiError("El campo \"$campo\" debe ser un número entero.");
    }
    return (int) $n;
}

function umbralStock(): int
{
    return (int) db()->query('SELECT umbral_stock FROM configuracion WHERE id = 1')->fetchColumn();
}

/** Convierte columnas numéricas de MySQL (que llegan como string) a números. */
function normalizarProducto(array $p): array
{
    $p['id'] = (int) $p['id'];
    $p['categoria_id'] = $p['categoria_id'] !== null ? (int) $p['categoria_id'] : null;
    $p['precio_compra'] = (float) $p['precio_compra'];
    $p['precio_venta'] = (float) $p['precio_venta'];
    $p['stock'] = (int) $p['stock'];
    $p['activo'] = (bool) $p['activo'];
    $p['proveedor_id'] = isset($p['proveedor_id']) ? (int) $p['proveedor_id'] : null;
    $p['fecha_vencimiento'] = $p['fecha_vencimiento'] ?? null;
    $p['dias_para_vencer'] = $p['fecha_vencimiento']
        ? (int) (new DateTimeImmutable('today'))->diff(new DateTimeImmutable($p['fecha_vencimiento']))->format('%r%a')
        : null;
    $p['imagen_url'] = null;
    if (!empty($p['imagen'])) {
        $https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
        $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
        $base = rtrim(str_replace('\\', '/', dirname(dirname($_SERVER['SCRIPT_NAME'] ?? '/api/x.php'))), '/');
        $p['imagen_url'] = ($https ? 'https' : 'http') . "://$host$base/uploads/" . rawurlencode((string) $p['imagen']);
    }
    return $p;
}

// =====================================================================
//  Autenticación y roles
// =====================================================================

/** Duración de una sesión iniciada desde la app. */
const HORAS_SESION = 12;

/** Lee "Authorization: Bearer <token>" (Apache con mod_php a veces lo mueve a REDIRECT_HTTP_AUTHORIZATION). */
function tokenDeLaPeticion(): ?string
{
    $cabecera = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($cabecera === '' && function_exists('getallheaders')) {
        foreach (getallheaders() as $nombre => $valor) {
            if (strcasecmp($nombre, 'Authorization') === 0) {
                $cabecera = $valor;
            }
        }
    }
    return preg_match('/^Bearer\s+([A-Za-z0-9]{64})$/', trim((string) $cabecera), $m) ? $m[1] : null;
}

function normalizarUsuario(array $u): array
{
    return [
        'id'            => (int) $u['id'],
        'nombre'        => $u['nombre'],
        'usuario'       => $u['usuario'],
        'rol'           => $u['rol'],
        'activo'        => (bool) $u['activo'],
        'ultimo_acceso' => $u['ultimo_acceso'] ?? null,
    ];
}

/**
 * Devuelve el usuario dueño del token. Si se pasan roles, exige que tenga uno de ellos.
 * 401 = no inició sesión o la sesión venció (la app vuelve al login).
 * 403 = inició sesión, pero su rol no tiene permiso.
 */
function requerirUsuario(array $roles = []): array
{
    static $usuario = null;
    if ($usuario === null) {
        $token = tokenDeLaPeticion();
        if ($token === null) {
            throw new ApiError('Inicia sesión para continuar.', 401);
        }
        $st = db()->prepare('SELECT u.* FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
            WHERE s.token_hash = ? AND s.expira_en > NOW() AND u.activo = 1');
        $st->execute([hash('sha256', $token)]);
        $fila = $st->fetch();
        if (!$fila) {
            throw new ApiError('Tu sesión venció. Vuelve a iniciar sesión.', 401);
        }
        $usuario = normalizarUsuario($fila);
    }
    if ($roles && !in_array($usuario['rol'], $roles, true)) {
        throw new ApiError('Tu usuario (' . $usuario['rol'] . ') no tiene permiso para esta acción. Pide ayuda al administrador.', 403);
    }
    return $usuario;
}

function requerirAdmin(): array
{
    return requerirUsuario(['ADMIN']);
}

// =====================================================================
//  Caja
// =====================================================================

/**
 * Id de la caja ABIERTA del usuario, bloqueada hasta el final de la transacción
 * (así nadie la cierra mientras se registra una venta o un abono en ella).
 * Se llama dentro de una transacción. 409 si el usuario no abrió su caja.
 */
function requerirCajaAbierta(PDO $pdo, array $usuario): int
{
    $st = $pdo->prepare("SELECT id FROM cajas WHERE usuario_id = ? AND estado = 'ABIERTA' FOR UPDATE");
    $st->execute([$usuario['id']]);
    $id = $st->fetchColumn();
    if ($id === false) {
        throw new ApiError('Abre tu caja antes de cobrar: Más > Caja > Abrir caja.', 409);
    }
    return (int) $id;
}
