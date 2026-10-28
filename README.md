# fgcEventWeb

Web de una página para seguir a los participantes de un evento de 2XKO: quién está en directo en Twitch, enlaces a sus canales y perfiles de X, e información del evento.

- Especificación: [docs/especificacion.md](docs/especificacion.md)
- Plan de despliegue: [docs/plan-despliegue.md](docs/plan-despliegue.md)

## Editar el evento

Todo el contenido sale de [event.config.json](event.config.json). Para añadir o quitar participantes, edita ese archivo y haz push.

Campos de cada participante:

| Campo | Obligatorio | Ejemplo |
| --- | --- | --- |
| `id` | Sí | `"jugador-uno"` (minúsculas, números y guiones; único) |
| `name` | Sí | `"Jugador Uno"` |
| `twitch` | Sí | `"jugador_uno"` (login de Twitch; único) |
| `x` | No | `"jugador_uno"` (sin @) |
| `champions` | No | `["Ahri", "Darius"]` |
| `avatar` | No | URL de una imagen |

Las horas de `event.schedule` se escriben en la zona horaria `event.timezone`; cada visitante las ve convertidas a la suya.

Si el archivo tiene un error, `npm run build` falla y dice qué campo corregir, así que una config rota nunca llega a publicarse.

## Desarrollo

Requiere Node 22.23 o superior.

```sh
npm install
npm run dev      # servidor local en http://localhost:4321
npm run build    # genera dist/ y valida la config
npm run check    # comprobación de tipos
```
