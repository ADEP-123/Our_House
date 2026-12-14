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
4. En Actions > **Recordatorios** > **Run workflow** pruébalo a mano: debe terminar en verde y mostrar algo como `{"sent":0,"scheduled":0,"cardReminders":0,"debtReminders":0,"wellnessPush":0,"challengeNotices":0,"pushQueued":0}`. Cada número cuenta:
   - `sent`: correos de recordatorio de tareas enviados;
   - `scheduled`: movimientos programados registrados;
   - `cardReminders` y `debtReminders`: avisos de tarjetas y de deudas (fase 9);
   - `wellnessPush`: avisos de Bienestar enviados al celular (entrenamiento, pesaje, agua, comidas, proteína y resumen; sección 17.8);
   - `challengeNotices`: avisos de retos del grupo al 50 % y al 100 % (sección 17.9);
   - `pushQueued`: avisos que esperaban por las horas de silencio o por "Recordarme en 1 hora" y salieron ahora.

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

## 17. Bienestar (fase 12)

Módulo nuevo **Bienestar** (`/bienestar`, ícono de corazón con pulso) con cinco pestañas: Mi perfil, Progreso, Ejercicios, Entrenamiento y Nutrición. Nutrición tiene a su vez Hoy, Menú, Alimentos y Recetas. En el celular va en la barra inferior; Familias, Apariencia y Perfil pasan a la hoja **Más**.

### 17.1 Qué hay que hacer al desplegar

1. **Migraciones:** de `032_perfil_fisico` a `045_logros_retos`. Las aplica el workflow **Migraciones** al llegar a `main` (o a mano con `npm run migrate`, como en 5.4). Solo crean tablas y columnas nuevas, con valores por defecto: no cambian datos existentes.

   | Migración | Qué crea |
   |---|---|
   | `032_perfil_fisico` | Perfil físico (`fitness_profiles`), con quién se comparte (`fitness_viewers`) y medidas (`body_measurements`) |
   | `033_ejercicios_propios` | Ejercicios propios (`custom_exercises`) |
   | `034_planes_entrenamiento` | Planes, rutinas, ejercicios de cada rutina, días y mínimos por músculo |
   | `035_programas_entrenamiento` | Programas para empezar, planes compartidos y recordatorios de entrenamiento en Google Calendar |
   | `036_sesiones_entrenamiento` | Sesiones, ejercicios y series registrados, y notas por ejercicio |
   | `037_progreso_entrenamiento` | Calorías de cada sesión y la opción de sumarlas a la meta del día |
   | `038_alimentos` | Alimentos propios (`foods`) y favoritos |
   | `039_recetas` | Recetas y alimentos usados hace poco |
   | `040_registro_nutricional` | Ajustes de nutrición, lo anotado (`food_log`), agua y día cerrado, y comidas guardadas |
   | `041_menu_familiar` | Menú semanal del grupo, quién no come cada plato y comida familiar |
   | `042_notificaciones_push` | Dispositivos con push, preferencias por aviso, horas de silencio, cola y botones de las notificaciones |
   | `043_avisos_bienestar` | Preferencias de los avisos de Bienestar y el registro de avisos enviados |
   | `044_progreso` | Modo sin números (`users.hide_numbers`) |
   | `045_logros_retos` | Logros, retos del grupo y quién se salió de cada reto |

