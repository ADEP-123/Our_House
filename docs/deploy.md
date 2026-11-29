# Despliegue en Vercel + Neon (gratis, sin tarjeta)

Arquitectura de producción:

```
Navegador / PWA ──HTTPS──► Vercel: proyecto "our-house" (Angular, archivos estáticos)
                              └─ /api/* ──proxy──► Vercel: proyecto "our-house-api" (Express como función)
                                                        └──TLS──► Neon (PostgreSQL)
```

- **Dos proyectos de Vercel en el mismo repo:** uno con raíz `frontend/` y otro con raíz `backend/`.
- **Proxy de `/api`:** el frontend reenvía `/api/*` a la API (ver `frontend/vercel.json`). Así el navegador ve un solo dominio y no hace falta CORS.
- **Despliegue automático:** Vercel despliega solo desde GitHub. `main` va a producción y cualquier otra rama genera una *preview* con su propia URL.
- **HTTPS:** viene incluido, así que la PWA se puede instalar sin comprar dominio.

> El plan Hobby de Vercel es gratis y solo para uso personal o no comercial. Si algún día la app se vende como producto, hay que pasar a Pro.

## 1. Base de datos en Neon

1. Entra a https://neon.tech con tu cuenta de GitHub o Google. No pide tarjeta.
2. Crea un proyecto llamado `our-house`, con Postgres en su última versión. Región: **AWS US West 2 (Oregon)**, la más cercana a California.
3. En el dashboard ve a **Connect**, activa **Connection pooling** y copia la cadena de conexión. Debe tener `-pooler` en el host y terminar en `?sslmode=require`. Ese valor es `DATABASE_URL`.

La base se apaga sola cuando no se usa y vuelve a encender en la siguiente consulta. Esa primera consulta tarda un poco más, menos de un segundo.

## 2. API en Vercel (`our-house-api`)

1. Entra a https://vercel.com con GitHub. Usa el plan **Hobby**, que no pide tarjeta.
2. Ve a **Add New… > Project** e importa el repo `Our_House`.
3. En **Project Name** pon `our-house-api`.
4. En **Root Directory** pon `backend`. Vercel detecta Express solo; no hay que cambiar los comandos de build.
5. En **Environment Variables** agrega `DATABASE_URL` con la cadena de Neon, para *Production* y *Preview*.
6. Haz clic en **Deploy**.
7. Abre `https://our-house-api.vercel.app/api/health`. Debe responder `{"status":"ok","db":"up",...}`.

> Si el nombre `our-house-api` ya está tomado, Vercel te asignará otra URL. En ese caso actualiza el `destination` en `frontend/vercel.json` con esa URL y haz commit.

La región de la función está fijada en `pdx1` (Portland), junto a la base de Neon en Oregon. Eso se define en `backend/vercel.json`.

## 3. PWA en Vercel (`our-house`)

1. Ve a **Add New… > Project** e importa otra vez el mismo repo.
2. En **Project Name** pon `our-house`.
3. En **Root Directory** pon `frontend`. Vercel detecta Angular solo.
4. Haz clic en **Deploy**.
5. Abre `https://our-house.vercel.app`. Debe mostrar "Servidor y base de datos conectados". Desde el celular, usa "Agregar a pantalla de inicio" para instalarla.

## 4. Ajustes recomendados (en cada proyecto)

- En **Settings > Git**, revisa que **Production Branch** sea `main`.
- En **Settings > Build and Deployment**, activa **Skip deployments when there are no changes to the root directory or its dependencies**. Así, un cambio solo en `backend/` no reconstruye la PWA, y al revés.

## Cómo queda el flujo

- **Push a `feat/...` o `fase-...`:** GitHub Actions corre las pruebas y los builds (workflow CI), y Vercel crea una URL de preview.
- **Merge de la fase a `main`:** Vercel despliega a producción.

> Las previews del frontend también reenvían `/api` a la API de producción.

## 5. Usuarios, correos y avatares (fase 1)

Haz esto **antes** de mergear la fase 1 a `main`. En producción la API no arranca sin `JWT_SECRET`.

### 5.1 Gmail para enviar correos

1. Crea una cuenta de Gmail solo para la app (por ejemplo, `ourhouse.app@gmail.com`).
2. Activa la **verificación en 2 pasos** en https://myaccount.google.com/security.
3. Entra a https://myaccount.google.com/apppasswords, crea una contraseña de aplicación llamada `Our House` y copia las 16 letras, sin espacios.

### 5.2 Variables del proyecto `our-house-api` en Vercel

Ve a Settings > Environment Variables y agrega estas variables para *Production* y *Preview*:

