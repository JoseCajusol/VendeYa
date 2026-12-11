<?php
declare(strict_types=1);

/** Cliente server-side para API Consulta y API Facturación de Factiliza. */
final class FactilizaConsultaService
{
    private string $token;
    private string $consultaBaseUrl;
    private string $facturacionBaseUrl;
    private int $timeout;
    private ?string $caInfo;

    public function __construct()
    {
        $this->cargarArchivoConfiguracion();
        $this->token = trim((string) getenv('FACTILIZA_TOKEN'));
        $ambiente = strtolower(trim((string) (getenv('FACTILIZA_ENV') ?: 'qa')));
        $this->consultaBaseUrl = rtrim((string) (getenv('FACTILIZA_CONSULTA_URL') ?: 'https://api.factiliza.com'), '/');
        $this->facturacionBaseUrl = rtrim((string) (getenv('FACTILIZA_FACTURACION_URL') ?: ($ambiente === 'produccion' ? 'https://apife.factiliza.com' : 'https://apife-qa.factiliza.com')), '/');
        $this->timeout = max(5, (int) (getenv('FACTILIZA_TIMEOUT') ?: 20));
        $this->caInfo = $this->buscarCertificadosRaiz();
    }

    /**
     * PHP de XAMPP no trae configurado curl.cainfo: sin la lista de certificados raíz, cURL no puede
     * verificar HTTPS ("unable to get local issuer certificate") y toda consulta a Factiliza falla.
     * Se usa, en orden: FACTILIZA_CAINFO, lo configurado en php.ini o el bundle que trae XAMPP.
     * La verificación SSL nunca se desactiva.
     */
    private function buscarCertificadosRaiz(): ?string
    {
        $propio = (string) getenv('FACTILIZA_CAINFO');
        if ($propio === '' && ini_get('curl.cainfo')) return null;
        foreach ([$propio, 'C:/xampp/apache/bin/curl-ca-bundle.crt', 'C:/xampp/perl/vendor/lib/Mozilla/CA/cacert.pem'] as $ruta) {
            if ($ruta !== '' && is_readable($ruta)) return $ruta;
        }
        return null;
    }

    private function cargarArchivoConfiguracion(): void
    {
        // El token real va en config/factiliza.env (ignorado por git). Se mantiene el nombre anterior por compatibilidad.
        $ruta = (string) getenv('FACTILIZA_ENV_FILE');
        if ($ruta === '') {
            $ruta = is_readable(__DIR__ . '/../config/factiliza.env')
                ? __DIR__ . '/../config/factiliza.env'
                : __DIR__ . '/../config/factiliza.example.env';
        }
        if (!is_readable($ruta)) return;
        foreach (file($ruta, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $linea) {
            $linea = trim($linea);
            if ($linea === '' || str_starts_with($linea, '#') || !str_contains($linea, '=')) continue;
            [$nombre, $valor] = explode('=', $linea, 2);
            $nombre = trim($nombre);
            $valor = trim($valor);
            if ($nombre !== '' && getenv($nombre) === false) putenv($nombre . '=' . trim($valor, "\\\"'"));
        }
    }

    public function disponible(): bool { return $this->token !== ''; }

    public function consultarDni(string $dni): array
    {
        $this->validar('/^\d{8}$/', $dni, 'El DNI debe tener 8 dígitos.');
        return $this->request('GET', $this->consultaBaseUrl . '/v1/dni/info/' . rawurlencode($dni));
    }

    public function consultarRuc(string $ruc): array
    {
        $this->validar('/^\d{11}$/', $ruc, 'El RUC debe tener 11 dígitos.');
        return $this->request('GET', $this->consultaBaseUrl . '/v1/ruc/info/' . rawurlencode($ruc));
    }

    public function emitirComprobante(array $payload): array
    {
        return $this->request('POST', $this->facturacionBaseUrl . '/api/v1/invoice/send', $payload);
    }

    public function descargarComprobante(string $recurso, array $payload): array
    {
        if (!in_array($recurso, ['pdf', 'xml', 'cdr'], true)) throw new RuntimeException('Recurso de comprobante no permitido.');
        return $this->request('POST', $this->facturacionBaseUrl . '/api/v1/invoice/' . $recurso, $payload);
    }

    private function validar(string $patron, string $valor, string $mensaje): void
    {
        if (!preg_match($patron, $valor)) throw new RuntimeException($mensaje);
        if (!$this->disponible()) throw new RuntimeException('La integración con Factiliza no está configurada en el servidor.');
    }

    private function request(string $metodo, string $url, ?array $payload = null): array
    {
        if (!$this->disponible()) throw new RuntimeException('La integración con Factiliza no está configurada en el servidor.');
        [$status, $body] = function_exists('curl_init') ? $this->enviarConCurl($metodo, $url, $payload) : $this->enviarConStreams($metodo, $url, $payload);
        $json = json_decode($body, true);
        if (!is_array($json)) throw new RuntimeException('Factiliza devolvió una respuesta no válida.');
        if ($status >= 400 || ($json['success'] ?? false) !== true) throw new RuntimeException((string) ($json['message'] ?? 'Factiliza rechazó la solicitud.'));
        return $json;
    }

    private function cabeceras(): array
    {
        return ['Authorization: Bearer ' . $this->token, 'Accept: application/json', 'Content-Type: application/json'];
    }

    /** @return array{0:int,1:string} [código HTTP, cuerpo] */
    private function enviarConCurl(string $metodo, string $url, ?array $payload): array
    {
        $ch = curl_init($url);
        $opciones = [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_TIMEOUT => $this->timeout, CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_HTTPHEADER => $this->cabeceras()];
        if ($this->caInfo !== null) $opciones[CURLOPT_CAINFO] = $this->caInfo;
        if ($payload !== null) $opciones[CURLOPT_POSTFIELDS] = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        curl_setopt_array($ch, $opciones);
        $body = curl_exec($ch);
        $curlError = curl_error($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if ($body === false || $curlError !== '') throw new RuntimeException('Factiliza no respondió. Intenta nuevamente.');
        return [$status, (string) $body];
    }

    /**
     * Alternativa sin cURL. En algunas instalaciones de XAMPP la extensión curl no carga dentro de Apache
     * (choque de versiones entre las DLL de OpenSSL/libssh2 de Apache y las de PHP), aunque sí funciona
     * en la consola. Los streams HTTPS de PHP solo necesitan la extensión openssl.
     * @return array{0:int,1:string} [código HTTP, cuerpo]
     */
    private function enviarConStreams(string $metodo, string $url, ?array $payload): array
    {
        if (!extension_loaded('openssl')) throw new RuntimeException('El servidor PHP no tiene habilitadas las extensiones curl ni openssl.');
        $ssl = ['verify_peer' => true, 'verify_peer_name' => true];
        if ($this->caInfo !== null) $ssl['cafile'] = $this->caInfo;
        $http = ['method' => $metodo, 'header' => implode("\r\n", $this->cabeceras()), 'timeout' => $this->timeout, 'ignore_errors' => true];
        if ($payload !== null) $http['content'] = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $body = @file_get_contents($url, false, stream_context_create(['http' => $http, 'ssl' => $ssl]));
        if ($body === false) throw new RuntimeException('Factiliza no respondió. Intenta nuevamente.');
        $status = 0;
        foreach (array_reverse($http_response_header ?? []) as $linea) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $linea, $m)) { $status = (int) $m[1]; break; }
        }
        return [$status, $body];
    }
}