2. **Variables nuevas en `our-house-api`, las dos opcionales:**
   - `FDC_API_KEY`: búsqueda de alimentos en USDA (sección 17.2). Sin ella, esa opción no aparece y lo demás funciona.
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT`: avisos al celular (sección 17.3). Sin ellas no hay push: los avisos siguen solo por correo y los de Bienestar, que son solo push, no se envían.

   Después de agregarlas, haz **Redeploy** de `our-house-api`.
3. **Reloj de cada hora:** el mismo workflow **Recordatorios** (sección 7.1) envía ahora también los avisos de Bienestar y los de los retos. No hay que cambiar nada.
4. **Google Calendar:** los recordatorios de entrenamiento usan la misma conexión de la sección 8, sin pasos nuevos.
5. **Dependencias nuevas** (las instala `npm install` en cada carpeta):
   - API: `web-push` (envía los avisos al celular).
   - PWA: `@zxing/browser` y `@zxing/library` (escáner de códigos de barras), `write-excel-file` y `fflate` (exportar Progreso a Excel y a CSV en un .zip).

### 17.2 Llave de USDA (`FDC_API_KEY`)

Sirve para buscar alimentos genéricos que no están en la lista de unos 300 que trae la app. Es gratis y tarda dos minutos.

1. Entra a https://fdc.nal.usda.gov/api-key-signup y llena nombre y correo.
2. La llave llega al correo (también sirve para otras APIs de api.data.gov).
3. En Vercel, proyecto `our-house-api` > Settings > Environment Variables: agrega `FDC_API_KEY` con esa llave, para *Production* y *Preview*.
4. Haz **Redeploy**.
5. En la app, Bienestar > Nutrición > Alimentos: abajo de la lista, en "¿No lo encuentras?", debe aparecer **Buscar en USDA**.

Notas:
- La llave vive solo en el servidor; el navegador nunca la ve. No la subas al repo: USDA desactiva las llaves que encuentra publicadas.
- El límite es de 1.000 búsquedas por hora, de sobra para una familia. Si se pasa, USDA bloquea la llave una hora y la app muestra que la búsqueda no está disponible.
- Open Food Facts (por nombre y con el escáner) no pide llave: el navegador lo consulta directamente.

### 17.3 Avisos al celular (llaves VAPID)

1. En tu equipo, desde cualquier carpeta:

   ```bash
   npx web-push generate-vapid-keys
   ```

   Muestra una **Public Key** y una **Private Key**.
2. En Vercel, proyecto `our-house-api` > Settings > Environment Variables, para *Production* y *Preview*:
   - `VAPID_PUBLIC_KEY`: la Public Key;
   - `VAPID_PRIVATE_KEY`: la Private Key;
   - `VAPID_SUBJECT`: un contacto, por ejemplo `mailto:tu-correo@gmail.com`.
3. Haz **Redeploy**. La PWA no necesita variables: pide la llave pública a la API.
4. En la app, Perfil > Notificaciones: aparecen el botón para activar el push en ese dispositivo, la columna **Push** en la tabla de avisos y **Enviar una de prueba**.

Notas:
- **No cambies las llaves después.** Si las cambias, todos los dispositivos dejan de recibir avisos y cada persona tiene que volver a activarlos en Perfil > Notificaciones.
- **iPhone y iPad:** el push solo funciona con la app instalada (Compartir > **Agregar a pantalla de inicio**) y con iOS 16.4 o más nuevo. La app muestra esa guía cuando hace falta.
- Las horas de silencio son de 22:00 a 7:00 por defecto y cada persona las cambia. Lo que llega en silencio se guarda y sale al terminar; los avisos de agua, cena y proteína se descartan.
- Cada aviso se elige por correo, por push o por los dos en Perfil > Notificaciones. Los de Bienestar son solo por push.

### 17.4 Mi perfil

- **Perfil físico:** sexo, fecha de nacimiento, estatura, actividad, objetivo (bajar, mantener, subir o recomposición), peso meta y fecha opcional, y unidades (kg/cm o lb/in; por defecto lb/in en inglés y kg/cm en español). Todo se guarda en kg y cm.
- **Calorías y macros:** el metabolismo basal se calcula con Mifflin-St Jeor, o con Katch-McArdle si hay % de grasa. Se multiplica por la actividad y se ajusta según el objetivo: −20 % para bajar, +10 % para subir y −10 % en recomposición. Hay un piso de 1.500 kcal (hombres) o 1.200 (mujeres), y un aviso si el ritmo pasa del 1 % del peso por semana.
- **Peso de hoy:** es una tendencia suavizada de los pesajes, así que no salta con cada báscula.
- **Medidas:** peso, % de grasa (o estimado con cintura, cuello y cadera) y cinta métrica, con silueta y gráfica.
- **Recordatorio de pesaje:** cada semana por defecto, o cada N días, a la hora elegida.
- **Modo hábitos:** para supervisados y menores de 18. Solo objetivo mantener, sin metas de calorías ni avisos de "te pasaste".
- **Modo sin números:** interruptor en Mi perfil y en Progreso. Oculta peso y calorías en todo Bienestar y en los avisos, y deja tendencias y hábitos.
- Aviso de "esto no es consejo médico" en el perfil y en los objetivos.

### 17.5 Ejercicios

- **65 ejercicios dibujados** (peso corporal, mancuernas, barra, poleas, máquinas y bandas), animados, con pasos, consejo y mapa muscular de frente y de espalda. Con "reducir movimiento" se muestran paso a paso.
- **Ejercicios propios:** nombre, músculos, equipo, instrucciones y un dibujo parecido opcional. Privados, o compartidos con los grupos.
- **Biblioteca:** 876 ejercicios de Free Exercise DB (dominio público), con nombres en español e instrucciones en español de los 200 más usados; el resto va en inglés con aviso. Las fotos se cargan desde GitHub y el celular guarda las que ya se vieron (hasta 500, un año).
- Para regenerar datos después de editarlos, ver **Desarrollo local**.

### 17.6 Entrenamiento

- **Planes:** rutinas con nombre asignadas a los días; el día sin rutina es descanso. Cada ejercicio lleva series, repeticiones (fijas o en rango), peso y descanso; el cardio, minutos y distancia. Hay hasta 10 planes por persona y uno activo, con 7 rutinas y 20 ejercicios por rutina.
- **Series por músculo:** el panel compara las series de cada grupo muscular a la semana con un mínimo editable (gris si falta, verde si está bien, rojo si se pasa). Muestra lo planeado o lo hecho esta semana.
- **Programas para empezar:** Primera vez, Recuperación (volumen reducido las primeras semanas), Torso y pierna, y Empuje, tirón, pierna (3 o 6 días), en casa o en gimnasio. El objetivo elegido ajusta también las calorías del perfil.
- **Más:** semana de descarga (la mitad de las series), cambiar un ejercicio por un equivalente, calentamiento sugerido, duración estimada, y compartir y copiar planes del grupo.
- **Sesión en vivo:**
  - un ejercicio a la vez, con el peso y las repeticiones de la vez pasada;
  - descanso automático con vibración y pitido opcional;
  - récords al momento (peso máximo, 1RM estimado y repeticiones);
  - pantalla encendida mientras dura.

  Funciona sin conexión y se envía al volver. Una sesión olvidada se cierra sola como incompleta a las 6 horas.
- **Después:**
  - historial por mes y "Registrar un entrenamiento pasado";
  - sugerencia de subir peso al llegar al tope del rango dos sesiones seguidas;
  - calorías estimadas;
  - en Google Calendar, el día queda "✓ Rutina".
- **Google Calendar:** un evento de todo el día por cada día de entrenamiento del plan activo. El aviso llega la víspera a la hora elegida (Google no permite avisos después de que empieza un evento de todo el día); el del mismo día llega por push.

### 17.7 Nutrición

- **Alimentos:** unos 300 genéricos de USDA traducidos, alimentos propios, búsqueda en USDA (17.2) y en Open Food Facts, y escáner de códigos de barras con la cámara. Lo que se elige de afuera queda como alimento propio editable. Hay favoritos, recientes y avisos de datos dudosos.
- **Recetas:** con los totales de la etiqueta o sumando ingredientes. Se anotan por porciones o por gramos, y se comparten con el grupo.
- **Hoy (registro diario):**
  - las calorías del día contra la meta y los macros, con aviso al 80 % y al 100 %;
  - fibra y sodio, solo como referencia;
  - agua con "+ Vaso" y "+ Botella" (meta sugerida de 35 ml por kg);
  - comidas renombrables (de 3 a 6);
  - "Terminé por hoy" y el promedio de la semana o del mes.

  Se anota por alimento, receta, solo calorías, comida guardada o repitiendo otro día. Lo anotado y el agua funcionan sin conexión.
- **Menú del grupo:**
  - los platos de la semana; cada quien marca Como o No como;
  - "Copiar a mi registro" anota los platos del día;
  - la lista de compras suma los ingredientes en una lista de Compras del grupo, y de ahí sigue al pago en Finanzas.
- **Comida familiar:** quien cocina anota la receta y con quién comió; a cada uno le llega "¿Cuánto comiste?".

### 17.8 Avisos de Bienestar

Solo por push (17.3). Cada uno se apaga en Perfil > Notificaciones, en la tabla "Bienestar".

| Aviso | Cuándo |
|---|---|
| Entrenamiento del día ("Hoy toca: …") | A las 7:00 (la hora se cambia), si hay rutina y no ha entrenado. Botón **Empezar rutina** |
| Pesaje | El día y la hora del recordatorio del perfil |
| Agua | A las 11, 13, 15, 17 y 19 h, solo si va atrasado contra la meta. Botón **+ Vaso** |
| Comidas | A las 21 h, si no cerró el día ni anotó la cena |
| Proteína | A las 17 h, si lleva menos de la mitad de la meta (no para supervisados) |
| Comida familiar | Al momento, con botón para anotar la porción |
| Resumen de la semana | Domingo a las 18 h |
| Celebraciones | Récords, rachas de 4, 8 y 12 semanas, meta alcanzada, 30 días anotando y retos |

Se calculan en la zona horaria de cada persona y cada uno sale una sola vez. Los de entrenamiento, pesaje y comidas traen además "Recordarme en 1 hora".

### 17.9 Progreso, logros y retos

- **Progreso:** período (4 semanas, 3 meses, 6 meses, 1 año o todo) comparado con el anterior. Incluye:
  - "Esta semana";
  - peso y medidas;
  - entrenamiento: cumplimiento del plan, racha de semanas, volumen, récords y la curva de cada ejercicio;
  - mapa muscular;
  - nutrición: promedio contra la meta, racha de días anotando y agua;
  - el calendario del año.

  Las «ⓘ» explican cómo se cuenta cada cifra. Sin conexión se ve la última vista de cada período.
- **Logros:** primer entrenamiento, récords, rachas, meta alcanzada, 30 días anotando y reto cumplido. Se ganan desde esta versión, sin calcular el historial. Hay una tarjeta en Progreso y una página Logros.
- **Tu grupo y retos:** la tabla muestra racha y cumplimiento de quien comparte su progreso. Los retos son de entrenamientos, minutos de cardio, días anotando, días con el agua en la meta o series de fuerza:
  - solo los líderes los crean;
  - hasta 3 sin terminar y de hasta 92 días;
  - avisan al grupo al 50 % y al 100 %.
- **Exportar:** el período a Excel (con hoja Resumen) o a CSV en un .zip.

### 17.10 Tutoriales

- **Vuelta rápida:** la primera vez en Bienestar, 30 segundos por las pestañas.
- **Tres tutoriales sobre las pantallas reales:** Mi perfil, Entrenamiento (con una sesión en vivo de práctica y descanso de 10 s) y Nutrición. Usan una persona de ejemplo en memoria, como el de Finanzas (sección 13): nada se guarda en el servidor ni en el dispositivo, y al salir vuelven los datos reales. Una sesión real a medias queda aparte y vuelve.
- Cada pestaña lo ofrece la primera vez, y el botón «?» lo repite.
- El de Entrenamiento ofrece al final activar el aviso del día.
- Los textos cambian para supervisados y con el modo sin números.
- **Primeros pasos en Inicio** suma tres pendientes: crear el perfil físico, armar un plan y anotar la primera comida.

### 17.11 Privacidad en el grupo

- **Todo es privado por defecto:** perfil, medidas, planes, sesiones, comidas, alimentos, recetas y ejercicios propios son de la persona, no del grupo. Alguien en varios grupos ve lo mismo en todos.
- **Compartir el progreso** (Mi perfil > Privacidad): con todos los de mis grupos o con personas elegidas. Hay dos niveles:
  - **progreso:** objetivo, % de avance, dirección del peso y último pesaje;
  - **cifras:** además medidas, tendencia y % de grasa.

  Nunca se comparten calorías ni edad.
- **Líderes y supervisados:** los líderes ven lo básico de los supervisados de su grupo (avance, cumplimiento y hábitos) aunque no compartan. No reciben avisos sobre ellos.
- **Tu grupo y logros:** solo aparece quien comparte su progreso, y sin cifras si no las comparte. Los avisos de celebración al grupo siguen la misma regla; el primer entrenamiento solo se avisa a la persona.
- **Retos:** participa todo el grupo, también los supervisados. El grupo ve lo que aporta cada uno al reto, y cada quien puede salirse.
- **Menú y comida familiar:** el menú es del grupo; todos ven los platos y quién come. Una comida familiar solo avisa a las personas elegidas.
- **Planes, recetas, alimentos y ejercicios propios:** privados hasta marcar "Compartir con mis grupos". Los demás pueden verlos y copiarlos, no editarlos.

### 17.12 Espacio en Neon

El plan gratis de Neon da 1 GB por proyecto. Pasado ese límite, la base no acepta datos nuevos, pero lo guardado sigue ahí.

Con Bienestar, cada persona que entrena 3 veces por semana y anota 4 o 5 cosas al día usa unos 3 MB al año, contando índices y calculado por lo alto. La mayor parte son las comidas anotadas y las series. Una familia de 5 suma unos 15 MB al año, así que hay espacio para décadas, junto con listas y finanzas.

Para revisarlo, la página del proyecto `our-house` en el panel de Neon muestra el espacio usado. Conviene mirarlo una vez al año.

### 17.13 Lista para probar después de desplegar

1. `https://our-house-api.vercel.app/api/health` responde `"db":"up"`, y en Actions el workflow **Migraciones** terminó en verde.
2. **Bienestar > Mi perfil:** crea el perfil y guarda un pesaje. Deben aparecer la tarjeta de avance y la energía del día.
3. **Ejercicios:** abre un dibujado (se anima) y uno de la Biblioteca (cargan las fotos).
4. **Entrenamiento > Programas para empezar:** crea "Primera vez". Empieza la rutina del día, marca una serie, deja correr el descanso y termina. Debe quedar en el historial.
5. **Nutrición > Hoy:** anota un alimento y un vaso de agua, y toca "Terminé por hoy". En Alimentos, escanea un código de barras de algo de la cocina (Open Food Facts). Si pusiste `FDC_API_KEY`, prueba **Buscar en USDA**.
6. **Menú:** agrega un plato a hoy y toca "Copiar a mi registro".
7. **Perfil > Notificaciones:** activa el push en el celular (en iPhone, con la app instalada) y toca **Enviar una de prueba**.
8. En Actions corre **Recordatorios** a mano: debe terminar en verde (sección 7.1).
9. **Progreso:** se ven el entrenamiento y la comida de hoy, y la tarjeta del logro "Primer entrenamiento". Prueba **Exportar** a Excel.
10. Si alguien es supervisado, entra con su cuenta y revisa que vea "Tus hábitos de hoy" sin calorías.

