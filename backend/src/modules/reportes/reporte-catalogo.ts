import type { Tono } from "../../lib/reporte-theme.js";
import {
  mesCorto,
  moneda,
  numero,
  porcentaje,
  redondear,
} from "./reporte-formato.js";

/**
 * Catálogo de presentación de los reportes exportables.
 *
 * La ruta `/reportes/exportar/:tipo` devuelve datos crudos para el dashboard,
 * pero para PDF/Excel/CSV necesitamos títulos, columnas y valores legibles.
 * Este módulo concentra esa traducción para no repetirla en cada generador.
 */

export type FormatoColumna =
  | "texto"
  | "entero"
  | "decimal"
  | "moneda"
  | "porcentaje";

export interface ColumnaReporte {
  key: string;
  label: string;
  align?: "left" | "center" | "right";
  formato?: FormatoColumna;
  /** Peso relativo para repartir el ancho de la tabla. */
  ancho?: number;
  /** Si es true, se muestra una fila TOTAL con la suma de la columna. */
  total?: boolean;
}

export interface KpiReporte {
  etiqueta: string;
  valor: string;
  subtexto?: string;
  tono?: Tono;
}

export interface ReportePresentado {
  titulo: string;
  subtitulo: string;
  filas: Record<string, unknown>[];
  columnas: ColumnaReporte[];
  orientacion: "portrait" | "landscape";
  kpis?: KpiReporte[];
}

type Registro = Record<string, unknown>;

const ETIQUETA_ESTADO_SOLICITUD: Record<string, string> = {
  RECIBIDA: "Recibida",
  EN_DIAGNOSTICO: "En diagnóstico",
  COTIZADA: "Cotizada",
  ASIGNADA: "Asignada",
  EN_PROCESO: "En proceso",
  FINALIZADA: "Finalizada",
  CANCELADA: "Cancelada",
};

const ETIQUETA_TIPO: Record<string, string> = {
  PREVENTIVO: "Preventivo",
  CORRECTIVO: "Correctivo",
};

const ETIQUETA_PRIORIDAD: Record<string, string> = {
  ALTA: "Alta",
  MEDIA: "Media",
  BAJA: "Baja",
};

