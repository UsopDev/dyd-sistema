import { timingSafeEqual } from "node:crypto";
import { createTransport, type Transporter } from "nodemailer";

// Relay de correo para el backend de Render.
//
// Render Free bloquea los puertos SMTP (25/465/587), así que el backend hace
// un POST HTTPS a esta función y Vercel envía el correo por Gmail.
// Esta función solo debe ser invocada por el backend: exige el header
// `x-relay-secret`, que nunca se expone al navegador.

export const config = {
  runtime: "nodejs",
  // Gmail suele responder en segundos; el margen cubre picos de latencia.
  maxDuration: 45,
};

const MAX_DESTINATARIOS = 50;
const MAX_ASUNTO = 200;
const MAX_TEXTO = 20_000;
const MAX_HTML = 100_000;

const smtpHost = process.env.SMTP_HOST?.trim() ?? "";
const smtpUser = process.env.SMTP_USER?.trim() ?? "";
const smtpPass = process.env.SMTP_PASS?.trim() ?? "";
const smtpFrom = process.env.SMTP_FROM?.trim() || smtpUser;
const relaySecret = process.env.MAIL_RELAY_SECRET?.trim() ?? "";

const puertoConfigurado = Number(process.env.SMTP_PORT);
const smtpPort =
  Number.isInteger(puertoConfigurado) && puertoConfigurado > 0 && puertoConfigurado <= 65535
    ? puertoConfigurado
    : 465;

const smtpConfigurado = Boolean(smtpHost && smtpUser && smtpPass);

let transporte: Transporter | null = null;

function obtenerTransporte(): Transporter {
  if (!transporte) {
    transporte = createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      // Gmail exige STARTTLS en el 587. Si el servidor no lo ofrece,
      // preferimos fallar antes que mandar credenciales sin cifrar.
      requireTLS: smtpPort === 587,
      auth: { user: smtpUser, pass: smtpPass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
  }

  return transporte;
}

function json(status: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function secretoValido(recibido: string, esperado: string) {
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);

  // timingSafeEqual exige buffers del mismo tamaño.
  return a.length === b.length && timingSafeEqual(a, b);
}

const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ListaCorreos = { ok: true; correos: string[] } | { ok: false; error: string };

function normalizarCorreos(valor: unknown, campo: string): ListaCorreos {
  if (valor === undefined || valor === null) return { ok: true, correos: [] };

  const lista = Array.isArray(valor) ? valor : [valor];

  if (!lista.every((item): item is string => typeof item === "string")) {
    return { ok: false, error: `"${campo}" debe ser un correo o una lista de correos` };
  }

  const correos = lista.map((item) => item.trim());

  if (correos.some((correo) => !correoValido.test(correo))) {
    return { ok: false, error: `"${campo}" contiene un correo inválido` };
  }

  return { ok: true, correos };
}

export async function POST(request: Request) {
  if (!relaySecret) {
    console.error("MAIL_RELAY_SECRET no está configurado en Vercel");
    return json(500, { ok: false, error: "Relay no configurado" });
  }

  const recibido = request.headers.get("x-relay-secret") ?? "";

  if (!secretoValido(recibido, relaySecret)) {
    return json(401, { ok: false, error: "No autorizado" });
  }

  if (!smtpConfigurado) {
    console.error("Faltan SMTP_HOST, SMTP_USER o SMTP_PASS en Vercel");
    return json(500, { ok: false, error: "SMTP no configurado" });
  }

  let cuerpo: unknown;

  try {
    cuerpo = await request.json();
  } catch {
    return json(400, { ok: false, error: "JSON inválido" });
  }

  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) {
    return json(400, { ok: false, error: "El cuerpo debe ser un objeto JSON" });
  }

  const { to, bcc, subject, text, html } = cuerpo as Record<string, unknown>;

  const destino = normalizarCorreos(to, "to");
  if (!destino.ok) return json(400, { ok: false, error: destino.error });

  const copiaOculta = normalizarCorreos(bcc, "bcc");
  if (!copiaOculta.ok) return json(400, { ok: false, error: copiaOculta.error });

  // Sin destinatarios se envía a la cuenta remitente; es el mismo
  // comportamiento del SMTP directo cuando una alerta interna no tiene BCC.
  if (destino.correos.length + copiaOculta.correos.length > MAX_DESTINATARIOS) {
    return json(400, { ok: false, error: `Máximo ${MAX_DESTINATARIOS} destinatarios` });
  }

  if (typeof subject !== "string" || !subject.trim()) {
    return json(400, { ok: false, error: '"subject" es obligatorio' });
  }

  const asunto = subject.trim().replace(/[\r\n]+/g, " ").slice(0, MAX_ASUNTO);

  if (typeof text !== "string" || !text.trim()) {
    return json(400, { ok: false, error: '"text" es obligatorio' });
  }

  const contenido = text.slice(0, MAX_TEXTO);
  const contenidoHtml = typeof html === "string" ? html.slice(0, MAX_HTML) : undefined;

  // Si el backend no manda "to" (alertas internas), el correo va a la cuenta
  // remitente y los destinatarios reales quedan en copia oculta.
  const para = destino.correos.length ? destino.correos : [smtpUser];

  try {
    const info = await obtenerTransporte().sendMail({
      from: smtpFrom,
      to: para,
      bcc: copiaOculta.correos.length ? copiaOculta.correos : undefined,
      subject: asunto,
      text: contenido,
      html: contenidoHtml,
    });

    return json(200, { ok: true, messageId: info.messageId });
  } catch (error) {
    console.error("No se pudo enviar el correo por el relay:", error);
    return json(502, { ok: false, error: "No se pudo enviar el correo" });
  }
}