## 18. Pulido de Bienestar (fase 13)

- **Migración:** `046_ejercicios_por_tiempo`. Agrega los segundos por serie al plan (`training_routine_items.seconds`), a lo planeado de cada sesión (`training_session_exercises.target_seconds`) y a cada serie (`training_sets.seconds`), y cambia la regla de campos del plan: un ejercicio de fuerza lleva repeticiones o segundos, nunca los dos. La aplica el workflow **Migraciones** al llegar a `main` (o a mano con `npm run migrate`, como en 5.4). No cambia datos existentes: todo sigue por repeticiones.
- **Sin variables nuevas.**

### 18.1 Novedades

- **Perfil compartido:** quien ve tus cifras reales ve también tu estatura, en sus unidades.
- **Repeticiones:** una sola casilla (10 por defecto) y "+ Rango" para el "hasta".
- **Ejercicios en movimiento:** las miniaturas del editor del plan, del buscador y del día de Entrenamiento se animan (dibujo, las dos fotos de la Biblioteca o el mapa muscular). Al tocarlas se abre una vista previa con los pasos y los músculos, sin salir del plan. Con "reducir movimiento" quedan quietas.
- **Crear desde el buscador:** "+ Crear ejercicio" (o "Crear «lo buscado»" si no hay resultados) abre el formulario en una ventana; al guardar queda en la rutina. Necesita conexión.
- **Ejercicios por tiempo:** "Repeticiones | Tiempo" en cada ejercicio de fuerza (30 s por defecto).
  - En vivo: "Empezar serie", cuenta 3-2-1 y cuenta regresiva; al llegar a cero suena, vibra (no en iPhone) y arranca el descanso. "Parar" anota lo aguantado.
  - Récord "Más tiempo aguantado"; al completar todas las series con lo planeado, sugerencia de 5 s más.
  - Cuentan como series en el volumen y en Progreso (curva en segundos). El Excel y el CSV traen la columna **Segundos**.