function esRegistro(valor: unknown): valor is Registro {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function datosDe(resultado: unknown): Registro[] {
  if (esRegistro(resultado) && Array.isArray(resultado.data)) {
    return resultado.data.filter(esRegistro);
  }
  return esRegistro(resultado) ? [resultado] : [];
}

function numeroSeguro(valor: unknown): number {
  const n = Number(valor ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function texto(valor: unknown, defecto = "—"): string {
  return typeof valor === "string" && valor.trim() ? valor : defecto;
}

function nombreTecnico(valor: unknown): string {
  if (!esRegistro(valor)) return "Sin técnico";
  const nombre = [valor.nombres, valor.apellidos]
    .filter((parte) => typeof parte === "string" && parte.trim())
    .join(" ")
    .trim();
  return nombre || texto(valor.nombre, "Sin técnico");
}

function nombreCliente(valor: unknown): string {
  if (!esRegistro(valor)) return "Sin cliente";
  return texto(valor.razon_social, "Sin cliente");
}

function sumar(filas: Registro[], clave: string): number {
  return filas.reduce((acc, fila) => acc + numeroSeguro(fila[clave]), 0);
}

function conPorcentaje(
  filas: Registro[],
  clave: string,
  total: number,
): Registro[] {
  return filas.map((fila) => ({
    ...fila,
    porcentaje:
      total > 0
        ? redondear((numeroSeguro(fila[clave]) / total) * 100, 1)
        : 0,
  }));
}

export function presentarReporte(
  tipo: string,
  resultado: unknown,
): ReportePresentado | null {
  switch (tipo) {
    case "resumen": {
      if (!esRegistro(resultado)) return null;

      const solicitudes = esRegistro(resultado.solicitudes)
        ? resultado.solicitudes
        : {};
      const ordenes = esRegistro(resultado.ordenes) ? resultado.ordenes : {};

      const total = numeroSeguro(solicitudes.total);
      const finalizadas = numeroSeguro(solicitudes.finalizadas);
      const enProceso = numeroSeguro(solicitudes.en_proceso);
      const tasa = numeroSeguro(solicitudes.tasa_finalizacion);
      const ordenesFinalizadas = numeroSeguro(ordenes.finalizadas);
      const ingreso = numeroSeguro(ordenes.ingreso_total);
      const maquinas = numeroSeguro(resultado.maquinas_activas);
      const clientes = numeroSeguro(resultado.clientes_activos);

      return {
        titulo: "Resumen general",
        subtitulo: "Indicadores operativos y comerciales del período",
        orientacion: "portrait",
        kpis: [
          {
            etiqueta: "Solicitudes",
            valor: numero(total),
            subtexto: `${numero(finalizadas)} finalizadas`,
            tono: "primary",
          },
          {
            etiqueta: "Tasa de finalización",
            valor: porcentaje(tasa),
            subtexto: `${numero(enProceso)} en proceso`,
            tono: "success",
          },
          {
            etiqueta: "Órdenes finalizadas",
            valor: numero(ordenesFinalizadas),
            subtexto: "en el período",
            tono: "info",
          },
          {
            etiqueta: "Ingresos totales",
            valor: moneda(ingreso),
            subtexto: "órdenes finalizadas",
            tono: "primary",
          },
          {
            etiqueta: "Máquinas activas",
            valor: numero(maquinas),
            subtexto: "operativas",
            tono: "info",
          },
          {
            etiqueta: "Clientes activos",
            valor: numero(clientes),
            subtexto: "registrados",
            tono: "success",
          },
        ],
        filas: [
          { grupo: "Solicitudes", indicador: "Total", valor: numero(total) },
          {
            grupo: "Solicitudes",
            indicador: "Finalizadas",
            valor: numero(finalizadas),
          },
          {
            grupo: "Solicitudes",
            indicador: "En proceso",
            valor: numero(enProceso),
          },
          {
            grupo: "Solicitudes",
            indicador: "Tasa de finalización",
            valor: porcentaje(tasa),
          },
          {
            grupo: "Órdenes",
            indicador: "Finalizadas",
            valor: numero(ordenesFinalizadas),
          },
          {
            grupo: "Órdenes",
            indicador: "Ingresos totales",
            valor: moneda(ingreso),
          },
          {
            grupo: "Operación",
            indicador: "Máquinas activas",
            valor: numero(maquinas),
          },
          {
            grupo: "Operación",
            indicador: "Clientes activos",
            valor: numero(clientes),
          },
        ],
        columnas: [
          { key: "grupo", label: "Grupo", ancho: 1.2 },
          { key: "indicador", label: "Indicador", ancho: 2 },
          { key: "valor", label: "Valor", align: "right", ancho: 1.3 },
        ],
      };
    }

    case "solicitudes-por-estado": {
      const filas = datosDe(resultado).map((fila) => ({
        estado:
          ETIQUETA_ESTADO_SOLICITUD[String(fila.estado)] ??
          texto(fila.estado),
        cantidad: numeroSeguro(fila.cantidad),
      }));
      const total = sumar(filas, "cantidad");

      return {
        titulo: "Solicitudes por estado",
        subtitulo: "Distribución de las solicitudes del período",
        orientacion: "portrait",
        filas: conPorcentaje(filas, "cantidad", total),
        columnas: [
          { key: "estado", label: "Estado", ancho: 2 },
          {
            key: "cantidad",
            label: "Cantidad",
            align: "right",
            formato: "entero",
            ancho: 1,
            total: true,
          },
          {
            key: "porcentaje",
            label: "%",
            align: "right",
            formato: "porcentaje",
            ancho: 0.8,
            total: true,
          },
        ],
      };
    }

    case "solicitudes-por-tipo": {
      const filas = datosDe(resultado).map((fila) => ({
        tipo: ETIQUETA_TIPO[String(fila.tipo)] ?? texto(fila.tipo),
        cantidad: numeroSeguro(fila.cantidad),
      }));
      const total = sumar(filas, "cantidad");

      return {
        titulo: "Solicitudes por tipo",
        subtitulo: "Servicios preventivos y correctivos del período",
        orientacion: "portrait",
        filas: conPorcentaje(filas, "cantidad", total),
        columnas: [
          { key: "tipo", label: "Tipo de servicio", ancho: 2 },
          {
            key: "cantidad",
            label: "Cantidad",
            align: "right",
            formato: "entero",
            ancho: 1,
            total: true,
          },
          {
            key: "porcentaje",
            label: "%",
            align: "right",
            formato: "porcentaje",
            ancho: 0.8,
            total: true,
          },
        ],
      };
    }

    case "solicitudes-por-prioridad": {
      const filas = datosDe(resultado).map((fila) => ({
        prioridad:
          ETIQUETA_PRIORIDAD[String(fila.prioridad)] ??
          texto(fila.prioridad),
        cantidad: numeroSeguro(fila.cantidad),
      }));
      const total = sumar(filas, "cantidad");

      return {
        titulo: "Solicitudes por prioridad",
        subtitulo: "Prioridad asignada a las solicitudes del período",
        orientacion: "portrait",
        filas: conPorcentaje(filas, "cantidad", total),
        columnas: [
          { key: "prioridad", label: "Prioridad", ancho: 2 },
          {
            key: "cantidad",
            label: "Cantidad",
            align: "right",
            formato: "entero",
            ancho: 1,
            total: true,
          },
          {
            key: "porcentaje",
            label: "%",
            align: "right",
            formato: "porcentaje",
            ancho: 0.8,
            total: true,
          },
        ],
      };
    }

    case "solicitudes-por-tecnico": {
      const filas = datosDe(resultado).map((fila) => ({
        tecnico: nombreTecnico(fila.tecnico),
        cantidad: numeroSeguro(fila.cantidad),
      }));
      const total = sumar(filas, "cantidad");

      return {
        titulo: "Solicitudes por técnico",
        subtitulo: "Carga de trabajo registrada por técnico",
        orientacion: "portrait",
        filas: conPorcentaje(filas, "cantidad", total),
        columnas: [
          { key: "tecnico", label: "Técnico", ancho: 3 },
          {
            key: "cantidad",
            label: "Cantidad",
            align: "right",
            formato: "entero",
            ancho: 1,
            total: true,
          },
          {
            key: "porcentaje",
            label: "%",
            align: "right",
            formato: "porcentaje",
            ancho: 0.8,
            total: true,
          },
        ],
      };
    }

    case "solicitudes-por-cliente": {
      const filas = datosDe(resultado).map((fila) => ({
        cliente: nombreCliente(fila.cliente),
        cantidad: numeroSeguro(fila.cantidad),
      }));
      const total = sumar(filas, "cantidad");

      return {
        titulo: "Solicitudes por cliente",
        subtitulo: "Clientes con mayor volumen de solicitudes",
        orientacion: "portrait",
        filas: conPorcentaje(filas, "cantidad", total),
        columnas: [
          { key: "cliente", label: "Cliente", ancho: 3 },
          {
            key: "cantidad",
            label: "Cantidad",
            align: "right",
            formato: "entero",
            ancho: 1,
            total: true,
          },
          {
            key: "porcentaje",
            label: "%",
            align: "right",
            formato: "porcentaje",
            ancho: 0.8,
            total: true,
          },
        ],
      };
    }

    case "tiempo-promedio-diagnostico": {
      const fila = datosDe(resultado)[0] ?? {};

      return {
        titulo: "Tiempo promedio de diagnóstico",
        subtitulo: "Días entre la recepción y el diagnóstico",
        orientacion: "portrait",
        filas: [
          {
            promedio: numeroSeguro(fila.promedio_dias),
            registros: numeroSeguro(fila.total),
          },
        ],
        columnas: [
          {
            key: "promedio",
            label: "Promedio (días)",
            align: "right",
            formato: "decimal",
            ancho: 1.5,
          },
          {
            key: "registros",
            label: "Registros",
            align: "right",
            formato: "entero",
            ancho: 1,
            total: true,
          },
        ],
      };
    }

    case "tiempo-promedio-orden": {
      const fila = datosDe(resultado)[0] ?? {};

      return {
        titulo: "Tiempo promedio de orden",
        subtitulo: "Días entre el inicio y el cierre de la orden",
        orientacion: "portrait",
        filas: [
          {
            promedio: numeroSeguro(fila.promedio_dias),
            registros: numeroSeguro(fila.total),
          },
        ],
        columnas: [
          {
            key: "promedio",
            label: "Promedio (días)",
            align: "right",
            formato: "decimal",
            ancho: 1.5,
          },
          {
            key: "registros",
            label: "Registros",
            align: "right",
            formato: "entero",
            ancho: 1,
            total: true,
          },
        ],
      };
    }

    case "materiales-mas-usados": {
      const filas = datosDe(resultado).map((fila) => ({
        codigo: texto(fila.codigo),
        material: texto(fila.nombre, "Sin nombre"),
        cantidad: numeroSeguro(fila.cantidad),
      }));

      return {
        titulo: "Materiales más usados",
        subtitulo: "Consumo de materiales en órdenes finalizadas",
        orientacion: "portrait",
        filas,
        columnas: [
          { key: "codigo", label: "Código", ancho: 1 },
          { key: "material", label: "Material", ancho: 3 },
          {
            key: "cantidad",
            label: "Cantidad",
            align: "right",
            formato: "decimal",
            ancho: 1,
            total: true,
          },
        ],
      };
    }

    case "ingresos-por-mes": {
      const filas = datosDe(resultado).map((fila) => ({
        mes: mesCorto(String(fila.mes ?? "")),
        ingresos: numeroSeguro(fila.total),
      }));

      return {
        titulo: "Ingresos por mes",
        subtitulo: "Facturación de órdenes finalizadas en el período",
        orientacion: "portrait",
        filas,
        columnas: [
          { key: "mes", label: "Mes", ancho: 1.5 },
          {
            key: "ingresos",
            label: "Ingresos",
            align: "right",
            formato: "moneda",
            ancho: 1.5,
            total: true,
          },
        ],
      };
    }

    case "tecnicos-rendimiento": {
      const filas = datosDe(resultado).map((fila) => ({
        tecnico: nombreTecnico(fila.tecnico),
        ordenes: numeroSeguro(fila.ordenes_finalizadas),
        tiempo: numeroSeguro(fila.tiempo_promedio_dias),
        monto: numeroSeguro(fila.monto_total),
      }));

      return {
        titulo: "Rendimiento de técnicos",
        subtitulo: "Órdenes finalizadas, tiempo promedio y facturación",
        orientacion: "portrait",
        filas,
        columnas: [
          { key: "tecnico", label: "Técnico", ancho: 2.5 },
          {
            key: "ordenes",
            label: "Órdenes finalizadas",
            align: "right",
            formato: "entero",
            ancho: 1.2,
            total: true,
          },
          {
            key: "tiempo",
            label: "Tiempo promedio (días)",
            align: "right",
            formato: "decimal",
            ancho: 1.2,
          },
          {
            key: "monto",
            label: "Monto total",
            align: "right",
            formato: "moneda",
            ancho: 1.5,
            total: true,
          },
        ],
      };
    }

    default:
      return null;
  }
}