| Variable | Valor |
|---|---|
| `JWT_SECRET` | Texto aleatorio de 32 caracteres o más. Puedes generarlo con `openssl rand -base64 48` o con cualquier generador de contraseñas largas. |
| `APP_URL` | La URL de la PWA, por ejemplo `https://our-house-fawn.vercel.app` (sin `/` al final). Se usa en los enlaces de los correos. |
| `SMTP_USER` | El Gmail de la app |
| `SMTP_PASS` | La contraseña de aplicación de 16 letras |
| `MAIL_FROM_NAME` | Opcional; por defecto es `Our House` |

### 5.3 Fotos de perfil y de grupo (Vercel Blob)

1. En el proyecto `our-house-api` ve a **Storage > Create Database > Blob**. Ponle el nombre `our-house-avatars` y conéctalo al proyecto.
2. Vercel agrega solo la variable `BLOB_READ_WRITE_TOKEN`.

Mientras no exista el Blob store, la app funciona igual, pero solo con avatares predefinidos o iniciales.

### 5.4 Migraciones de la base de datos

Las tablas se crean con los archivos de `backend/migrations/`, en orden y una sola vez.

- **Automático:** en GitHub ve a Settings > Secrets and variables > Actions y crea el secret `DATABASE_URL` con la cadena de Neon **sin** `-pooler`. Con eso, el workflow **Migraciones** se ejecuta solo cuando llegan migraciones nuevas a `main`, y también se puede lanzar a mano desde Actions.
- **Manual:** desde tu equipo:

```bash
cd backend
DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require" npm run migrate
```

Después de cambiar variables, haz **Redeploy** del proyecto `our-house-api` para que las tome.

## 6. Listas (fase 2)

- **Migraciones:** `005_miembro_supervisado`, `006_listas` y `007_bitacora`. Las aplica el workflow **Migraciones** al llegar a `main` (o a mano con `npm run migrate`, como en 5.4). No hay que crear nada en Neon.
- **Variable opcional** en `our-house-api`: `LIST_ARCHIVE_RETENTION_DAYS`, los días que una lista archivada espera antes de borrarse sola. Si no se define, son 15. El borrado ocurre al abrir las listas del grupo, sin tareas programadas.
- **Sin conexión:** funciona con la PWA publicada (el service worker no corre en `ng serve`). Las listas que se abrieron con conexión quedan guardadas en el dispositivo; los cambios hechos sin red se envían solos al volver. Cerrar sesión borra esa copia.

## 7. Listas avanzadas y recordatorios (fase 3)

- **Migraciones:** de `008_notificaciones` a `013_google_calendar`. Las aplica el workflow **Migraciones** al llegar a `main`.
- **Correos nuevos:** lista nueva del grupo, tarea asignada y recordatorios. Usan el mismo Gmail de la sección 5.1. Gmail permite unos 500 correos al día, de sobra para un grupo familiar. Cada persona los apaga en Perfil > Notificaciones.

### 7.1 Recordatorios cada hora

Vercel gratis solo permite tareas programadas una vez al día, así que el reloj es un workflow de GitHub (gratis en repos públicos) que llama a la API cada hora.

1. Genera una clave larga (por ejemplo con `openssl rand -base64 32`).
2. En Vercel, proyecto `our-house-api` > Settings > Environment Variables: agrega `CRON_SECRET` con esa clave y haz **Redeploy**.
3. En GitHub > Settings > Secrets and variables > Actions:
   - pestaña **Secrets**: `CRON_SECRET` con la misma clave;
   - pestaña **Variables**: `API_URL` = `https://our-house-api.vercel.app`.
4. En Actions > **Recordatorios** > **Run workflow** pruébalo a mano: debe terminar en verde y mostrar `{"sent":0,"scheduled":0,"cardReminders":0,"debtReminders":0}`. Los números son los correos de tareas enviados, los movimientos programados registrados y los avisos de tarjetas y de deudas (fase 9).

Notas:
- GitHub puede atrasar unos minutos cada ejecución; la API envía cada recordatorio una sola vez por día y persona.
- En repos públicos, GitHub **pausa los workflows programados tras 60 días sin actividad** en el repo. Si pasa, te avisa por correo; se reactiva con un clic en Actions o con cualquier push.
- El mismo envío repasa Google Calendar: borra eventos de tareas eliminadas, actualiza los de pago de las tarjetas y reintenta lo que haya fallado.
- También confirma las tasas de cambio que quedaron pendientes (moneda por cuenta, fase 11, sección 16.4).

## 8. Google Calendar

Opcional. Sin estas variables la app funciona igual y la opción no aparece activa. Se hace una sola vez, unos 15 minutos.