### 18.2 Para probar después de desplegar

1. En Actions, el workflow **Migraciones** terminó en verde con `046_ejercicios_por_tiempo`.
2. **Entrenamiento:** en un plan, cambia un ejercicio a **Tiempo**, guarda y empieza la rutina. Haz una serie con la cuenta regresiva: debe sonar al final y quedar hecha.
3. Toca una miniatura del plan: se abre la vista previa con el ejercicio en movimiento.
4. En el buscador de la rutina, busca algo que no exista y toca **Crear «…»**: al guardar debe quedar agregado.
5. **Progreso > Exportar** a Excel: la hoja Series trae la columna Segundos.

## Desarrollo local

```bash
# PostgreSQL local para desarrollo y pruebas (o usa una rama de Neon)
# API: completa backend/.env (DATABASE_URL, APP_URL=http://localhost:4200) y aplica las migraciones
cd backend && cp .env.example .env && npm install && npm run migrate && npm run dev
# Sin SMTP_USER/SMTP_PASS los correos se muestran en la consola de la API (ahí están los enlaces)
# Tasas de cambio (moneda por cuenta): sin RATES_URLS usa el servicio público; necesita internet
# Bienestar: sin FDC_API_KEY no aparece la búsqueda en USDA; con FDC_API_KEY=fake aparece (las pruebas la simulan)
# Push: genera llaves con `npx web-push generate-vapid-keys` y ponlas en backend/.env (VAPID_*)
# Datos de Bienestar generados (después de editar sus fuentes, y haz commit de lo generado):
npm run gen:exercises   # dibujados: lee exercise-catalog.ts del frontend → src/lib/drawn-exercises.ts
npm run gen:library     # biblioteca: data/library/*.json → frontend/public/data/exercise-library*.json y src/lib/library-exercises.ts
npm run gen:foods       # genéricos: data/foods/generic-foods.json → frontend/public/data/generic-foods.json y src/lib/generic-foods.ts
# Pruebas: necesitan un PostgreSQL local; crean y borran la base ourhouse_test
TEST_DATABASE_URL=postgresql://postgres@localhost:5432/ourhouse_test npm test
# PWA (reenvía /api al puerto 3000)
cd frontend && npm install && npm start
```

Sin `DATABASE_URL` la API arranca igual, y `/api/health` responde 503 con `"db":"down"`.

El push no se puede probar con `npm start`: `ng serve` no tiene service worker. Para probarlo, compila la PWA (`npm run build`) y sírvela con cualquier servidor estático que reenvíe `/api` al puerto 3000, en `localhost` (el navegador solo permite push en HTTPS o en `localhost`). Las pruebas del backend simulan `web-push`, así que no necesitan llaves.
