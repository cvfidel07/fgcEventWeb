# Web evento 2XKO — Especificación

28 oct 2026 · @cvfidel07 · Estado: aprobada, lista para implementar

## Resumen y objetivos

Una web estática de una sola página que muestra, para un evento de 2XKO, qué participantes están emitiendo en Twitch ahora mismo, enlaces a sus canales de Twitch y perfiles de X, y la información del evento. La web está en español, sin traducciones. Los participantes se definen en un archivo de configuración versionado en el repo: sin base de datos ni panel de administración.

Objetivos de la v1:

1. Ver de un vistazo quién está en directo (con título, viewers y miniatura) y quién no.
2. Ir al canal de Twitch de un participante con un clic (enlace que abre twitch.tv en una pestaña nueva).
3. Acceder a la actividad en X de cada participante.
4. Consultar la info del evento: fechas, horario, formato, enlaces oficiales.
5. Coste de operación de 0 USD/mes (ver [plan de despliegue](plan-despliegue.md)).

Dimensiones del evento: 2 semanas, unos 35 participantes y unas 200 visitas al día de pico.

## Alcance

La v1 es solo lectura: muestra datos de Twitch y X, no publica nada ni requiere login de usuarios.

| Entra en v1 | Fuera de v1 |
| --- | --- |
| Lista de participantes desde un archivo de config | Panel de administración o base de datos |
| Estado en directo vía API de Twitch | Login de usuarios, chat propio, notificaciones push |
| Enlace al canal de Twitch de cada participante | Reproductor o chat de Twitch embebido en la web |
| Enlace al perfil de X de cada participante | Posts de X en la web, embebidos o leídos por API (funcionalidad futura) |
| Sección de info del evento | Brackets / resultados en vivo (start.gg) |
| Web en español | Traducciones o multi-idioma; multi-evento |

## Funcionalidades

| ID | Funcionalidad | Detalle |
| --- | --- | --- |
| F1 | Tarjetas de participantes | Nombre, avatar, personaje(s) principal(es), enlaces a Twitch y X. Orden: primero los que están en directo, luego el resto alfabéticamente. |
| F2 | Estado en directo | Badge LIVE, título del stream, juego, viewers, tiempo en directo y miniatura. Se refresca cada 60 s sin recargar la página. |
| F3 | Filtro "Solo en directo" | Conmutador para ocultar a quien no emite; contador "X de N en directo". |
| F4 | Enlace al canal | Botón "Ver en Twitch" en cada tarjeta que abre `twitch.tv/<canal>` en una pestaña nueva. Destacado si el participante está en directo. |
| F5 | Enlace a X | Por participante, enlace a su perfil de X (`x.com/<usuario>`) en una pestaña nueva. Mostrar posts en la web queda para el futuro. |
| F6 | Info del evento | Nombre, fechas, sede u online, horario por día, formato, enlaces (bracket, reglamento, canal oficial). Todo desde la config. |
| F7 | Canal oficial destacado | Si el canal del evento está en directo, aparece arriba un banner "EN DIRECTO" con enlace a su canal. |

## Archivo de configuración

Un único archivo `event.config.json` en el repo, validado en build con un esquema (si falta un campo obligatorio, el build falla). Cambiar participantes = editar el archivo y hacer push; el redeploy es automático.

```json
{
  "event": {
    "name": "2XKO Community Cup",
    "startDate": "2026-12-05",
    "endDate": "2026-12-06",
    "timezone": "Europe/Madrid",
    "location": "Online",
    "officialTwitch": "canal_oficial",
    "links": [
      { "label": "Bracket", "url": "https://start.gg/..." },
      { "label": "Reglamento", "url": "https://..." }
    ],
    "schedule": [
      { "date": "2026-12-05", "time": "17:00", "title": "Pools" },
      { "date": "2026-12-06", "time": "18:00", "title": "Top 8" }
    ]
  },
  "participants": [
    {
      "id": "jugador1",
      "name": "Jugador 1",
      "twitch": "jugador1_tv",
      "x": "jugador1",
      "champions": ["Ahri", "Darius"]
    }
  ]
}
```

Obligatorios por participante: `id`, `name`, `twitch`. Opcionales: `x`, `champions`, `avatar` (si falta, se usa la foto de perfil de Twitch).

## Arquitectura técnica

Web estática más una única función serverless, `/api/live`, que guarda el secreto de Twitch; no hay base de datos.

```mermaid
flowchart LR
    Repo["Repositorio Git<br/>push = build y deploy"] -- deploy --> Hosting["Hosting estático (CDN)<br/>HTML, JS y event.config.json"]
    Nav["Navegador<br/>Rejilla de participantes<br/>refresca cada 60 s"] -- carga --> Hosting
    Nav -- cada 60 s --> Fn["Función /api/live<br/>token de app + caché 60 s"]
    Fn --> Helix["API Helix de Twitch<br/>Get Streams + Get Users"]
    Nav -- enlace, pestaña nueva --> TwitchTv["twitch.tv/canal<br/>el stream se ve en Twitch"]
    Nav -- enlace, pestaña nueva --> XPerfil["x.com/usuario<br/>perfil del participante"]
```

