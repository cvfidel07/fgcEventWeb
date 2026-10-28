# Web evento 2XKO — Plan de despliegue

28 oct 2026 · @cvfidel07 · Estado: en discusión

## Requisitos de despliegue

La web se puede desplegar gratis: hosting estático + una función pequeña, y la API de Twitch no cuesta nada. El único coste real posible es leer posts de X por API, que la v1 evita.

Lo que hay que alojar:

- **Archivos estáticos**: HTML, JS, CSS e imágenes generados por el build de Astro (unos pocos MB).
- **Una función `/api/live`** que guarda el Client Secret de Twitch y devuelve quién está en directo, con caché de 60 s.
- **Build automático** al hacer push al repo (cambios en `event.config.json`).
- **Dominio**: el subdominio gratuito del hosting, o uno propio.

El dato que decide el plan es el número de peticiones a la función: cada visitante con la web abierta hace 1 petición por minuto.

| Escenario | Visitantes simultáneos | Horas de emisión al día | Peticiones/día a `/api/live` |
| --- | --- | --- | --- |
| Pequeño | 50 | 8 | 24.000 |
| Medio | 200 | 8 | 96.000 |
| Grande | 500 | 10 | 300.000 |

Cálculo: visitantes × 60 peticiones/hora × horas. Son estimaciones; la cifra real de visitantes es una pregunta abierta.

## Opciones de hosting

Cloudflare Pages es la mejor opción gratuita: ancho de banda sin límite publicado, 500 builds/mes y 100.000 peticiones/día a funciones.

| Plataforma | Plan gratuito | Límite que nos afecta | Si se supera | Plan de pago |
| --- | --- | --- | --- | --- |
| [Cloudflare Pages + Workers](https://developers.cloudflare.com/workers/platform/limits/) | 500 builds/mes, 100 dominios, funciones incluidas | 100.000 peticiones/día y 1.000/min a funciones (reinicio 00:00 UTC) | La función devuelve error hasta el reinicio; la web estática sigue | Workers Paid: 5 USD/mes, 10 M peticiones incluidas |
| [Netlify](https://netli.fyi/blog/netlify-free-plan-limits-2026) | 300 créditos/mes | Cada deploy de producción cuesta 15 créditos; ancho de banda 20 créditos/GB (cifras de terceros) | Fuentes indican que se pausan los sitios o los builds hasta el siguiente ciclo | Personal: 9 USD/mes |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby-plan) | Funciones incluidas | Solo uso personal y no comercial; invocaciones 100.000 o 1 M/mes según fuente | Función bloqueada hasta 30 días | Pro: de pago por miembro |
| GitHub Pages | Estático gratis | Sin funciones: el estado de Twitch tendría que generarlo un cron de GitHub Actions (mínimo cada 5 min, a menudo con retraso) | — | — |

Las cifras de Cloudflare vienen de su documentación; las de Netlify y Vercel no las he podido confirmar en sus páginas oficiales y hay que revisarlas antes de elegir.

## Costes de las APIs

Twitch es gratis; X cobra por cada post leído, así que solo cuesta si elegimos la opción B de la especificación.

| API | Modelo | Precio | Notas |
| --- | --- | --- | --- |
| [Twitch Helix](https://dev.twitch.tv/docs/api/reference/#get-streams) | Gratis con app registrada | 0 USD | Basta con Client ID + Secret; con la caché de 60 s hacemos ~1.440 llamadas/día |
| [X API](https://docs.x.com/x-api/getting-started/pricing) | Pago por uso con créditos prepagados | 0,005 USD por post leído; 0,010 USD por lookup de usuario | Un post ya cobrado no se vuelve a cobrar dentro del mismo día UTC; límite de 3 M posts/mes; X regala 20 USD de crédito tras la primera compra |
| Embeds de posts de X (opción A) | Widget oficial | 0 USD | Sin credenciales; solo los posts que pongamos en la config |

Estimación de la opción B, leyendo solo posts nuevos de cada participante:

> coste/día ≈ participantes × posts nuevos/día × 0,005 USD

Con 20 participantes y 10 posts al día cada uno salen 200 posts, 1 USD/día: unos 2–3 USD para un evento de fin de semana, cubiertos por el crédito promocional. Las cifras de participantes y posts son supuestos a confirmar.

## Recomendación y coste total

Recomiendo Cloudflare Pages en plan gratuito: coste 0 USD hasta unos 200 visitantes simultáneos durante 8 h al día.

Para no pasar de 100.000 peticiones/día:

- El navegador solo consulta `/api/live` con la pestaña visible.
- El intervalo se lee de la config: 60 s por defecto, 120 s si se espera mucho público (duplica la capacidad a ~400 simultáneos).
- Si la función falla por límite, la web sigue cargando y muestra el último estado conocido.
- Si se espera más público, se activa Workers Paid (5 USD) solo el mes del evento.

| Configuración | Coste |
| --- | --- |
| Cloudflare Pages gratis + subdominio `*.pages.dev` + X opción A | 0 USD |
| + dominio propio (p. ej. `.com`) | unos 10–15 USD/año (precio aproximado, depende del registrador) |
| + Workers Paid durante el mes del evento | 5 USD |
| + X opción B (20 participantes, fin de semana) | unos 2–3 USD, cubiertos por el crédito promocional de 20 USD |

## Pasos de despliegue

Todo el flujo cabe en un push: Cloudflare construye y publica cada commit a `main`, y cada rama tiene su URL de preview.

1. Registrar una app en [dev.twitch.tv/console](https://dev.twitch.tv/console) y obtener Client ID y Client Secret.
2. Subir el repo a GitHub (privado o público; la config no contiene secretos).
3. Crear el proyecto en Cloudflare Pages conectado al repo: build `npm run build`, salida `dist/`.
4. Añadir los secretos `TWITCH_CLIENT_ID` y `TWITCH_CLIENT_SECRET` como variables cifradas del proyecto, nunca en el repo.
5. Añadir `PUBLIC_SITE_DOMAINS` con los dominios para el parámetro `parent` del embed de Twitch (pages.dev, previews y dominio propio).
6. Opcional: conectar el dominio propio en Pages; Cloudflare emite el certificado HTTPS.
7. Durante el evento, revisar el panel de métricas de Workers para ver si se acerca al límite diario.

CI: el build valida `event.config.json` contra su esquema; si falla, Cloudflare no publica y la versión anterior sigue en línea.

## Preguntas abiertas

- [ ] ¿Cuántos visitantes simultáneos esperáis en el pico (Top 8)? Decide si basta el plan gratuito.
- [ ] ¿Cuántos participantes habrá y cuántos días dura el evento?
- [ ] ¿Dominio propio o vale `*.pages.dev`?
- [ ] ¿X opción A (gratis) o B (unos pocos USD)? Decisión D1 de la [especificación](especificacion.md).
- [ ] ¿Hay patrocinadores? Si el uso es comercial, Vercel Hobby queda descartado.
- [ ] ¿Quién gestiona la cuenta de Cloudflare y la app de Twitch (tú u otra persona de la organización)?
