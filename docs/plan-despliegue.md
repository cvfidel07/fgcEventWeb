# Web evento 2XKO — Plan de despliegue

28 oct 2026 · @cvfidel07 · Estado: decisiones tomadas, listo para implementar

## Requisitos de despliegue

La web se despliega gratis en Cloudflare Pages: coste 0 USD/mes. Con unas 200 visitas al día de pico, el evento usa menos del 1 % del límite gratuito. La lectura de X por API, lo único con coste, queda como funcionalidad futura.

Datos del evento: dura 2 semanas, tiene unos 35 participantes y se esperan unas 200 visitas al día de pico. Es de uso propio de la comunidad, sin patrocinadores.

Lo que hay que alojar:

- **Archivos estáticos**: HTML, JS, CSS e imágenes generados por el build de Astro (unos pocos MB).
- **Una función `/api/live`** que guarda el Client Secret de Twitch y devuelve quién está en directo, con caché de 60 s.
- **Build automático** al hacer push al repo (cambios en `event.config.json`).
- **Dominio**: el subdominio gratuito del hosting, o uno propio.

El dato que decide el plan es el número de peticiones a la función. Como el stream se ve en Twitch y no en la web, las visitas son cortas: el visitante mira quién emite y salta al canal. Cada visita hace 1 petición al cargar y 1 más por minuto mientras la pestaña esté visible.

| Escenario | Visitas al día | Peticiones por visita (≈ 3 min) | Peticiones/día a `/api/live` |
| --- | --- | --- | --- |
| **Evento previsto** | **200** | **4** | **800 (0,8 % del límite)** |
| Pequeño | 500 | 4 | 2.000 |
| Medio | 5.000 | 4 | 20.000 |
| Grande | 20.000 | 4 | 80.000 |

Cálculo: visitas × (1 + minutos de visita). La duración de 3 min es un supuesto. En las 2 semanas del evento salen unas 11.200 peticiones en total; el límite gratuito de 100.000/día da para unas 25.000 visitas diarias.

Por el lado de Twitch, los 35 participantes caben en una sola llamada a `Get Streams` (máximo 100 por llamada).

El límite que puede notarse antes es el de 1.000 peticiones por minuto, en un pico concreto (p. ej. al anunciar el Top 8 en X). Si se supera, esos visitantes ven el último estado conocido en lugar de un error.

## Opciones de hosting

Cloudflare Pages es la mejor opción gratuita: ancho de banda sin límite publicado, 500 builds/mes y 100.000 peticiones/día a funciones.