1. Entra a [console.cloud.google.com](https://console.cloud.google.com) con tu cuenta de Google y crea un proyecto llamado **Our House**.
2. **APIs y servicios > Biblioteca**: busca **Google Calendar API** y pulsa **Habilitar**.
3. **Google Auth Platform** (o "Pantalla de consentimiento de OAuth"):
   - **Branding / Información de la app**: nombre `Our House`, tu correo como soporte y como contacto del desarrollador. Sin logo (subir uno obliga a pasar la verificación de Google). Enlaces de la app:
     - página principal: `https://our-house-fawn.vercel.app`
     - política de privacidad: `https://our-house-fawn.vercel.app/privacidad`
     - términos de uso: `https://our-house-fawn.vercel.app/terminos`
     - dominios autorizados: `our-house-fawn.vercel.app`

     Las páginas de privacidad y términos tienen que estar publicadas (la fase 3 en `main`) antes de pulsar **Publicar app**. El correo de contacto que muestran está en `frontend/src/app/features/legal/legal-content.ts`.
   - **Público (Audience)**: tipo **Externo**. Luego pulsa **Publicar app** para pasarla a **En producción**. Importante: en modo "Prueba" Google corta el permiso cada 7 días y habría que reconectar.
   - **Acceso a datos (Data access)**: agrega los permisos `openid`, `.../auth/userinfo.email` y `https://www.googleapis.com/auth/calendar.app.created`. Este último solo deja a la app crear y manejar su propio calendario "Our House", no ve tus otros calendarios.
4. **Clientes (Clients) > Crear cliente**: tipo **Aplicación web**, nombre `Our House`. En **URI de redireccionamiento autorizados** agrega:
   - `https://our-house-fawn.vercel.app/api/google/callback`
   - `http://localhost:4200/api/google/callback` (para desarrollo)
5. Copia el **ID de cliente** y el **Secreto**. En Vercel, proyecto `our-house-api`, agrega `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` y haz **Redeploy**.
6. En la app: Perfil > Google Calendar > **Conectar**. Como la app no pasó la verificación de Google (no hace falta para uso familiar, hasta 100 personas), Google muestra "Google no verificó esta app": toca **Configuración avanzada** > **Ir a Our House** y acepta.

Cómo funciona: cada tarea con fecha aparece en el calendario "Our House" de su responsable (o de quien la creó, si no tiene). Con hora, dura 30 minutos con aviso 30 minutos antes; sin hora, es de todo el día con aviso a las 9 del día anterior. Al completarla su título pasa a "✓ tarea". El refresh token se guarda cifrado con una clave derivada de `JWT_SECRET`: si cambias `JWT_SECRET`, cada persona tiene que volver a conectar.

## 9. Listas secretas y opciones de listas (fase 4)

- **Migraciones:** de `014_opciones_listas` a `016_listas_secretas`. Las aplica el workflow **Migraciones** al llegar a `main`. Las listas existentes conservan sus campos: las de compras quedan con cantidad, categoría y compras, y las de tareas con responsable, fecha y subtareas.
- **Clave de las listas secretas (obligatoria para usarlas):**
  1. Genera una clave: `openssl rand -base64 32` (o cualquier generador de 32 bytes en base64).
  2. En Vercel, proyecto `our-house-api`: agrega `SECRETS_KEY` con ese valor y haz **Redeploy**.
  3. **Guárdala también en un gestor de contraseñas.** Si se pierde o se cambia, la información secreta ya guardada no se puede leer. No la pongas en el repo.

  Sin `SECRETS_KEY`, crear o ver elementos secretos responde "Las listas secretas no están configuradas en el servidor". El resto de la app funciona igual.
- **Cómo se protege:** cada elemento se cifra con AES-256-GCM y una clave propia derivada de `SECRETS_KEY` (HKDF con un valor aleatorio por elemento, ligada a su lista y elemento). Ver los valores pide un código de 6 dígitos al correo (vence en 10 minutos, un uso, 5 intentos). El desbloqueo vive solo en la pantalla abierta y se pierde al salir. Nada de una lista secreta se guarda en el dispositivo.
- **Borrado:** borrar un elemento o una lista secreta la elimina de la base de datos en el acto. Neon puede conservar un historial interno de unas horas para recuperación, siempre cifrado.

## 10. Mejoras diarias (fase 5)

- **Migraciones:** `017_descripcion` (la nota de cada elemento pasa a ser su descripción, hasta 2000 caracteres) y `018_repeticion` (repetición, turnos y la opción **Repetir**, que queda activada en las listas de compras y de tareas que ya existen). Las aplica el workflow **Migraciones** al llegar a `main`. No hay variables nuevas.
- **Tareas que se repiten:** al completarla pasa a su siguiente fecha (fechas fijas o "desde el día en que se hace"), con las subtareas desmarcadas y, si tiene turnos, con la siguiente persona como responsable (le llega el correo de asignación). Las que no tienen fecha, como "Leche cada semana", quedan hechas hasta que les vuelve a tocar: reaparecen al abrir las listas, en Mis tareas y en el envío de cada hora (el mismo workflow de recordatorios).
- **Google Calendar:** el evento de la vez que se completó queda como "✓ tarea" y se crea uno nuevo para la siguiente fecha. "Saltar esta vez" mueve el mismo evento.
- **Ícono de la app:** los archivos de `frontend/public/icons/` y `favicon.ico` salen del dibujo de `frontend/src/app/core/brand/app-icon.ts`, con el color de siempre. La app instalada mantiene ese ícono; el de la pestaña del navegador toma el color principal de la paleta de cada persona. Si el teléfono ya tenía la app instalada, el ícono nuevo aparece cuando el sistema actualiza la app (en Android puede tardar un día; reinstalarla lo cambia al momento).
- **Tareas vencidas:** el título de la pestaña muestra cuántas tareas tuyas están vencidas, por ejemplo "(2) Our House". En la app instalada aparece además como globito sobre el ícono donde el sistema lo permite (Chrome y Edge en escritorio y Android, Safari en iOS 16.4 o más con la app agregada a la pantalla de inicio).

## 11. Temporadas (fase 6)

- **Sin migraciones ni variables nuevas:** el tema, el patrón y el modo automático se guardan en la misma columna `theme` de cada persona.
- **Temas de temporada:** primavera, verano, otoño, invierno, Navidad, Halloween, Amor y Año nuevo, cada uno en versión clara y oscura. Todos cumplen el contraste mínimo de lectura (4.5:1), igual que los clásicos.
- **Patrón de fondo:** se elige aparte de los colores (el del tema, ninguno, uno de los 10 dibujos o cualquier emoji) con intensidad suave, media o marcada. Se dibuja en el navegador con los colores de la paleta: no hay imágenes que subir ni guardar, y funciona sin conexión. Solo se ve en el fondo; tarjetas y formularios quedan lisos.
- **Modo automático:** es opcional. Cada día usa el tema de la fiesta o, si no hay, el de la estación según el hemisferio que elija la persona. Fiestas: Halloween del 15 al 31 de octubre, Navidad del 1 al 26 de diciembre, Año nuevo del 27 de diciembre al 6 de enero, Amor del 1 al 14 de febrero. Las estaciones van por meses completos (en el norte, invierno de diciembre a febrero). La app revisa la fecha al volver a abrirla y cada hora.
- **Ícono de la pestaña:** durante una fiesta lleva su detalle (gorro, calabaza, corazón o estrella), elija la persona el tema que elija. La app instalada mantiene su ícono.
- **Inicio de sesión:** en escritorio, el panel de la marca lleva el patrón de la temporada.

## 12. Finanzas (fase 7)

- **Migraciones:** de `019_cuentas` a `026_pago_compras`. Las aplica el workflow **Migraciones** al llegar a `main`. No borran ni cambian datos de las fases anteriores: las listas de compras siguen igual y solo ganan "Registrar pago".
- **Sin variables nuevas:** los movimientos programados usan el mismo workflow **Recordatorios** de la sección 7.1 (cada hora, con `CRON_SECRET`). Si ese workflow no está configurado, los programados no se registran solos, pero el resto de finanzas funciona.
- **Moneda:** cada grupo tiene una moneda, la que elige un líder en la configuración del grupo. Desde la fase 11 cada cuenta puede ir en otra moneda, con conversión por movimiento (sección 16.4).
- **Correos nuevos:** usan el mismo Gmail de la sección 5.1.
  - **Avisos de finanzas:** presupuesto al 80 % y al 100 %, meta de ahorro cumplida y disponible bajo de una cuenta.
  - **Programados:** antes de cobrar, al registrarse, pendiente de confirmar y cuando un programado se pausa solo.
  - Cada persona los apaga en Perfil > Notificaciones. Vienen activados.
- **Sin conexión:** con la PWA publicada, las cuentas que se abrieron con conexión quedan guardadas en el dispositivo. Sin red se pueden agregar, editar y borrar movimientos, transferir y ajustar saldos; los cambios se envían solos al volver. Necesitan conexión: crear o cambiar cuentas y categorías, el resumen, importar y exportar, ahorros, cambiar programados y "Registrar pago". Cerrar sesión borra esa copia.
- **Importar tus datos:** en Finanzas > **Importar**, descarga la plantilla (trae las cuentas y categorías del grupo) o sube tu propio Excel con las hojas Movimientos, Cuentas y Categorías, en español o inglés. Antes de guardar muestra qué pasa con cada fila; las filas con error se saltan. Volver a importar el mismo archivo actualiza los movimientos con ID en lugar de duplicarlos. Límites: 5 MB y 5.000 movimientos por archivo (la API acepta hasta 4 MB de datos, dentro del límite de 4,5 MB de Vercel).
- **Exportar:** en Excel (con hoja de resumen) o CSV. El Excel exportado se puede volver a importar. Desde la fase 11 el botón está en el encabezado de Finanzas, junto a Importar (sección 16.1).
- **Dependencias nuevas del frontend:** `read-excel-file` y `write-excel-file`. Se cargan solo al importar o exportar, así que no hacen más lenta la app.
- **Permisos de las cuentas:** quien crea una cuenta decide quién la ve (todo el grupo, personas elegidas o solo yo) y quién puede agregar movimientos. Los líderes ven las cuentas privadas de los supervisados en modo lectura, después de un aviso.

## 13. Tutoriales (fase 8)

- **Migración:** `027_tutoriales` agrega `users.tutorials` (jsonb). La aplica el workflow **Migraciones** al llegar a `main`. Sin variables nuevas. Si otra rama también trae una `027_…` con otro nombre no hay problema: las migraciones se registran por nombre.
- **Qué hay:** cuatro tutoriales cortos (Listas, Tu cuenta, Google Calendar y Finanzas) con pasos opcionales al final. Se ofrecen la primera vez que la persona entra a Listas, a Finanzas, a Apariencia o Perfil, y a la sección de Google Calendar del Perfil (esta última solo si el servidor tiene Google configurado). Saltar cuenta como visto. El botón «?» de cada módulo los vuelve a abrir. Si alguien sale a la mitad, la próxima vez se le ofrece seguir donde quedó.
- **Nada de la práctica se guarda:** cada tutorial abre una copia de la pantalla (`/tutorial/listas`, `/tutorial/cuenta`, `/tutorial/calendario`). Las listas usan un almacén en memoria; los cambios de la cuenta (tema, foto, idioma, avisos) se responden en el navegador y al salir la cuenta vuelve a como estaba. Además, mientras dura la práctica el navegador rechaza cualquier otro cambio hacia la API (`PRACTICE_MODE`). Lo único que se guarda es el estado de cada tutorial: `PUT /api/me/tutorials/:id` con `{ state: 'done' | 'skipped' | 'progress', step? }`.
- **Google Calendar en la práctica:** la conexión se simula (botón, permiso y una vista previa del calendario). Al final, «Conectar de verdad» lleva al Perfil.
- **Finanzas:** su tutorial corre sobre las pantallas reales de Finanzas (no en una copia), con datos de práctica en memoria: mientras dura, todas las llamadas de Finanzas (también las lecturas) se responden en el navegador y su cola sin conexión no guarda ni envía nada; al terminar vuelven los datos reales. Lo básico (cuentas, gasto, transferencia y resumen) y opcionales (tarjetas, presupuesto, ahorros, programados, importar y exportar, compras desde las listas). El Resumen de práctica usa una copia de `backend/src/lib/summary.ts` en `frontend/src/app/features/finance/tutorial/practice-summary.ts`: si cambia uno, hay que cambiar el otro.
- **Primeros pasos:** tarjeta en Inicio (crear la primera lista, elegir un tema, conectar Google Calendar si está disponible) que se marca sola, desaparece al completarse y se puede ocultar.

## 14. Finanzas plus (fase 9)

- **Migraciones:** `028_pago_tarjetas` y `029_deudas`. Las aplica el workflow **Migraciones** al llegar a `main`. No cambian datos existentes: las tarjetas quedan sin día de pago hasta que alguien lo elija.
- **Sin variables nuevas.** Los avisos de tarjetas y de deudas usan el workflow **Recordatorios** de la sección 7.1 y el Gmail de la sección 5.1. El evento de pago de las tarjetas usa Google Calendar (sección 8) solo si está configurado.

### 14.1 Lo nuevo en Finanzas

- **Solo se desplazan los movimientos.** En computador quedan fijos el encabezado, las pestañas de las cuentas, la barra con los filtros y los títulos de las columnas. En el celular quedan fijas las pestañas, y el botón 🔍 trae la búsqueda sin volver arriba.
- **Exportar varias cuentas.** Se elige esta cuenta, todas o algunas, y todo el período o un rango. Sale en un solo archivo: el Excel en el formato de importar y el CSV con la columna Cuenta. (Desde la fase 11 se exporta desde el encabezado de Finanzas; sección 16.1.)
- **🧮 Contar efectivo** (solo en cuentas de efectivo).
  - Billetes y monedas de USD, EUR, COP, MXN, ARS, CLP, PEN, BRL, GBP y CAD. Con otra moneda se usan "Otros" y la calculadora.
  - Una calculadora normal y "Ajustar saldo a este total".
  - Para sumar otra moneda, agrega sus denominaciones en `frontend/src/app/features/finance/cash-logic.ts`.
- **Cuentas en los montos.** Cualquier monto de Finanzas acepta "12500+3000-500", "3x20.000" o paréntesis, y muestra el resultado al salir del campo. El teclado numérico del iPhone no trae "+": ahí está la calculadora. La importación también entiende cuentas: una celda "10+5" entra como 15.

### 14.2 Pago de las tarjetas de crédito

- Cada tarjeta puede tener un **día de pago** y un **día de corte** (opcional). En meses más cortos se usa el último día.
- **Qué se debe pagar:**
  - Con corte: la deuda al cierre del corte, menos los pagos registrados después (transferencias o entradas a la tarjeta).
  - Sin corte: toda la deuda.
- La hoja de la tarjeta lo muestra: "💳 Pago: 15 de cada mes · faltan 3 días · 350,00 por pagar".
- **Correos:** van a quien creó la tarjeta y a quienes la editan.
  - Usan sus recordatorios de tareas (desde X días antes, cada N días, a su hora) y paran al registrar el pago.
  - Se apagan con "Avisos de finanzas" en el perfil.
- **Google Calendar:** un evento de todo el día en la fecha de pago, en el calendario "Our House" de quien creó la tarjeta: "💳 Pagar Visa · 350,00 US$".
  - Se actualiza con cada movimiento y queda "✓ 💳 Pagar Visa" al pagar. Hay uno por mes.
  - Quitar el día de pago o archivar la tarjeta borra el evento del pago que todavía no llega.
- El Excel de importar y exportar todavía no lleva el día de pago ni el de corte.

### 14.3 Deudas

- Están en **Finanzas → Deudas**, con las pestañas **Debo** y **Me deben**.
  - Cada una muestra el total, la deuda al cierre de los últimos 12 meses y cada deuda con su avance, su fecha de pago, sus cuotas y su interés.
  - Las tarjetas de crédito aparecen en "Debo" en solo lectura, con su deuda de cada mes.
- **Abonos:** pueden registrar también el movimiento en una cuenta (una salida si debo, una entrada si me deben).
  - Quitar un abono borra su movimiento, que se puede restaurar en la cuenta.
  - Borrar una deuda deja en sus cuentas los movimientos de los abonos.
- **"Cambiar monto"** aumenta o disminuye lo que se debe. El interés es solo un dato: se suma cada vez con el botón que lo calcula.
- **Quién la ve:** las mismas reglas que las cuentas (todo el grupo, personas elegidas o solo yo).
  - Solo quien la creó cambia sus datos o la borra. Si esa persona sale del grupo, lo hacen los líderes.
  - Abonan los líderes y miembros que la ven.
  - Los líderes ven las privadas de los supervisados en solo lectura.
- **Correos antes de la fecha de pago:** con los recordatorios de cada persona y "Avisos de finanzas". Paran cuando la deuda queda en 0.
- **Resumen:** muestra "Otras deudas hoy: debes X · te deben Y".
- **Necesita conexión**, igual que ahorros. El tutorial de Finanzas no la cubre, y durante la práctica no se piden deudas al servidor.

### 14.4 Idiomas

- El español va en el paquete inicial. El inglés (unos 70 kB) se descarga aparte solo si la persona lo usa, antes de mostrar la primera pantalla, así que no ve la app en español ni por un momento.
- El service worker lo guarda con el resto de la app, así que funciona sin conexión.
- Al agregar textos, ponlos en `es.ts` y `en.ts`: una prueba verifica que los dos tengan las mismas claves.

## 15. Pagos de listas (fase 10)

- **Migración:** `030_pagos_varios` (los artículos de un pago pueden entrar con 0 y el pago guarda sus adicionales en `list_payments.extras`). La aplica el workflow **Migraciones** al llegar a `main`. Sin variables nuevas. Lleva el número 030 porque la 029 es `029_deudas` de la fase 9.
- **Registrar pago:** se marcan los artículos que se pagaron (empiezan sin marcar). Pueden entrar artículos comprados sin precio (con su precio o solo en el total), artículos por comprar (quedan comprados) y artículos de otras listas de compras del grupo. Se agregan adicionales (Impuestos, Bolsas, Propina, Domicilio u otro) y se puede escribir el total del recibo: la diferencia no se reparte entre los artículos, queda como adicional. En finanzas sigue siendo un solo gasto, por ejemplo "Súper + Farmacia · 6 artículos + Impuestos".
- **Compatibilidad:** una versión anterior de la app que todavía no se actualizó envía el pago sin elegir artículos y se registra como antes (todo lo pendiente de la lista).
- **Aviso en la lista de listas:** 🧾 en las listas de compras con algo por registrar (con precio o comprado sin precio), solo para quien puede registrarlo.

## 16. Pulido de finanzas (fase 11)

- **Migración:** `031_moneda_cuentas` (moneda de las cuentas, tasa y equivalente de los movimientos y la tabla `exchange_rates`). La aplica el workflow **Migraciones** al llegar a `main` (o a mano con `npm run migrate`, como en 5.4). No cambia datos existentes: todas las cuentas quedan en la moneda del grupo, como hasta ahora.
- **Variable nueva, opcional:** `RATES_URLS` en `our-house-api` (sección 16.4). Sin ella la app usa un servicio de tasas gratis que no pide clave ni registro, así que normalmente no hay que configurar nada.

### 16.1 Exportar junto a Importar

- Un solo botón **Exportar** en el encabezado de Finanzas, al lado de Importar. Ya no está en la hoja de cada cuenta ni en el Resumen.
- Al abrirlo propone lo que se está viendo: la cuenta de la pestaña abierta o, en el Resumen, lo del resumen (con su hoja de resumen en el Excel). También se pueden elegir todas o algunas cuentas y el período.
- Recuerda en el dispositivo las cuentas elegidas y el período de la última descarga.

### 16.2 Ajustar saldo con descripción

- La ventana **Ajustar saldo** pregunta "¿En qué se fue?" (opcional), con botones rápidos: Gastos varios, Comisiones, Intereses y Redondeo.
- **Categoría (opcional):**
  - Sin categoría, queda como ajuste: en el Resumen va en Ajustes y no cuenta como gasto ni ingreso.
  - Con categoría, la diferencia se registra como un gasto (si falta dinero) o un ingreso (si sobra) de esa categoría: cuenta en el Resumen, en las categorías y en los presupuestos.
- "Ajustar saldo a este total" de **Contar efectivo** abre esta misma ventana con el total escrito.

### 16.3 Resumen por cuenta

- En las vistas "Por cuenta" y "Ambas" del Resumen, la fila **Ver cuentas** elige qué cuentas se muestran una por una (una o varias; por defecto la primera).
- Se recuerda con el resto de la configuración del Resumen, en el servidor, así que vale en todos los dispositivos de la persona.

### 16.4 Moneda por cuenta

- **Moneda de la cuenta:** se elige al crearla (empieza en la del grupo) y se puede cambiar después (sección 16.5).
- **Cada movimiento guarda:**
  - el monto en la moneda de la cuenta;
  - la tasa a la moneda del grupo;
  - el equivalente en la moneda del grupo.
- **La tasa:**
  - Por defecto es la del día del movimiento, y se puede escribir a mano (por ejemplo, la que usó el banco).
  - Si se cambia la fecha, la tasa del día se vuelve a traer.
  - Una tasa escrita a mano no se toca.
  - El cambio de tasa queda en el historial.
- **Servicio de tasas:** currency-api de fawazahmed0, gratis, sin clave y con tasas por fecha. Se usa desde jsDelivr y, si falla, desde su espejo en pages.dev.
  - Las tasas se guardan por día y moneda en `exchange_rates`: una sola consulta al servicio por día y moneda.
  - La app pide las tasas a la API (`GET /api/rates?from=USD&to=COP&date=AAAA-MM-DD`), no al servicio.
  - Para usar otro servicio, define `RATES_URLS`: direcciones separadas por comas, con `{date}` (AAAA-MM-DD o `latest`) y `{base}` (el código en minúsculas). La respuesta debe tener la forma `{ "date": "...", "<base>": { "cop": 4000, ... } }`.
- **Si no hay tasa** (sin conexión o el servicio no responde):
  - El dispositivo usa la última tasa guardada y la marca "⏳ Tasa sin confirmar", con la fecha y hora en que se obtuvo.
  - Si el servidor tampoco la consigue, el movimiento queda pendiente, sin equivalente.
  - El envío de cada hora (sección 7.1) trae la tasa de ese día para lo pendiente: una consulta por moneda y día, hasta 30 días distintos por envío (lo demás queda para el siguiente), y para en cuanto el servicio no responde.
  - Si el workflow **Recordatorios** no está configurado, cada movimiento se confirma la próxima vez que alguien lo edite, o todos los de la cuenta al guardar la cuenta.
- **Dónde se ve:**
  - Las pestañas llevan el código de la moneda.
  - La hoja de la cuenta muestra el saldo en su moneda y "≈ X al cambio de hoy".
  - La tabla de movimientos muestra el equivalente bajo cada monto.
- **Transferir entre monedas distintas:** se escribe lo que sale y lo que llega. Lo que llega se sugiere con la tasa del día, y la tasa queda implícita.
- **Todo lo del grupo va en la moneda del grupo:**
  - Resumen: ingresos y gastos con la tasa de cada movimiento; saldos y deuda con la tasa de hoy.
  - Deudas: una tarjeta en otra moneda se muestra en su moneda y suma convertida con la tasa de hoy.
  - Presupuestos: suman el equivalente de cada gasto.
  - Ahorros: lo apartado en una cuenta en otra moneda queda en su moneda (su disponible lo resta en esa moneda), y el proyecto lo suma con la tasa de hoy. Lo gastado del ahorro suma el equivalente de cada gasto.
  - Abonos de deudas y "Registrar pago" de las listas desde una cuenta en otra moneda: la deuda o la lista reciben el monto en la moneda del grupo, y se escribe lo que salió de la cuenta (se sugiere con la tasa del día). El movimiento guarda la tasa que deja su equivalente igual al abono o al pago. Al desmarcar un artículo pagado, se descuenta del movimiento en la moneda de la cuenta.
- **Correos y avisos** de una cuenta en otra moneda (pago de la tarjeta, disponible bajo, programados): van en la moneda de la cuenta.
- **Cambiar la moneda del grupo:** la página del grupo avisa antes de guardar. Al guardar:
  - las cuentas sin moneda propia pasan a la nueva moneda (no se convierten sus montos, como antes);
  - las cuentas que ya estaban en la nueva moneda dejan de convertirse;
  - las demás cuentas en otra moneda recalculan sus equivalentes con la tasa de hoy.
- **Importar y exportar:**
  - Columnas nuevas: Moneda, Tasa y Monto en moneda del grupo en Movimientos, y Moneda en Cuentas.
  - Al importar, la Tasa se guarda como escrita a mano (vacía: la del día) y la Moneda de una cuenta nueva la crea en esa moneda.
  - Las demás columnas nuevas son informativas.
  - Una transferencia entre monedas distintas no se importa (lleva dos montos): se registra en la app.
  - Los archivos de antes se siguen importando igual.
- **Tutorial de Finanzas:** las cuentas de práctica van en la moneda del grupo.

### 16.5 Cambiar la moneda de una cuenta

- **Sin movimientos** (aparte del saldo inicial): se cambia al guardar la cuenta, y las tasas se vuelven a traer.
- **Con movimientos:** al guardar se abre una ventana con el antes y el después, y se elige una de dos opciones:
  - **Convertir los montos con la tasa de hoy.** Se convierten todos los movimientos (también los borrados, por si se restauran), el saldo inicial, lo apartado para ahorros, los programados de la cuenta, el cupo y el aviso de disponible bajo. Cada movimiento conserva su equivalente en la moneda del grupo, así que el Resumen de meses pasados no cambia. Si la moneda nueva es la del grupo, los movimientos quedan con el monto convertido y dejan de llevar tasa. Un monto que se haría 0 queda en 0,01.
  - **Solo cambiar la moneda**, para cuando la cuenta se creó en la moneda equivocada y los montos ya estaban en la nueva. Los montos quedan iguales. Cada movimiento queda con la tasa de hoy marcada pendiente, y la de su día llega con el envío de cada hora (sección 7.1).
- Hace falta conexión: la ventana pide la tasa de hoy (`GET /api/accounts/:id/currency-change?to=USD`). Sin tasa solo se puede elegir "Solo cambiar la moneda".
- La API exige elegir: `PUT /api/accounts/:id` con otra moneda en una cuenta con movimientos y sin `currencyMode` (`convert` o `relabel`) responde 409 `ACCOUNT_CURRENCY_MODE_REQUIRED`.
- Los movimientos no registran el cambio en su historial, uno por uno.
- **Pruebas:** las del backend simulan el servicio de tasas (`backend/tests/currency.test.ts`), así que no necesitan internet. En desarrollo local se puede apuntar `RATES_URLS` a un servicio falso.

## Desarrollo local

```bash
# PostgreSQL local para desarrollo y pruebas (o usa una rama de Neon)
# API: completa backend/.env (DATABASE_URL, APP_URL=http://localhost:4200) y aplica las migraciones
cd backend && cp .env.example .env && npm install && npm run migrate && npm run dev
# Sin SMTP_USER/SMTP_PASS los correos se muestran en la consola de la API (ahí están los enlaces)
# Tasas de cambio (moneda por cuenta): sin RATES_URLS usa el servicio público; necesita internet
# Pruebas: necesitan un PostgreSQL local; crean y borran la base ourhouse_test
TEST_DATABASE_URL=postgresql://postgres@localhost:5432/ourhouse_test npm test
# PWA (reenvía /api al puerto 3000)
cd frontend && npm install && npm start
```

Sin `DATABASE_URL` la API arranca igual, y `/api/health` responde 503 con `"db":"down"`.
