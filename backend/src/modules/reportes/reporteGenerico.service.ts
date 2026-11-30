import excelPkg from "exceljs";
const { Workbook } = excelPkg;
import PDFDocument from "pdfkit";
import {
  COLORES_REPORTE,
  TONOS,
  argb,
} from "../../lib/reporte-theme.js";
import {
  moneda,
  numero,
  porcentaje,
} from "./reporte-formato.js";
import type {
  ColumnaReporte,
  FormatoColumna,
  KpiReporte,
} from "./reporte-catalogo.js";

const PRIMARY = COLORES_REPORTE.primary;
/**
 * Colores ARGB (`FFRRGGBB`) — solo para ExcelJS.
 * pdfkit usa hex RGB (`#RRGGBB`): usar un ARGB con `doc.fillColor()` hace que
 * pdfkit ignore el color y reutilice el último vigente (suele salir negro).
 */
const PRIMARY_ARG = argb(PRIMARY);
const PRIMARY_SUAVE_ARG = argb(COLORES_REPORTE.primarySuave);
const TEXTO_ARG = argb(COLORES_REPORTE.ink);
const MUTED_ARG = argb(COLORES_REPORTE.muted);
const BORDER_ARG = argb(COLORES_REPORTE.border);
const FONDO_ARG = argb(COLORES_REPORTE.background);

/** Colores hex RGB — usar estos con pdfkit. */
const INK = COLORES_REPORTE.ink;
const MUTED = COLORES_REPORTE.muted;
const BORDER = COLORES_REPORTE.border;
const FONDO = COLORES_REPORTE.background;

const MARGEN = 40;
const FOOTER_HEIGHT = 30; // espacio reservado para footer
const ROW_HEIGHT = 22;
const HEADER_ROW_HEIGHT = 26;

function aNumero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

/** Formatea un valor para mostrarlo en PDF, CSV o Excel. */
export function formatearValorReporte(
  valor: unknown,
  formato?: FormatoColumna,
): string {
  if (valor === null || valor === undefined || valor === "") return "—";

  switch (formato) {
    case "moneda":
      return moneda(aNumero(valor));
    case "porcentaje":
      return porcentaje(aNumero(valor));
    case "entero":
      return numero(aNumero(valor));
    case "decimal":
      return numero(aNumero(valor), 1);
    default:
      return String(valor);
  }
}

/** Valor numérico o texto que Excel puede ordenar y sumar. */
function valorExcel(
  valor: unknown,
  formato?: FormatoColumna,
): string | number {
  if (valor === null || valor === undefined || valor === "") return "";
  if (!formato || formato === "texto") return String(valor);
  return aNumero(valor);
}

/** Formato numérico nativo de Excel según el tipo de columna. */
function formatoExcel(formato?: FormatoColumna): string {
  switch (formato) {
    case "moneda":
      return '"S/ " #,##0.00';
    case "porcentaje":
      return '0.0"%"';
    case "entero":
      return "#,##0";
    case "decimal":
      return "#,##0.0";
    default:
      return "General";
  }
}

/** Dibuja header en la posición actual. */
function dibujarHeader(
  doc: PDFKit.PDFDocument,
  opciones: {
    titulo: string;
    subtitulo: string;
    periodo: string;
    generadoPor: string;
    generadoEn: string;
    filtrosTexto?: string;
    contentWidth: number;
  },
): number {
  const { titulo, subtitulo, periodo, generadoPor, generadoEn, filtrosTexto, contentWidth } = opciones;
  let y = MARGEN;

  // Badge DYD
  doc.fillColor(PRIMARY).rect(MARGEN, y, 60, 20).fill();
  doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(12).text("DYD", MARGEN, y + 4, { width: 60, align: "center" });

  // Título y subtítulo
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(13).text(titulo, MARGEN + 70, y, { width: contentWidth - 70 });
  y += 20;
  doc.fillColor(MUTED).font("Helvetica").fontSize(8).text(subtitulo, MARGEN + 70, y, { width: contentWidth - 70 });
  y += 14;

  // Metadatos
  doc.fillColor(MUTED).font("Helvetica").fontSize(7.5)
    .text(`Período: ${periodo}   |   Generado por: ${generadoPor}   |   ${generadoEn}`, MARGEN, y, { width: contentWidth });
  y += 12;

  if (filtrosTexto) {
    doc.fillColor(MUTED).font("Helvetica-Oblique").fontSize(7)
      .text(filtrosTexto, MARGEN, y, { width: contentWidth });
    y += 10;
  }

  // Línea divisoria
  doc.strokeColor(PRIMARY).lineWidth(1).moveTo(MARGEN, y).lineTo(MARGEN + contentWidth, y).stroke();
  y += 10;

  return y;
}