El navegador nunca ve credenciales, y la caché de 60 s hace que cualquier número de visitantes genere unas 1.440 llamadas diarias a Twitch.

**Stack**: Astro + TypeScript; la rejilla como componente interactivo ligero. La función corre en el runtime del hosting elegido (ver plan de despliegue).

**Twitch** ([referencia de la API](https://dev.twitch.tv/docs/api/reference/#get-streams)):

- Token de aplicación (client credentials) con el Client ID y Secret de una app registrada en dev.twitch.tv. Gratis.
- `GET /helix/streams` con hasta 100 `user_login` por llamada: devuelve solo quien está en directo (título, juego, viewers, inicio, miniatura).
- `GET /helix/users` para avatares, con caché larga (cambian poco).
- Los streams no se reproducen en la web: cada tarjeta enlaza al canal en twitch.tv.

**X** ([precios de la API](https://docs.x.com/x-api/getting-started/pricing)):

- La API de X es de pago por uso: $0,005 por post leído y $0,010 por lookup de usuario, con deduplicación dentro del día UTC. La página de precios no ofrece plan gratuito de lectura.
- Por eso la v1 solo enlaza al perfil de X de cada participante: gratis, sin credenciales y sin scripts de X en la página.
- Mostrar posts en la web (embebidos o leídos por API) queda como funcionalidad futura; el coste estimado de la API está en el plan de despliegue.

## UI y comportamiento

Una sola página con tres zonas, de arriba abajo:

1. **Cabecera del evento**: nombre, fechas, cuenta atrás o "EN CURSO", enlaces; si el canal oficial emite, un banner con enlace a su canal.
2. **Rejilla de participantes**: tarjetas F1–F3; en directo arriba con borde destacado.
3. **Info del evento**: horario por día (convertido a la zona horaria del visitante), formato y enlaces.

Comportamiento:

- Refresco del estado cada 60 s; si la pestaña está oculta se pausa.
- Si la llamada a Twitch falla, se muestra el último estado conocido con aviso "actualizado hace N min".
- Mobile-first: 1 columna en móvil, 2–4 en escritorio; en móvil el enlace abre la app de Twitch si está instalada.
- Uso esperado: visitas cortas para ver quién emite y saltar a Twitch, no sesiones largas en la web.
- Tema oscuro por defecto (encaja con la estética de streaming); colores y logo del evento configurables.

## Decisiones y riesgos

Todas las decisiones están tomadas (28 oct 2026, @cvfidel07).

| ID | Decisión o riesgo | Opciones | Resultado |
| --- | --- | --- | --- |
| D1 | Cómo mostrar la actividad de X | A) solo enlace al perfil (gratis) · B) leer los últimos posts por API de X (de pago, por post leído) · C) widget de timeline de X (poco fiable, a menudo exige login) | **Decidido**: A en v1; mostrar posts queda como funcionalidad futura |
| D2 | Framework | Astro (estático, poco JS) · Vite + React · HTML/JS sin framework | **Decidido**: Astro + un componente interactivo para la rejilla |
| D3 | Formato de config | JSON (validable) · YAML (más legible) | **Decidido**: JSON con esquema |
| D4 | Idioma de la web | Español · Inglés · ambos | **Decidido**: solo español, sin traducciones |
| R1 | Picos de visitas durante el evento (p. ej. al anunciar el Top 8) | Cachear la respuesta de Twitch 30–60 s en el edge | Caché en la función |
| R2 | La API o precios de X cambian sin aviso | Diseñar X como módulo opcional | La v1 no depende de la API de X |

## Plan de implementación y aprobación

Especificación aprobada el 28 oct 2026; la implementación puede empezar. Cada fase termina con una demo desplegada en preview.

1. **Base**: proyecto Astro, esquema y carga de `event.config.json`, cabecera, info del evento y tarjetas con enlaces a Twitch y X, con datos de ejemplo.
2. **Twitch en directo**: función `/api/live` (token, consulta, caché), estado en directo en las tarjetas, refresco cada 60 s, orden y filtro.
3. **Pulido y despliegue**: estilos del evento, accesibilidad básica, dominio, publicación en producción (ver plan de despliegue).

Criterios de aceptación de la v1, confirmados por @cvfidel07 el 28 oct 2026 (se marcan al verificarlos en la implementación):

- [ ] Añadir un participante solo requiere editar la config y hacer push.
- [ ] Un participante que empieza a emitir aparece como LIVE en menos de 2 min.
- [ ] La web funciona en móvil sin scroll horizontal.
- [ ] Ninguna credencial de Twitch o X llega al navegador.
- [ ] Coste mensual de 0 USD.
