import nodemailer from "nodemailer";

const {
  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASS,
  SMTP_FROM,
  MAIL_RELAY_URL,
  MAIL_RELAY_SECRET,
} = process.env;

const relayUrl = MAIL_RELAY_URL?.trim();
const relaySecret = MAIL_RELAY_SECRET?.trim();

// En producción (Render Free) los puertos SMTP están bloqueados, así que el
// backend manda el correo por HTTPS a una función de Vercel. El SMTP directo
// queda como fallback para desarrollo local.
const usaRelay = Boolean(relayUrl);

export const faltantesCorreo: string[] = usaRelay
  ? (relaySecret ? [] : ["MAIL_RELAY_SECRET"])
  : [
      ["SMTP_HOST", SMTP_HOST],
      ["SMTP_USER", SMTP_USER],
      ["SMTP_PASS", SMTP_PASS],
    ]
      .filter(([, valor]) => !valor?.trim())
      .map(([nombre]) => nombre as string);

export const correoConfigurado = faltantesCorreo.length === 0;

const puertoConfigurado = Number(SMTP_PORT);
const puerto =
  Number.isInteger(puertoConfigurado) && puertoConfigurado > 0 && puertoConfigurado <= 65535
    ? puertoConfigurado
    : 587;

const transporte =
  !usaRelay && correoConfigurado
    ? nodemailer.createTransport({
        host: SMTP_HOST,
        port: puerto,
        secure: puerto === 465,
        // Gmail exige STARTTLS en el puerto 587. Si el servidor no lo ofrece,
        // preferimos fallar antes que mandar credenciales sin cifrar.
        requireTLS: puerto === 587,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 30_000,
      })
    : null;

const remitente = SMTP_FROM?.trim() || SMTP_USER || "";

const RELAY_TIMEOUT_MS = 50_000;

interface CorreoRelay {
  to?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  html?: string;
}

async function enviarPorRelay(correo: CorreoRelay) {
  if (!relayUrl || !relaySecret) {
    throw new Error("El relay de correo no está configurado en el servidor");
  }

  let respuesta: Response;

  try {
    respuesta = await fetch(relayUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-relay-secret": relaySecret,
      },
      body: JSON.stringify(correo),
      signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
    });
  } catch (error) {
    const motivo =
      error instanceof Error && error.name === "TimeoutError"
        ? "se agotó el tiempo de espera"
        : "no se pudo conectar";
    throw new Error(`Relay de correo: ${motivo}`);
  }

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => "");
    throw new Error(
      `Relay de correo respondió ${respuesta.status}${detalle ? `: ${detalle.slice(0, 300)}` : ""}`,
    );
  }
}

// Los destinatarios internos van en copia oculta para que no vean los correos de los demás.
export async function enviarCorreo(para: string[], asunto: string, texto: string) {
  if (usaRelay) {
    await enviarPorRelay({ bcc: para, subject: asunto, text: texto });
    return;
  }

  if (!transporte) throw new Error("El correo no está configurado en el servidor");

  await transporte.sendMail({
    from: remitente,
    to: remitente,
    bcc: para,
    subject: asunto,
    text: texto,
  });
}

// Correo directo a un cliente: va en "to", no en copia oculta.
// Acepta opcionalmente HTML para versiones enriquecidas.
export async function enviarCorreoCliente(
  destinatario: string,
  asunto: string,
  texto: string,
  html?: string,
) {
  if (usaRelay) {
    await enviarPorRelay({ to: [destinatario], subject: asunto, text: texto, html });
    return;
  }

  if (!transporte) throw new Error("El correo no está configurado en el servidor");

  await transporte.sendMail({
    from: remitente,
    to: destinatario,
    subject: asunto,
    text: texto,
    html,
  });
}