/** Dibuja footer simple. */
function dibujarFooter(
  doc: PDFKit.PDFDocument,
  opciones: { pageNumber: number; contentWidth: number; pageHeight: number },
): void {
  const { pageNumber, contentWidth, pageHeight } = opciones;
  const y = pageHeight - MARGEN;

  doc.fillColor(MUTED).font("Helvetica").fontSize(7);
  doc.text("Reporte confidencial — Sistema de Gestión DYD", MARGEN, y, { width: contentWidth / 2 });
  doc.text(`Página ${pageNumber}`, MARGEN + contentWidth / 2, y, { width: contentWidth / 2, align: "right" });
}

/** Dibuja tarjetas KPI en grilla de 4 columnas. */
function dibujarKpis(
  doc: PDFKit.PDFDocument,
  kpis: KpiReporte[],
  startY: number,
  contentWidth: number,
): number {
  const cardWidth = (contentWidth - 24) / 4;
  const cardHeight = 50;
  const gap = 8;
  let y = startY;

  for (let i = 0; i < kpis.length; i += 4) {
    const grupo = kpis.slice(i, i + 4);
    let x = MARGEN;

    for (const kpi of grupo) {
      const paleta = TONOS[kpi.tono ?? "primary"];

      // Fondo
      doc.fillColor(paleta.fondo).roundedRect(x, y, cardWidth, cardHeight, 6).fill();

      // Etiqueta
      doc.fillColor(paleta.texto).font("Helvetica-Bold").fontSize(7.5)
        .text(kpi.etiqueta, x + 8, y + 8, { width: cardWidth - 16, align: "left" });

      // Valor
      doc.fillColor(paleta.texto).font("Helvetica-Bold").fontSize(14)
        .text(kpi.valor, x + 8, y + 20, { width: cardWidth - 16, align: "left" });

      // Subtexto
      if (kpi.subtexto) {
        doc.fillColor(MUTED).font("Helvetica").fontSize(6.5)
          .text(kpi.subtexto, x + 8, y + 36, { width: cardWidth - 16, align: "left" });
      }

      x += cardWidth + gap;
    }

    y += cardHeight + 12;
  }

  return y;
}

