export type NivelAlertaCliente = "PROXIMO" | "VENCIDO";

export interface DatosCorreoCliente {
  nivel: NivelAlertaCliente;
  razon_social: string;
  contacto: string | null;
  codigo: string | null;
  nombre: string;
  descripcion: string;
  proximo_mant: Date | null;
  dias_restantes: number | null;
  horas_restantes: number | null;
}

function numero(valor: number): string {
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(1);
}

function formatearFecha(fecha: Date | null): string | null {
  if (!fecha) return null;

  const [anio, mes, dia] = fecha.toISOString().slice(0, 10).split("-");
  return `${dia}/${mes}/${anio}`;
}

// Colores del sistema (glassmorphism azul)
const COLORES = {
  ink: "#0f172a",
  muted: "#64748b",
  brand: "#2563eb",
  brandSoft: "#dbeafe",
  skyAccent: "#38bdf8",
  white: "#ffffff",
  background: "#f4f8ff",
  cardBg: "#ffffff",
  border: "#e2e8f0",
  danger: "#dc2626",
  dangerSoft: "#fef2f2",
  success: "#16a34a",
  successSoft: "#f0fdf4",
};

const ENT_AMP = `&`;
const ENT_LT = `<`;
const ENT_GT = `>`;
const ENT_QUOTE = `"`;
const ENT_APOS = `'`;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, ENT_AMP)
    .replace(/</g, ENT_LT)
    .replace(/>/g, ENT_GT)
    .replace(/"/g, ENT_QUOTE)
    .replace(/'/g, ENT_APOS);
}

function buildHtml(datos: DatosCorreoCliente): string {
  const destinatario = escapeHtml(datos.contacto?.trim() || datos.razon_social);
  const maquina = escapeHtml(datos.codigo ? `${datos.codigo} · ${datos.nombre}` : datos.nombre);
  const fecha = formatearFecha(datos.proximo_mant);
  const razonSocial = escapeHtml(datos.razon_social);
  const descripcion = escapeHtml(datos.descripcion);
  const esVencido = datos.nivel === "VENCIDO";

  const accentColor = esVencido ? COLORES.danger : COLORES.brand;
  const accentSoft = esVencido ? COLORES.dangerSoft : COLORES.brandSoft;
  const accentLabel = esVencido ? "URGENTE" : "PRÓXIMO";

  const estadoIcon = esVencido
    ? `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${COLORES.danger};margin-right:8px;"></span>`
    : `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${COLORES.brand};margin-right:8px;"></span>`;

  const diasHtml = datos.dias_restantes !== null ? `
    <tr>
      <td style="padding:10px 16px;border-bottom:1px solid ${COLORES.border};color:${COLORES.muted};font-size:14px;">Días ${esVencido && datos.dias_restantes !== null && datos.dias_restantes < 0 ? "vencidos" : "restantes"}:</td>
      <td style="padding:10px 16px;border-bottom:1px solid ${COLORES.border};color:${COLORES.ink};font-weight:600;font-size:14px;text-align:right;">
        ${datos.dias_restantes !== null && datos.dias_restantes < 0 ? numero(Math.abs(datos.dias_restantes)) : numero(datos.dias_restantes ?? 0)}
      </td>
    </tr>` : "";

  const horasHtml = datos.horas_restantes !== null ? `
    <tr>
      <td style="padding:10px 16px;border-bottom:1px solid ${COLORES.border};color:${COLORES.muted};font-size:14px;">Horas de uso ${esVencido && datos.horas_restantes !== null && datos.horas_restantes < 0 ? "excedidas" : "restantes"}:</td>
      <td style="padding:10px 16px;border-bottom:1px solid ${COLORES.border};color:${COLORES.ink};font-weight:600;font-size:14px;text-align:right;">
        ${numero(Math.abs(datos.horas_restantes ?? 0))} h
      </td>
    </tr>` : "";

  const fechaHtml = fecha ? `
    <tr>
      <td style="padding:10px 16px;border-bottom:1px solid ${COLORES.border};color:${COLORES.muted};font-size:14px;">Fecha programada:</td>
      <td style="padding:10px 16px;border-bottom:1px solid ${COLORES.border};color:${COLORES.ink};font-weight:600;font-size:14px;text-align:right;">
        ${escapeHtml(fecha)}
      </td>
    </tr>` : "";

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esVencido ? "URGENTE: " : "Recordatorio: "}Mantenimiento preventivo</title>
</head>
<body style="margin:0;padding:32px 16px;background:${COLORES.background};font-family:'Plus Jakarta Sans',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased;">
  <!-- Background gradients (simulated with wrapper) -->
  <div style="max-width:600px;margin:0 auto;">
    <!-- Card principal -->
    <div style="background:${COLORES.cardBg};border-radius:16px;box-shadow:${COLORES.shadowGlass || '0 8px 30px rgba(15,23,42,0.06)'};border:1px solid ${COLORES.border};overflow:hidden;">
      
      <!-- Header con acento de color -->
      <div style="background:${accentSoft};border-bottom:1px solid ${COLORES.border};padding:24px 32px;">
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="width:40px;height:40px;border-radius:10px;background:${accentColor};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px ${accentColor}40;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${COLORES.white}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;">
              ${esVencido 
                ? '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'
                : '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'
              }
            </svg>
          </div>
          <div>
            <h1 style="margin:0;font-size:20px;font-weight:700;color:${COLORES.ink};letter-spacing:-0.02em;">
              Mantenimiento ${esVencido ? "vencido" : "próximo"}
            </h1>
            <span style="display:inline-block;margin-top:4px;padding:2px 10px;border-radius:9999px;background:${accentColor};color:${COLORES.white};font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;">
              ${accentLabel}
            </span>
          </div>
        </div>
      </div>

      <!-- Contenido -->
      <div style="padding:32px;">
        <p style="margin:0 0 8px;font-size:15px;color:${COLORES.ink};line-height:1.5;">
          Estimado/a <strong style="color:${COLORES.ink};">${destinatario}</strong>,
        </p>
        
        <p style="margin:0 0 24px;font-size:15px;color:${COLORES.muted};line-height:1.6;">
          ${esVencido
            ? `El mantenimiento preventivo de su máquina <strong style="color:${COLORES.ink};">${maquina}</strong> se encuentra <strong style="color:${COLORES.danger};">VENCIDO</strong>.`
            : `Le recordamos que se aproxima el mantenimiento preventivo de su máquina <strong style="color:${COLORES.ink};">${maquina}</strong>.`
          }
        </p>

        <!-- Detalles en tabla -->
        <table style="width:100%;border-collapse:collapse;border-radius:10px;overflow:hidden;border:1px solid ${COLORES.border};">
          <tbody>
            <tr>
              <td style="padding:12px 16px;background:${COLORES.brandSoft};border-bottom:1px solid ${COLORES.border};color:${COLORES.muted};font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Tarea</td>
              <td style="padding:12px 16px;background:${COLORES.brandSoft};border-bottom:1px solid ${COLORES.border};color:${COLORES.ink};font-weight:600;font-size:14px;text-align:right;">${descripcion}</td>
            </tr>
            ${fechaHtml}
            ${diasHtml}
            ${horasHtml}
          </tbody>
        </table>

        <!-- Call to action -->
        <div style="margin-top:28px;padding:20px;background:linear-gradient(135deg,${COLORES.brandSoft} 0%,${COLORES.skyAccent}20 100%);border-radius:12px;border:1px solid ${COLORES.brand}30;text-align:center;">
          <p style="margin:0 0 8px;font-size:14px;color:${COLORES.ink};font-weight:500;line-height:1.5;">
            ${esVencido 
              ? "Es importante programarlo a la brevedad para evitar fallas en el equipo."
              : "Por favor, comuníquese con nosotros para coordinar el servicio."
            }
          </p>
          <p style="margin:0;font-size:13px;color:${COLORES.muted};line-height:1.5;">
            Estamos a su disposición para cualquier consulta.
          </p>
        </div>
      </div>

      <!-- Footer -->
      <div style="background:${COLORES.background};border-top:1px solid ${COLORES.border};padding:20px 32px;text-align:center;">
        <p style="margin:0 0 4px;font-size:13px;font-weight:600;color:${COLORES.ink};letter-spacing:-0.01em;">
          Soldaduras Especiales y Rectificaciones DYD E.I.R.L.
        </p>
        <p style="margin:0;font-size:12px;color:${COLORES.muted};">
          Este es un mensaje automático, por favor no responda a este correo.
        </p>
      </div>

    </div>

    <!-- Copyright pequeño -->
    <p style="margin:16px 0 0;text-align:center;font-size:11px;color:${COLORES.muted};opacity:0.7;">
      © ${new Date().getFullYear()} DYD Sistema. Todos los derechos reservados.
    </p>
  </div>
</body>
</html>
  `.trim();
}

export function armarCorreoCliente(datos: DatosCorreoCliente) {
  const destinatario = datos.contacto?.trim() || datos.razon_social;
  const maquina = datos.codigo ? `${datos.codigo} · ${datos.nombre}` : datos.nombre;
  const fecha = formatearFecha(datos.proximo_mant);
  const lineas: string[] = [`Estimado/a ${destinatario}:`, ""];

  if (datos.nivel === "VENCIDO") {
    lineas.push(
      `El mantenimiento preventivo de su máquina ${maquina} se encuentra VENCIDO.`,
      "",
      `Tarea: ${datos.descripcion}`,
    );

    if (fecha) lineas.push(`Fecha programada: ${fecha}`);

    if (datos.dias_restantes !== null) {
      if (datos.dias_restantes < 0) {
        lineas.push(`Días vencidos: ${numero(Math.abs(datos.dias_restantes))}`);
      } else if (datos.dias_restantes === 0) {
        lineas.push("La fecha programada es hoy.");
      } else {
        lineas.push(`Días restantes: ${numero(datos.dias_restantes)}`);
      }
    }

    if (datos.horas_restantes !== null) {
      lineas.push(
        datos.horas_restantes < 0
          ? `Horas de uso excedidas: ${numero(Math.abs(datos.horas_restantes))} h`
          : `Horas de uso restantes: ${numero(datos.horas_restantes)} h`,
      );
    }

    lineas.push(
      "",
      "Es importante programarlo a la brevedad para evitar fallas en el equipo.",
      "Por favor, comuníquese con nosotros para coordinar el servicio.",
    );
  } else {
    lineas.push(
      `Le recordamos que se aproxima el mantenimiento preventivo de su máquina ${maquina}.`,
      "",
      `Tarea: ${datos.descripcion}`,
    );

    if (fecha) lineas.push(`Fecha programada: ${fecha}`);
    if (datos.dias_restantes !== null) {
      lineas.push(`Días restantes: ${numero(datos.dias_restantes)}`);
    }
    if (datos.horas_restantes !== null) {
      lineas.push(`Horas de uso restantes: ${numero(datos.horas_restantes)} h`);
    }

    lineas.push(
      "",
      "Por favor, comuníquese con nosotros para coordinar el servicio.",
    );
  }

  lineas.push(
    "",
    "Soldaduras Especiales y Rectificaciones DYD E.I.R.L.",
  );

  return {
    asunto:
      datos.nivel === "VENCIDO"
        ? `[DyD] URGENTE: mantenimiento vencido de ${datos.nombre}`
        : `[DyD] Recordatorio: mantenimiento preventivo de ${datos.nombre}`,
    texto: lineas.join("\n"),
    html: buildHtml(datos),
  };
}