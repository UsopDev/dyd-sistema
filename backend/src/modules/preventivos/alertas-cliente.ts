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
  };
}