/** Dibuja tabla con paginación manual. */
function dibujarTabla(
  doc: PDFKit.PDFDocument,
  filas: Record<string, unknown>[],
  columnas: ColumnaReporte[],
  startY: number,
  contentWidth: number,
  pageHeight: number,
): number {
  if (filas.length === 0 || columnas.length === 0) return startY;

  // Calcular anchos
  const pesos = columnas.map((c) => c.ancho ?? 1);
  const totalPeso = pesos.reduce((a, b) => a + b, 0) || 1;
  let widths = pesos.map((p) => Math.floor((contentWidth * p) / totalPeso));
  const usado = widths.reduce((a, b) => a + b, 0);
  widths[widths.length - 1] += contentWidth - usado;

  let y = startY;
  const maxY = pageHeight - MARGEN - FOOTER_HEIGHT;

  const drawHeaderRow = (yPos: number) => {
    let x = MARGEN;
    doc.fillColor(PRIMARY).rect(MARGEN, yPos, contentWidth, HEADER_ROW_HEIGHT).fill();
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(8);
    columnas.forEach((col, i) => {
      const w = Math.max(10, widths[i] - 6);
      doc.text(col.label, x + 3, yPos + 6, { width: w, align: "center" });
      x += widths[i];
    });
    return yPos + HEADER_ROW_HEIGHT;
  };

  // Primera página: header de tabla
  y = drawHeaderRow(y);

  // Filas
  filas.forEach((fila, rowIndex) => {
    // Check si cabe la fila + posible header en nueva página
    if (y + ROW_HEIGHT > maxY) {
      doc.addPage();
      y = MARGEN;
      y = drawHeaderRow(y);
    }

    // Fondo zebra
    if (rowIndex % 2 === 0) {
      doc.fillColor(FONDO).rect(MARGEN, y, contentWidth, ROW_HEIGHT).fill();
    }

    let x = MARGEN;
    doc.fillColor(INK).font("Helvetica").fontSize(8);
    columnas.forEach((col, i) => {
      const valor = formatearValorReporte(fila[col.key], col.formato);
      const align = col.align ?? (col.formato ? "right" : "left");
      const w = Math.max(10, widths[i] - 6);
      doc.text(valor, x + 3, y + 5, { width: w, align });
      if (i < columnas.length - 1) {
        doc.strokeColor(BORDER).lineWidth(0.5).moveTo(x + widths[i], y).lineTo(x + widths[i], y + ROW_HEIGHT).stroke();
      }
      x += widths[i];
    });

    doc.strokeColor(BORDER).lineWidth(0.5).moveTo(MARGEN, y + ROW_HEIGHT).lineTo(MARGEN + contentWidth, y + ROW_HEIGHT).stroke();
    y += ROW_HEIGHT;
  });

  // Fila TOTAL
  const columnasTotales = columnas.filter((c) => c.total);
  if (columnasTotales.length > 0) {
    if (y + ROW_HEIGHT > maxY) {
      doc.addPage();
      y = MARGEN;
      y = drawHeaderRow(y);
    }

    doc.fillColor(COLORES_REPORTE.primarySuave).rect(MARGEN, y, contentWidth, ROW_HEIGHT).fill();
    let x = MARGEN;
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(8);
    columnas.forEach((col, i) => {
      let valor = "";
      if (i === 0) valor = "TOTAL";
      else if (col.total) {
        const suma = filas.reduce((acc, f) => acc + aNumero(f[col.key]), 0);
        valor = formatearValorReporte(suma, col.formato);
      }
      const align = col.align ?? (col.formato ? "right" : "left");
      const w = Math.max(10, widths[i] - 6);
      doc.text(valor, x + 3, y + 5, { width: w, align });
      if (i < columnas.length - 1) {
        doc.strokeColor(BORDER).lineWidth(0.5).moveTo(x + widths[i], y).lineTo(x + widths[i], y + ROW_HEIGHT).stroke();
      }
      x += widths[i];
    });
    doc.strokeColor(BORDER).lineWidth(0.5).moveTo(MARGEN, y + ROW_HEIGHT).lineTo(MARGEN + contentWidth, y + ROW_HEIGHT).stroke();
    y += ROW_HEIGHT;
  }

  return y + 12;
}

/**
 * Genera XLSX con tema profesional para cualquier reporte genérico.
 * Usa las columnas del catálogo para mostrar encabezados en español,
 * formatos numéricos reales y una fila TOTAL cuando corresponda.
 */