| Plataforma | Plan gratuito | Límite que nos afecta | Si se supera | Plan de pago |
| --- | --- | --- | --- | --- |
| [Cloudflare Pages + Workers](https://developers.cloudflare.com/workers/platform/limits/) | 500 builds/mes, 100 dominios, funciones incluidas | 100.000 peticiones/día y 1.000/min a funciones (reinicio 00:00 UTC) | La función devuelve error hasta el reinicio; la web estática sigue | Workers Paid: 5 USD/mes, 10 M peticiones incluidas |
| [Netlify](https://netli.fyi/blog/netlify-free-plan-limits-2026) | 300 créditos/mes | Cada deploy de producción cuesta 15 créditos; ancho de banda 20 créditos/GB (cifras de terceros) | Fuentes indican que se pausan los sitios o los builds hasta el siguiente ciclo | Personal: 9 USD/mes |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby-plan) | Funciones incluidas | Solo uso personal y no comercial; invocaciones 100.000 o 1 M/mes según fuente | Función bloqueada hasta 30 días | Pro: de pago por miembro |
| GitHub Pages | Estático gratis | Sin funciones: el estado de Twitch tendría que generarlo un cron de GitHub Actions (mínimo cada 5 min, a menudo con retraso) | — | — |

Las cifras de Cloudflare vienen de su documentación; las de Netlify y Vercel no las he podido confirmar en sus páginas oficiales. Como el uso no es comercial, Vercel Hobby también sería válido, pero Cloudflare sigue siendo la opción con más margen.

## Costes de las APIs

Twitch es gratis. X cobra por cada post leído; por eso la lectura automática de X (opción B) queda como funcionalidad futura y la v1 no la usa.

| API | Modelo | Precio | Notas |
| --- | --- | --- | --- |
| [Twitch Helix](https://dev.twitch.tv/docs/api/reference/#get-streams) | Gratis con app registrada | 0 USD | Basta con Client ID + Secret; con la caché de 60 s hacemos ~1.440 llamadas/día |
| [X API](https://docs.x.com/x-api/getting-started/pricing) | Pago por uso con créditos prepagados | 0,005 USD por post leído; 0,010 USD por lookup de usuario | Un post ya cobrado no se vuelve a cobrar dentro del mismo día UTC; límite de 3 M posts/mes; X regala 20 USD de crédito tras la primera compra |
| Embeds de posts de X (opción A) | Widget oficial | 0 USD | Sin credenciales; solo los posts que pongamos en la config |

Estimación de la opción B, como referencia para cuando se plantee la funcionalidad futura (solo posts nuevos de cada participante):

> coste/día ≈ participantes × posts nuevos/día × 0,005 USD

Con 35 participantes y 10 posts al día cada uno salen 350 posts, 1,75 USD/día: unos 25 USD para las 2 semanas del evento. Los 10 posts/día son un supuesto.

## Recomendación y coste total

Decidido: Cloudflare Pages en plan gratuito, con el subdominio `*.pages.dev` mientras se prueba la web. Coste 0 USD/mes; el plan gratuito aguanta hasta unas 25.000 visitas al día y el evento prevé 200.

Medidas para quedar holgadamente dentro del límite:

- El navegador solo consulta `/api/live` con la pestaña visible; al saltar a Twitch deja de consultar.
- El intervalo de refresco se lee de la config (60 s por defecto).
- Si la función falla por límite, la web sigue cargando y muestra el último estado conocido.
- Workers Paid (5 USD) solo haría falta si se esperan más de ~25.000 visitas en un día.

| Configuración | Coste |
| --- | --- |
| **v1: Cloudflare Pages gratis + subdominio `*.pages.dev` + enlaces a X** | **0 USD** |
| Opcional, tras las pruebas: dominio propio (p. ej. `.com`) | unos 10–15 USD/año (precio aproximado, depende del registrador) |
| No necesario con 200 visitas/día: Workers Paid | 5 USD/mes |
| Funcionalidad futura: X opción B (35 participantes, 2 semanas) | unos 25 USD por evento |

## Cuentas y credenciales

Las dos cuentas las gestiona @cvfidel07. Solo hay que crear un par de credenciales de Twitch; el token de acceso lo genera la propia función.

| Cuenta | Qué se crea | Dónde se guarda | ¿Caduca? |
| --- | --- | --- | --- |
| Twitch (dev.twitch.tv) | Una aplicación, que da un **Client ID** y un **Client Secret** | Como secretos cifrados del proyecto en Cloudflare Pages | El Secret no, salvo que se regenere |
| Twitch (automático) | Token de aplicación (*app access token*) que la función pide con el Client ID y el Secret | En memoria o caché de la función; nunca en el repo ni en el navegador | Sí; la función lo renueva sola al caducar |
| Cloudflare | Conexión del proyecto Pages con el repo de GitHub (autorización OAuth desde el panel) | Lo gestiona Cloudflare | No |
| GitHub | Nada nuevo | — | — |

No hace falta un token de API de Cloudflare: solo se necesitaría para desplegar desde la terminal o desde GitHub Actions, y aquí despliega Cloudflare directamente al hacer push.

## Pasos de despliegue

Todo el flujo cabe en un push: Cloudflare construye y publica cada commit a `main`, y cada rama tiene su URL de preview.

1. Registrar una app en [dev.twitch.tv/console](https://dev.twitch.tv/console) y obtener Client ID y Client Secret.
2. Subir el repo a GitHub (privado o público; la config no contiene secretos).
3. Crear el proyecto en Cloudflare Pages conectado al repo: build `npm run build`, salida `dist/`.
4. Añadir los secretos `TWITCH_CLIENT_ID` y `TWITCH_CLIENT_SECRET` como variables cifradas del proyecto, nunca en el repo.
5. Opcional: conectar el dominio propio en Pages; Cloudflare emite el certificado HTTPS.
6. Durante el evento, revisar el panel de métricas de Workers para ver si se acerca al límite diario.

CI: el build valida `event.config.json` contra su esquema; si falla, Cloudflare no publica y la versión anterior sigue en línea.

## Decisiones

Respondidas por @cvfidel07 el 28 oct 2026.

| Pregunta | Respuesta |
| --- | --- |
| Visitas al día en el pico | Unas 200; basta el plan gratuito |
| Participantes y duración | Unos 35 participantes; el evento dura 2 semanas |
| Dominio | Sin decidir; se usa `*.pages.dev` mientras se prueba la web |
| X | La lectura con coste queda como funcionalidad futura (ver D1 de la [especificación](especificacion.md)) |
| Patrocinadores | No; uso propio de la comunidad, objetivo coste 0 |
| Gestión de cuentas | @cvfidel07 gestiona Cloudflare y la app de Twitch |
