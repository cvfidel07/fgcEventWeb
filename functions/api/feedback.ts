// POST /api/feedback: el feedback del botón del pie de la web. No abre nada en GitHub: va directo
// al canal de feedback de Discord (DISCORD_WEBHOOK_FEEDBACK), distinto del de solicitudes.
import type { FeedbackRequest } from '../../src/lib/forms';
import { FormError, contactFrom, failure, guard, postDiscord, readBody, respond, text, type FormsEnv } from '../../server/forms';

export const onRequestPost: PagesFunction<FormsEnv> = async ({ request, env }) => {
  try {
    const body = (await readBody(request)) as Partial<FeedbackRequest>;
    if (!env.DISCORD_WEBHOOK_FEEDBACK) throw new FormError('El feedback no está configurado.', 500);
    const contact = contactFrom(body.contact);
    const message = text(body.message, 2000);
    if (!message) throw new FormError('Escribe tu feedback.');
    await guard(request, env, body.token);

    // Página desde la que se envía, por si el feedback habla de ella.
    const page = text(body.page, 200);
    const sent = await postDiscord(env, env.DISCORD_WEBHOOK_FEEDBACK, 'nuevo feedback', {
      title: 'Feedback',
      description: message,
      color: 0xf02b85,
      fields: [
        { name: 'Contacto', value: contact, inline: true },
        ...(page.startsWith('/') ? [{ name: 'Página', value: page, inline: true }] : []),
      ],
    });
    if (!sent) throw new FormError('No se ha podido enviar. Vuelve a intentarlo en un rato.', 502);

    return respond({ ok: true, message: '¡Gracias! Hemos recibido tu feedback.' });
  } catch (err) {
    return failure(err, '');
  }
};