export async function generarExcelGenerico({
  titulo,
  subtitulo,
  periodo,
  generadoPor,
  generadoEn,
  filas,
  columnas,
}: {
  titulo: string;
  subtitulo: string;
  periodo: string;
  generadoPor: string;
  generadoEn: string;
  filas: Record<string, unknown>[];
  columnas: ColumnaReporte[];
}): Promise<Buffer> {
  const wb = new Workbook();
  wb.creator = "Sistema DYD";
  wb.lastModifiedBy = generadoPor;
  wb.created = new Date();
  wb.modified = new Date();

  const ws = wb.addWorksheet("Reporte");
  let fila = 1;

  ws.mergeCells(fila, 1, fila, 4);
  const logo = ws.getRow(fila).getCell(1);
  logo.value = "DYD";
  logo.font = { bold: true, size: 16, color: { argb: TEXTO_ARG } };
  logo.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PRIMARY_ARG } };
  logo.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(fila).height = 30;
  fila++;

  ws.mergeCells(fila, 1, fila, columnas.length || 4);
  const t = ws.getRow(fila).getCell(1);
  t.value = titulo;
  t.font = { bold: true, size: 13, color: { argb: TEXTO_ARG } };
  t.alignment = { horizontal: "left", vertical: "middle" };
  fila++;

  ws.mergeCells(fila, 1, fila, columnas.length || 4);
  const s = ws.getRow(fila).getCell(1);
  s.value = subtitulo;
  s.font = { size: 9, italic: true, color: { argb: MUTED_ARG } };
  s.alignment = { horizontal: "left", vertical: "middle" };
  fila++;

  ws.mergeCells(fila, 1, fila, columnas.length || 4);
  const e = ws.getRow(fila).getCell(1);
  e.value = `Generado por: ${generadoPor}   |   ${generadoEn}   |   Período: ${periodo}`;
  e.font = { size: 9, italic: true, color: { argb: MUTED_ARG } };
  e.alignment = { horizontal: "left", vertical: "middle" };
  fila++;

  if (filas.length === 0 || columnas.length === 0) {
    ws.mergeCells(fila, 1, fila, columnas.length || 4);
    const vacio = ws.getRow(fila).getCell(1);
    vacio.value = "Sin datos para el período seleccionado.";
    vacio.font = { size: 10, italic: true, color: { argb: MUTED_ARG } };
    vacio.alignment = { horizontal: "center", vertical: "middle" };
  } else {
    ws.addRow(columnas.map((c) => c.label));
    const hRow = ws.getRow(fila);
    for (let c = 1; c <= columnas.length; c++) {
      const celda = hRow.getCell(c);
      celda.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 9 };
      celda.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PRIMARY_ARG } };
      celda.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      celda.border = {
        top: { style: "thin", color: { argb: BORDER_ARG } },
        bottom: { style: "thin", color: { argb: BORDER_ARG } },
        left: { style: "thin", color: { argb: BORDER_ARG } },
        right: { style: "thin", color: { argb: BORDER_ARG } },
      };
    }
    hRow.height = 24;
    fila++;

    const primeraFilaDatos = fila;
    for (const row of filas) {
      ws.addRow(columnas.map((c) => valorExcel(row[c.key], c.formato)));
      const r = ws.getRow(fila);
      columnas.forEach((c, i) => {
        const celda = r.getCell(i + 1);
        celda.numFmt = formatoExcel(c.formato);
        celda.alignment = {
          horizontal: c.align ?? (c.formato ? "right" : "left"),
          vertical: "middle",
          wrapText: true,
        };
        celda.border = {
          top: { style: "thin", color: { argb: BORDER_ARG } },
          bottom: { style: "thin", color: { argb: BORDER_ARG } },
          left: { style: "thin", color: { argb: BORDER_ARG } },
          right: { style: "thin", color: { argb: BORDER_ARG } },
        };
        const numeroFila = Number(celda.row);
        if (Number.isFinite(numeroFila) && numeroFila % 2 === 0) {
          celda.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FONDO_ARG } };
        }
      });
      fila++;
    }

    const ultimaDatos = fila - 1;
    const columnasTotales = columnas.filter((c) => c.total);
    if (columnasTotales.length > 0) {
      const totales = columnas.map((c, i) => {
        if (i === 0) return "TOTAL";
        if (!c.total) return "";
        const suma = filas.reduce((acc, f) => acc + aNumero(f[c.key]), 0);
        return valorExcel(suma, c.formato);
      });
      ws.addRow(totales);
      const r = ws.getRow(fila);
      columnas.forEach((c, i) => {
        const celda = r.getCell(i + 1);
        celda.font = { bold: true, color: { argb: TEXTO_ARG }, size: 9 };
        celda.numFmt = formatoExcel(c.formato);
        celda.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PRIMARY_SUAVE_ARG } };
        celda.alignment = {
          horizontal: c.align ?? (c.formato ? "right" : "left"),
          vertical: "middle",
        };
        celda.border = {
          top: { style: "thin", color: { argb: BORDER_ARG } },
          bottom: { style: "thin", color: { argb: BORDER_ARG } },
          left: { style: "thin", color: { argb: BORDER_ARG } },
          right: { style: "thin", color: { argb: BORDER_ARG } },
        };
      });
      fila++;
    }

    ws.autoFilter = {
      from: { row: primeraFilaDatos - 1, column: 1 },
      to: { row: ultimaDatos, column: columnas.length },
    };
  }

  const muchasColumnas = (columnas.length ?? 0) > 4;
  ws.pageSetup = {
    orientation: muchasColumnas ? "landscape" : "portrait",
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };
  ws.headerFooter.oddFooter = "&CPágina &P de &N";

  const pesos = columnas.map((c) => c.ancho ?? 1);
  const totalPeso = pesos.reduce((a, b) => a + b, 0) || 1;
  const anchos = pesos.length > 0
    ? pesos.map((p) => Math.max(10, Math.min(48, Math.round((120 * p) / totalPeso))))
    : [20, 20, 20];

  anchos.forEach((ancho, i) => { ws.getColumn(i + 1).width = ancho; });

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Genera PDF con pdfkit (sin dependencia de fuentes VFS).
 * Header repetido en cada página, tabla fluida, totales, footer con páginas.
 */
