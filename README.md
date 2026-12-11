# VendeYa

App móvil Android (React Native + Expo + TypeScript) para que pequeños y medianos negocios registren productos, controlen su inventario, vendan con escáner de código de barras y cobren en **efectivo, Yape, Plin, tarjeta o fiado**. Incluye usuarios con roles (administrador y cajero), proveedores, fechas de vencimiento y **notificaciones locales** de stock bajo y productos por vencer.

## Funcionalidades

| Pantalla | Qué hace |
|---|---|
| **Vender** | Escanear con la cámara o buscar por nombre, carrito con cantidad editable y botón *Quitar*, total y botón *Cobrar* |
| **Escáner** | La cámara lee el código de barras, muestra nombre, precio y stock, y permite elegir la cantidad antes de agregar al carrito. Si el código no existe, ofrece registrarlo |
| **Login** | Usuario y contraseña; el rol define qué puede hacer cada uno. Sesión segura guardada en el Keystore del celular |
| **Cobrar** | Efectivo (monto recibido y vuelto), Yape (QR con el monto), Plin y Tarjeta (n.º de operación) o **Fiado** (cliente por DNI/RUC; si Factiliza falla se escribe a mano) |
| **Productos** | Lista, búsqueda, categorías, registrar/editar/eliminar (el código se puede escanear) |
| **Inventario** | Valor del inventario, stock bajo, filtro **Por vencer**, entradas con proveedor y lote, salidas/ajustes (admin) y kardex con usuario y proveedor |
| **Ventas** | Historial filtrable por fecha y método, vendedor y cliente, ticket en PDF, abonos y anulación con motivo (admin, devuelve el stock) |
| **Fiados** | Clientes que deben, total por cobrar y registro de abonos parciales |
| **Caja** | Apertura con efectivo inicial, ingresos y egresos de efectivo, cierre con arqueo (esperado vs. contado, sobrante o faltante), resumen por método de pago, historial y PDF. Sin caja abierta no se puede cobrar ni registrar abonos |
| **Proveedores / Usuarios** | Registro de proveedores (con llamada directa) y gestión de cuentas de cajeros y administradores |
| **Notificaciones** | Avisos de stock bajo tras una venta y de vencimientos a las 8:00 a. m.; funcionan con la app cerrada y, si se niega el permiso, la app avisa dentro de la pantalla |
| **Reportes** (admin) | Ventas e inventario **diario, semanal, mensual y anual**, ganancia y margen, fiado pendiente, gráfico y PDF |
| **Ajustes** | Conexión con XAMPP; el admin además edita datos del negocio, Yape (QR), Plin, umbral de stock y días de aviso de vencimiento |

Cada venta descuenta el stock automáticamente dentro de una transacción de MySQL. Cuando un producto queda con **5 unidades o menos** (configurable), la app avisa para reponerlo.

## Estructura

```
backend/            API REST en PHP para XAMPP (Apache + MySQL)
  api/              auth, usuarios, productos, categorias, proveedores, inventario, ventas, fiado, reportes, configuracion, clientes, comprobantes
  config/           datos de conexión a MySQL (database.php)
  uploads/          imagen del QR de Yape
database/
  vendeya_db.sql    crea la base de datos vendeya_db
  datos_prueba.sql  (opcional) productos de ejemplo
  migraciones/      cambios para bases ya creadas (004 = usuarios, proveedores, vencimientos, fiado; 005 = caja)
src/
  app/              pantallas (Expo Router)
  components/       componentes reutilizables
  services/api.ts   cliente de la API
  store/            estado global (Zustand), sincroniza todas las pantallas
  utils/            formatos y generación de PDF
```

## Puesta en marcha

### 1. Base de datos (XAMPP)
1. Enciende **Apache** y **MySQL** en el panel de XAMPP.
2. En phpMyAdmin → **Importar** → `database/vendeya_db.sql`. Opcional: importa también `database/datos_prueba.sql`.
3. Luego, con la base `vendeya_db` seleccionada, importa, en orden, `database/migraciones/004_usuarios_proveedores_fiado.sql` y `database/migraciones/005_caja.sql` (se pueden ejecutar más de una vez sin dañar datos).
4. Si tu usuario `root` tiene contraseña, escríbela en `backend/config/database.php`.

### 2. Backend en Apache
Apache debe servir la carpeta `backend` como `http://localhost/vendeya`. Crea un enlace (CMD como administrador si te lo pide):

```bat
mklink /J C:\xampp\htdocs\vendeya "C:\ruta\al\proyecto\VendeYa\backend"
```

Comprueba abriendo `http://localhost/vendeya/api/productos.php` en el navegador.

### 3. App en el celular
```bash
npm install
npx expo start
```
Escanea el QR con **Expo Go**. El celular y la PC deben estar en la **misma red Wi-Fi**.
La app usa por defecto `http://<IP-de-tu-PC>/vendeya/api`; puedes cambiarla en **Ajustes**.
Si no conecta, permite Apache en el **Firewall de Windows** para redes privadas.

## Comandos útiles
```bash
npx tsc --noEmit   # revisar tipos
npm run lint       # revisar código
```

## Usuarios de prueba

| Usuario | Contraseña | Rol |
|---|---|---|
| `admin` | `admin123` | Administrador |
| `cajero` | `cajero123` | Cajero |

Cambia estas contraseñas desde **Más → Mi cuenta** antes de usar la app en un negocio real.

## Generar el APK (sin Expo Go)

1. En `eas.json`, perfil `preview`, cambia `EXPO_PUBLIC_API_URL` por la IP de tu PC.
2. Ejecuta:
   ```bash
   npm install -g eas-cli
   eas login
   eas build -p android --profile preview
   ```
3. Descarga el `.apk` desde el enlace que da EAS e instálalo en el celular.
