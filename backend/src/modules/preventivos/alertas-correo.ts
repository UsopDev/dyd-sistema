import { prisma } from "../../lib/prisma.js";
import { aFecha, hoyLocal } from "../../lib/fechas.js";
import { correoConfigurado, enviarCorreo, faltantesCorreo } from "../../lib/correo.js";
import { cargar } from "./preventivos.routes.js";

/**
 * Revisa los preventivos activos próximos o vencidos y manda una única alerta
 * interna por ciclo. Las alertas a clientes se envían a mano, desde el botón
 * de cada preventivo.
 */
export async function enviarAlertasPreventivas() {
  const hoy = aFecha(hoyLocal());
  const todas = await cargar({ activo: true });
  const pendientes = todas.filter((p) => p.estado_mantenimiento.estado !== "AL_DIA");

  const usuarios = await prisma.usuario.findMany({ where: { activo: true }, select: { email: true } });
  const destinatarios = usuarios.map((u) => u.email);

  const resultado = { revisadas: pendientes.length, enviadas: 0, ya_enviadas: 0, fallidas: 0 };

  for (const p of pendientes) {
    const clave = p.proximo_mant ?? p.fecha_ultimo_mant ?? hoy;
    const est = p.estado_mantenimiento;

    // Una sola alerta interna por ciclo, aunque el estado pase de PROXIMO a VENCIDO.
    const yaEnviada = await prisma.alertaPreventiva.findFirst({
      where: {
        id_programacion: p.id_programacion,
        proximo_mant: clave,
        destinatario: "INTERNO",
      },
      select: { id_alerta: true },
    });

    if (yaEnviada) {
      resultado.ya_enviadas++;
      continue;
    }

    let alerta: { id_alerta: string };

    try {
      alerta = await prisma.alertaPreventiva.create({
        data: {
          id_programacion: p.id_programacion,
          proximo_mant: clave,
          destinatario: "INTERNO",
          nivel: est.estado === "VENCIDO" ? "VENCIDO" : "PROXIMO",
        },
      });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") {
        resultado.ya_enviadas++;
        continue;
      }
      throw e;
    }

    const lineas = [
      `Mantenimiento preventivo ${est.estado === "VENCIDO" ? "VENCIDO" : "próximo"}`,
      "",
      `Máquina: ${p.maquina.codigo ? p.maquina.codigo + " · " : ""}${p.maquina.nombre}`,
      `Tarea: ${p.descripcion}`,
      est.dias_restantes !== null ? `Días restantes: ${est.dias_restantes}` : null,
      est.horas_restantes !== null ? `Horas restantes: ${est.horas_restantes}` : null,
      p.proximo_mant ? `Fecha programada: ${p.proximo_mant.toISOString().slice(0, 10)}` : null,
      "",
      "Soldaduras Especiales y Rectificaciones DYD E.I.R.L. · Sistema DyD",
    ].filter((l): l is string => l !== null);

    try {
      await enviarCorreo(
        destinatarios,
        `[DyD] Mantenimiento ${est.estado === "VENCIDO" ? "vencido" : "próximo"}: ${p.maquina.nombre}`,
        lineas.join("\n"),
      );
      resultado.enviadas++;
    } catch (err) {
      await prisma.alertaPreventiva.delete({ where: { id_alerta: alerta.id_alerta } });
      resultado.fallidas++;
      console.error("No se pudo enviar la alerta:", err);
    }
  }

  return resultado;
}

export function iniciarRevisionAutomatica() {
  if (!correoConfigurado) {
    console.warn(
      `Alertas por correo desactivadas: faltan ${faltantesCorreo.join(", ")}. Configurá el relay (MAIL_RELAY_*) o SMTP y reiniciá el backend.`,
    );
    return;
  }

  const revisar = () =>
    enviarAlertasPreventivas()
      .then((r) => console.log("Revisión de alertas preventivas:", r))
      .catch((e) => console.error("Error en la revisión de alertas:", e));

  setTimeout(revisar, 15_000);
  setInterval(revisar, 6 * 60 * 60 * 1000);
}