export async function generarPdfGenerico({
  titulo,
  subtitulo,
  periodo,
  generadoPor,
  generadoEn,
  filas,
  columnas,
  orientacion = "portrait",
  kpis,
  filtrosTexto,
}: {
  titulo: string;
  subtitulo: string;
  periodo: string;
  generadoPor: string;
  generadoEn: string;
  filas: Record<string, unknown>[];
  columnas: ColumnaReporte[];
  orientacion?: "portrait" | "landscape";
  kpis?: KpiReporte[];
  filtrosTexto?: string;
}): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    layout: orientacion,
    margins: { top: MARGEN, bottom: MARGEN, left: MARGEN, right: MARGEN },
    info: { Title: titulo, Author: generadoPor, Subject: subtitulo, Creator: "Sistema DYD" },
  });

  const buffers: Buffer[] = [];
  doc.on("data", (chunk) => buffers.push(chunk));

  const contentWidth = doc.page.width - MARGEN * 2;
  const pageHeight = doc.page.height;
  let pageNumber = 1;

  let y = MARGEN;

  // Header primera página
  y = dibujarHeader(doc, { titulo, subtitulo, periodo, generadoPor, generadoEn, filtrosTexto, contentWidth });

  // KPIs
  if (kpis && kpis.length > 0) {
    // Check espacio para KPIs (mínimo 70px)
    if (y + 70 > pageHeight - MARGEN - FOOTER_HEIGHT) {
      dibujarFooter(doc, { pageNumber, contentWidth, pageHeight });
      doc.addPage();
      pageNumber++;
      y = MARGEN;
      y = dibujarHeader(doc, { titulo, subtitulo, periodo, generadoPor, generadoEn, filtrosTexto, contentWidth });
    }
    y = dibujarKpis(doc, kpis, y, contentWidth);
  }

  // Tabla
  y = dibujarTabla(doc, filas, columnas, y, contentWidth, pageHeight);

  // Footer última página
  dibujarFooter(doc, { pageNumber, contentWidth, pageHeight });

  doc.end();

  return new Promise((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.on("error", reject);
  });
}

/** CSV legible usando las etiquetas, formatos y totales del catálogo. */
export function aCSVConColumnas(
  filas: Record<string, unknown>[],
  columnas: Array<{ key: string; label: string; formato?: FormatoColumna; total?: boolean }>,
): string {
  function escapar(valor: string): string {
    return valor.includes(",") || valor.includes('"') || valor.includes("\n")
      ? `"${valor.replace(/"/g, '""')}"`
      : valor;
  }

  const lineas: string[][] = [columnas.map((c) => c.label)];

  for (const fila of filas) {
    lineas.push(columnas.map((c) => formatearValorReporte(fila[c.key], c.formato)));
  }

  if (columnas.some((c) => c.total)) {
    lineas.push(columnas.map((c, i) => {
      if (i === 0) return "TOTAL";
      if (!c.total) return "";
      const suma = filas.reduce((acc, f) => acc + aNumero(f[c.key]), 0);
      return formatearValorReporte(suma, c.formato);
    }));
  }

  return lineas.map((l) => l.map(escapar).join(",")).join("\n");
}