/**
 * Seed de datos de demostración para el sistema DYD.
 *
 * Genera 24 meses de historia y actividad reciente sobre las 15 tablas del
 * schema. Es idempotente: limpia las tablas en orden inverso de dependencias y
 * vuelve a insertar todo. Los datos son deterministas salvo el ancla temporal,
 * que es el día de ejecución en America/Lima.
 *
 * Uso:
 *   npm run db:seed:data
 */

import { createHash } from "node:crypto";
import { prisma } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/passwords.js";
import { calcularPrioridad } from "../src/lib/prioridad.js";
import { aFecha } from "../src/lib/fechas.js";
import type {
  EstadoGeneral,
  EstadoMaquina,
  EstadoOrden,
  EstadoSolicitud,
  Prisma,
  Prioridad,
  TipoItem,
  TipoMovimiento,
  TipoServicio,
} from "@prisma/client";

// ---------------------------------------------------------------------------
// Constantes y utilidades
// ---------------------------------------------------------------------------

const ZONA = "America/Lima";
const OFFSET_LIMA = 5; // Perú es UTC-5 todo el año.
const SEMILLA = 0xd1d2026;

const ALFABETO_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function uuid(...partes: Array<string | number>): string {
  const clave = partes.join(":");
  const h = createHash("sha256").update(`dyd-seed:${clave}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function crearRng(semilla: number) {
  let a = semilla >>> 0;

  const siguiente = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    siguiente,
    entero(min: number, max: number): number {
      return Math.floor(siguiente() * (max - min + 1)) + min;
    },
    elegir<T>(lista: readonly T[]): T {
      return lista[Math.floor(siguiente() * lista.length)]!;
    },
    prob(p: number): boolean {
      return siguiente() < p;
    },
    barajar<T>(lista: readonly T[]): T[] {
      const copia = [...lista];
      for (let i = copia.length - 1; i > 0; i--) {
        const j = Math.floor(siguiente() * (i + 1));
        [copia[i], copia[j]] = [copia[j]!, copia[i]!];
      }
      return copia;
    },
  };
}

const rng = crearRng(SEMILLA);

function dinero(centavos: number): string {
  return (centavos / 100).toFixed(2);
}

function horasTxt(decimas: number): string {
  return (decimas / 10).toFixed(1);
}

function fechaLima(anio: number, mes: number, dia: number, hora = 0, minuto = 0): Date {
  return new Date(Date.UTC(anio, mes - 1, dia, hora + OFFSET_LIMA, minuto));
}

function textoFecha(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

function hoyLima(): Date {
  const texto = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(new Date());
  return aFecha(texto);
}

const HOY = hoyLima();
// Ningún evento del seed puede quedar en el futuro.
const AHORA = new Date();

function sumarDias(fecha: Date, dias: number): Date {
  const resultado = new Date(fecha.getTime());
  resultado.setUTCDate(resultado.getUTCDate() + dias);
  return resultado;
}

function sumarMeses(fecha: Date, meses: number): Date {
  const resultado = new Date(fecha.getTime());
  const dia = resultado.getUTCDate();
  resultado.setUTCDate(1);
  resultado.setUTCMonth(resultado.getUTCMonth() + meses);
  const ultimoDia = new Date(
    Date.UTC(resultado.getUTCFullYear(), resultado.getUTCMonth() + 1, 0),
  ).getUTCDate();
  resultado.setUTCDate(Math.min(dia, ultimoDia));
  return resultado;
}

function timestampLima(dia: Date, hora: number, minuto: number): Date {
  return fechaLima(dia.getUTCFullYear(), dia.getUTCMonth() + 1, dia.getUTCDate(), hora, minuto);
}

function timestampEnDia(dia: Date, dias: number, hora: number, minuto: number): Date {
  return timestampLima(sumarDias(dia, dias), hora, minuto);
}

function minFecha(a: Date, b: Date): Date {
  return a.getTime() < b.getTime() ? a : b;
}

function maxFecha(a: Date, b: Date): Date {
  return a.getTime() > b.getTime() ? a : b;
}

function fechaEnMesOffset(offset: number): Date {
  const base = sumarMeses(HOY, offset);
  const anio = base.getUTCFullYear();
  const mes = base.getUTCMonth() + 1;
  const dia = rng.entero(1, 28);
  return aFecha(`${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`);
}

function rucPeruano(base10: string): string {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = base10
    .split("")
    .reduce((total, digito, indice) => total + Number(digito) * pesos[indice]!, 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 10 ? 0 : resto === 11 ? 1 : resto;
  return `${base10}${verificador}`;
}

function slug(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 24);
}

function crearCodigosMaterial(cantidad: number): string[] {
  const usados = new Set<string>();
  const codigos: string[] = [];

  for (let i = 0; i < cantidad; i++) {
    let intento = 0;
    let codigo = "";

    do {
      const h = createHash("sha256").update(`material:${i}:${intento}`).digest();
      codigo = Array.from(
        { length: 6 },
        (_, j) => ALFABETO_CODIGO[h[j]! % ALFABETO_CODIGO.length]!,
      ).join("");
      intento++;
    } while (usados.has(codigo));

    usados.add(codigo);
    codigos.push(codigo);
  }

  return codigos;
}

// ---------------------------------------------------------------------------
// Tipos del plan (datos ya calculados, listos para insertar)
// ---------------------------------------------------------------------------

interface PlanUsuario {
  id_usuario: string;
  nombres: string;
  apellidos: string;
  email: string;
  password_hash: string;
  rol: "ADMINISTRADOR" | "TECNICO";
  activo: boolean;
  creado_en: Date;
  actualizado_en: Date;
}

interface PlanCliente {
  id_cliente: string;
  razon_social: string;
  ruc_dni: string;
  contacto: string;
  telefono: string;
  email: string;
  direccion: string;
  activo: boolean;
  creado_en: Date;
  actualizado_en: Date;
}

interface PlanProveedor {
  id_proveedor: string;
  razon_social: string;
  ruc: string;
  contacto: string;
  telefono: string;
  email: string;
  direccion: string;
  activo: boolean;
  creado_en: Date;
  actualizado_en: Date;
}

interface PlanMaterial {
  id_material: string;
  codigo: string;
  nombre: string;
  unidad: string;
  stock_actual: string;
  stock_minimo: string;
  precio_unitario: string;
  id_proveedor: string | null;
  activo: boolean;
  creado_en: Date;
  actualizado_en: Date;
  precioCentavos: number;
  stockInicial: number;
  stockFinal: number;
}

interface PlanMaquina {
  id_maquina: string;
  id_cliente: string | null;
  codigo: string;
  nombre: string;
  tipo: string;
  marca: string;
  modelo: string;
  nro_serie: string;
  es_propia: boolean;
  horas_uso: string;
  estado: EstadoMaquina;
  creado_en: Date;
  actualizado_en: Date;
  baseHorasDecimas: number;
  fallas: string[];
  preventivos: string[];
}

interface PlanRegistroUso {
  id_registro_uso: string;
  id_maquina: string;
  id_usuario_registrado: string;
  horas: string;
  fecha: Date;
  creado_en: Date;
  horasDecimas: number;
}

interface PlanProgramacion {
  id_programacion: string;
  id_maquina: string;
  descripcion: string;
  frecuencia_horas: number | null;
  frecuencia_dias: number | null;
  dias_aviso: number;
  horas_aviso: string;
  horas_ultimo_mant: string | null;
  fecha_ultimo_mant: Date | null;
  proximo_mant: Date | null;
  activo: boolean;
  creado_en: Date;
  actualizado_en: Date;
}

interface PlanDiagnostico {
  id_diagnostico: string;
  id_solicitud: string;
  id_maquina: string;
  id_tecnico: string;
  estado_general: EstadoGeneral;
  fallas_detectadas: string;
  observaciones: string;
  recomendaciones: string;
  fecha: Date;
  actualizado_en: Date;
}

interface PlanDetalle {
  id_detalle: string;
  id_cotizacion: string;
  tipo: TipoItem;
  descripcion: string;
  id_material: string | null;
  cantidad: string;
  precio_unitario: string;
}

interface PlanCotizacion {
  id_cotizacion: string;
  codigo: string;
  id_solicitud: string;
  id_usuario: string;
  total: string;
  observaciones: string | null;
  fecha: Date;
  actualizado_en: Date;
  detalles: PlanDetalle[];
}

interface PlanOrdenMaterial {
  id_orden_material: string;
  id_orden_trabajo: string;
  id_material: string;
  cantidad: string;
  precio_unitario: string;
}

interface PlanOrden {
  id_orden_trabajo: string;
  codigo: string;
  id_solicitud: string;
  id_diagnostico: string;
  id_tecnico: string;
  estado: EstadoOrden;
  trabajo_realizado: string | null;
  monto: string | null;
  fecha_inicio: Date | null;
  fecha_fin: Date | null;
  creado_en: Date;
  actualizado_en: Date;
  materiales: PlanOrdenMaterial[];
}

interface PlanSolicitud {
  id_solicitud: string;
  codigo: string;
  id_cliente: string | null;
  id_maquina: string;
  id_usuario_registrado: string;
  id_programacion: string | null;
  tipo_servicio: TipoServicio;
  descripcion: string;
  prioridad: Prioridad;
  estado: EstadoSolicitud;
  fecha_recepcion: Date;
  actualizado_en: Date;
  diagnostico: PlanDiagnostico | null;
  cotizaciones: PlanCotizacion[];
  orden: PlanOrden | null;
}

interface PlanMovimiento {
  id_movimiento: string;
  id_material: string;
  id_usuario: string;
  id_orden_trabajo: string | null;
  tipo: TipoMovimiento;
  cantidad: string;
  motivo: string;
  fecha: Date;
}

interface PlanAdjunto {
  id_adjunto: string;
  id_diagnostico: string | null;
  id_orden_trabajo: string | null;
  nombre_original: string;
  clave_almacenamiento: string;
  tipo_mime: string;
  tamano_bytes: number;
  id_usuario_subio: string;
  subido_en: Date;
}

interface PlanAlerta {
  id_alerta: string;
  id_programacion: string;
  proximo_mant: Date;
  destinatario: "INTERNO";
  nivel: "PROXIMO" | "VENCIDO";
  enviada_en: Date;
}

// ---------------------------------------------------------------------------
// Catálogos
// ---------------------------------------------------------------------------

const PROVEEDORES_BASE: Array<[string, string, string, string]> = [
  ["Suministros Industriales del Perú S.A.C.", "20512345678", "María López", "ventas@suministrosindustrial.pe"],
  ["Repuestos y Lubricantes Andinos E.I.R.L.", "20487654321", "Carlos Quispe", "contacto@repuestosandinos.pe"],
  ["Filtros y Rodamientos Lima S.A.", "20601234567", "Ana Torres", "ventas@filtroslima.pe"],
  ["Distribuidora Técnica del Sur S.R.L.", "20399887766", "Jorge Ramírez", "compras@dtsur.pe"],
];

const MATERIALES_BASE: Array<[string, string, number, number]> = [
  ["Filtro de aceite Atlas Copco", "unidad", 8500, 120],
  ["Filtro de aire Kaeser", "unidad", 12000, 90],
  ["Filtro de combustible CAT", "unidad", 9550, 80],
  ["Filtro hidráulico Bosch", "unidad", 14500, 60],
  ["Filtro separador agua-aceite", "unidad", 21000, 40],
  ["Aceite hidráulico ISO 46", "litro", 3250, 240],
  ["Aceite de motor 15W-40", "litro", 2800, 300],
  ["Aceite de transmisión 80W-90", "litro", 3400, 180],
  ["Grasa industrial EP2", "kg", 2200, 150],
  ["Refrigerante concentrado", "litro", 1850, 120],
  ["Rodamiento SKF 6205", "unidad", 4500, 70],
  ["Rodamiento SKF 6308", "unidad", 7800, 50],
  ["Rodamiento NTN 6206", "unidad", 5200, 60],
  ["Rodamiento de rodillos 30206", "unidad", 9600, 35],
  ["Correa trapezoidal A-42", "unidad", 3800, 90],
  ["Correa trapezoidal B-58", "unidad", 5200, 70],
  ["Correa dentada HTD 8M", "unidad", 14500, 40],
  ["Cadena de transmisión 08B", "metro", 2600, 100],
  ["Piñón 08B 18 dientes", "unidad", 6400, 45],
  ["Manguera hidráulica 1/2\"", "metro", 4200, 120],
  ["Manguera hidráulica 3/4\"", "metro", 5800, 90],
  ["Conector hidráulico JIC 1/2", "unidad", 3500, 80],
  ["Abrazadera metálica 1/2", "unidad", 650, 200],
  ["Sello mecánico 25 mm", "unidad", 18500, 30],
  ["Retén de aceite 40x62x10", "unidad", 2800, 80],
  ["Empaque de culata", "unidad", 22000, 20],
  ["Junta tórica NBR 50 mm", "unidad", 800, 250],
  ["Válvula de alivio 1/2", "unidad", 31000, 25],
  ["Válvula solenoide 24V", "unidad", 48000, 18],
  ["Válvula de bola 1\"", "unidad", 12500, 30],
  ["Bomba de agua centrífuga 1 HP", "unidad", 98000, 12],
  ["Bomba de engranajes 10 cc", "unidad", 125000, 8],
  ["Motor eléctrico 2 HP", "unidad", 185000, 10],
  ["Motor eléctrico 5 HP", "unidad", 320000, 6],
  ["Contactor 25A", "unidad", 14500, 40],
  ["Relé térmico 18-25A", "unidad", 16500, 35],
  ["Guardamotor 10-16A", "unidad", 19000, 30],
  ["Fusible NH 63A", "unidad", 4200, 90],
  ["Cable THW 12 AWG", "metro", 950, 300],
  ["Cable THW 8 AWG", "metro", 1800, 200],
  ["Terminal ojo 8 AWG", "unidad", 450, 400],
  ["Cinta aislante 3M", "unidad", 1200, 150],
  ["Electrodo E6013 1/8", "kg", 2800, 100],
  ["Electrodo E7018 1/8", "kg", 3600, 80],
  ["Alambre mig 0.9 mm", "kg", 4200, 70],
  ["Disco de corte 7\"", "unidad", 1500, 120],
  ["Disco de desbaste 7\"", "unidad", 2200, 100],
  ["Broca HSS 10 mm", "unidad", 3200, 80],
  ["Broca HSS 12 mm", "unidad", 4500, 60],
  ["Macho de roscar M10", "unidad", 5800, 45],
  ["Lima plana 10\"", "unidad", 2800, 70],
  ["Llave Allen 8 mm", "unidad", 1800, 90],
  ["Juego de llaves mixtas 8-24", "juego", 38000, 20],
  ["Torquímetro 1/2\" 20-200 Nm", "unidad", 125000, 6],
  ["Manómetro 0-300 PSI", "unidad", 9500, 40],
  ["Termómetro infrarrojo", "unidad", 42000, 15],
  ["Pinza amperimétrica", "unidad", 68000, 12],
  ["Multímetro digital", "unidad", 54000, 14],
  ["Megóhmetro 1000V", "unidad", 185000, 5],
  ["Guantes de nitrilo", "caja", 6500, 80],
  ["Guantes de cuero", "unidad", 2800, 120],
  ["Lentes de seguridad", "unidad", 1800, 150],
  ["Tapones auditivos", "caja", 4500, 60],
  ["Respirador media cara", "unidad", 18500, 30],
  ["Casco de seguridad", "unidad", 5500, 70],
  ["Chaleco reflectivo", "unidad", 3800, 80],
  ["Botas de seguridad", "unidad", 18000, 40],
  ["Trapos industriales", "kg", 1200, 100],
  ["Limpiador desengrasante", "litro", 2400, 90],
  ["Solvente dieléctrico", "litro", 3800, 70],
  ["Pintura anticorrosiva", "galón", 9500, 35],
  ["Esmalte industrial", "galón", 11000, 30],
  ["Thinner acrílico", "litro", 1800, 80],
  ["Silicona industrial", "unidad", 2200, 100],
  ["Pegamento epóxico", "unidad", 4800, 50],
  ["Cinta teflón", "unidad", 600, 200],
  ["Tornillo hexagonal M10x40", "unidad", 250, 500],
  ["Tuerca M10", "unidad", 120, 600],
  ["Arandela plana M10", "unidad", 80, 800],
  ["Pasador de seguridad 6 mm", "unidad", 350, 300],
];

interface ClienteBase {
  razon: string;
  contacto: string;
  telefono: string;
  email: string;
  direccion: string;
  tipo: "empresa" | "persona";
}

const CLIENTES_BASE: ClienteBase[] = [
  { razon: "Servicios Industriales Andinos S.A.C.", contacto: "Marco Antonio Salinas", telefono: "+51 987 654 321", email: "contacto@siandinos.pe", direccion: "Av. Javier Prado Este 2450, San Isidro, Lima", tipo: "empresa" },
  { razon: "Metalúrgica San Martín S.R.L.", contacto: "Rosa Elena Campos", telefono: "+51 986 741 220", email: "ventas@metalsanmartin.pe", direccion: "Av. Argentina 1780, Callao", tipo: "empresa" },
  { razon: "Constructora Los Andes S.A.", contacto: "Diego Fernández Rojas", telefono: "+51 975 320 118", email: "proyectos@losandes.pe", direccion: "Calle Los Sauces 345, Surco, Lima", tipo: "empresa" },
  { razon: "Agroindustrias del Norte S.A.C.", contacto: "Lucía Ramírez Paz", telefono: "+51 964 512 870", email: "operaciones@agronorte.pe", direccion: "Carretera Panamericana Norte Km 780, Trujillo", tipo: "empresa" },
  { razon: "Textiles Lima Express S.A.C.", contacto: "Jorge Salazar Vega", telefono: "+51 953 208 664", email: "contacto@textilima.pe", direccion: "Av. Aviación 2890, San Borja, Lima", tipo: "empresa" },
  { razon: "Minera Cerro Verde Contratistas S.A.C.", contacto: "Patricia Núñez Castro", telefono: "+51 942 118 507", email: "compras@cvcontratistas.pe", direccion: "Av. Alfonso Ugarte 120, Arequipa", tipo: "empresa" },
  { razon: "Transportes El Sol S.A.", contacto: "Ricardo Mendoza León", telefono: "+51 931 507 442", email: "logistica@transporteselsol.pe", direccion: "Av. Grau 560, Piura", tipo: "empresa" },
  { razon: "Alimentos del Pacífico S.A.C.", contacto: "Carmen Rosa Villalobos", telefono: "+51 920 664 135", email: "planta@alimentosdelpacifico.pe", direccion: "Av. Los Frutales 890, Ate, Lima", tipo: "empresa" },
  { razon: "Plásticos Trujillo S.R.L.", contacto: "Héctor Valdivia Torres", telefono: "+51 919 330 776", email: "produccion@plasticostrujillo.pe", direccion: "Av. Industrial 245, Trujillo", tipo: "empresa" },
  { razon: "Cementos del Sur S.A.", contacto: "Verónica Cáceres Loayza", telefono: "+51 908 442 119", email: "mantenimiento@cementosdelsur.pe", direccion: "Carretera Arequipa-Puno Km 32, Arequipa", tipo: "empresa" },
  { razon: "Maquinarias Arequipa S.A.C.", contacto: "Fernando Zegarra Ruiz", telefono: "+51 997 118 640", email: "servicio@maqarequipa.pe", direccion: "Av. Jesús 410, Arequipa", tipo: "empresa" },
  { razon: "Imprenta Gráfica Nacional S.A.C.", contacto: "Silvia Paredes Ortiz", telefono: "+51 986 220 517", email: "taller@graficanacional.pe", direccion: "Jr. Puno 780, Lima", tipo: "empresa" },
  { razon: "Frigorífico Callao S.A.", contacto: "Alberto Chávez Mori", telefono: "+51 975 664 208", email: "operaciones@frigorificocallao.pe", direccion: "Av. Contralmirante Raygada 210, Callao", tipo: "empresa" },
  { razon: "Química Industrial Peruana S.A.C.", contacto: "Diana Fuentes Ríos", telefono: "+51 964 330 885", email: "planta@quimicaperuana.pe", direccion: "Av. Nestor Gambetta 1450, Callao", tipo: "empresa" },
  { razon: "Maderas y Muebles Cusco S.R.L.", contacto: "Raúl Quispe Huamán", telefono: "+51 953 771 260", email: "ventas@maderascusco.pe", direccion: "Av. La Paz 320, Cusco", tipo: "empresa" },
  { razon: "Automotriz Pacífico S.A.C.", contacto: "Elena Rojas Salinas", telefono: "+51 942 608 713", email: "postventa@autopacifico.pe", direccion: "Av. República de Panamá 3520, Lima", tipo: "empresa" },
  { razon: "Envases y Empaques Lima S.A.", contacto: "Miguel Ángel Torres", telefono: "+51 931 885 404", email: "produccion@envaseslima.pe", direccion: "Av. Colonial 2340, Lima", tipo: "empresa" },
  { razon: "Servicios Portuarios del Callao S.A.C.", contacto: "Gabriela Ponce León", telefono: "+51 920 117 995", email: "operaciones@portuarioscallao.pe", direccion: "Av. Manco Cápac 180, Callao", tipo: "empresa" },
  { razon: "Energía Renovable Andina S.A.C.", contacto: "Óscar Medina Flores", telefono: "+51 919 442 338", email: "proyectos@energiaandina.pe", direccion: "Av. Javier Prado Oeste 1120, San Isidro, Lima", tipo: "empresa" },
  { razon: "Laboratorio Farmacéutico del Perú S.A.", contacto: "Beatriz Salas Cordero", telefono: "+51 908 771 562", email: "mantenimiento@labfarma.pe", direccion: "Av. Universitaria 1800, San Miguel, Lima", tipo: "empresa" },
  { razon: "Carlos Alberto Mendoza Ríos", contacto: "Carlos Alberto Mendoza Ríos", telefono: "+51 987 330 144", email: "carlos.mendoza@gmail.com", direccion: "Av. Los Álamos 245, Surco, Lima", tipo: "persona" },
  { razon: "María Elena Quispe Huamán", contacto: "María Elena Quispe Huamán", telefono: "+51 976 220 587", email: "maria.quispe@gmail.com", direccion: "Jr. Cusco 1180, Lima", tipo: "persona" },
  { razon: "Jorge Luis Ramírez Torres", contacto: "Jorge Luis Ramírez Torres", telefono: "+51 965 118 703", email: "jorge.ramirez@gmail.com", direccion: "Calle Bolognesi 320, Arequipa", tipo: "persona" },
  { razon: "Ana Lucía Vargas Salazar", contacto: "Ana Lucía Vargas Salazar", telefono: "+51 954 507 218", email: "ana.vargas@gmail.com", direccion: "Av. Ejército 760, Trujillo", tipo: "persona" },
  { razon: "Luis Fernando Castillo Rojas", contacto: "Luis Fernando Castillo Rojas", telefono: "+51 943 660 871", email: "luis.castillo@gmail.com", direccion: "Av. La Marina 2450, San Miguel, Lima", tipo: "persona" },
];

interface TipoMaquinaBase {
  tipo: string;
  marcas: string[];
  modelos: string[];
  fallas: string[];
  preventivos: string[];
}

const TIPOS_MAQUINA: TipoMaquinaBase[] = [
  {
    tipo: "Compresor de tornillo",
    marcas: ["Atlas Copco", "Kaeser", "Ingersoll Rand"],
    modelos: ["GA 30", "ASD 40", "R-Series 30"],
    fallas: ["Baja presión de aire en línea", "Fuga de aceite por el separador", "Sobrecalentamiento del cabezal", "Vibración anormal del motor"],
    preventivos: ["Cambio de aceite y filtro de aire", "Inspección de válvulas y separador", "Limpieza de intercambiador"],
  },
  {
    tipo: "Compresor de pistón",
    marcas: ["Schulz", "Wayne", "Campbell Hausfeld"],
    modelos: ["MSV 20", "VX 2540", "TS 5"],
    fallas: ["Pérdida de presión en el tanque", "Ruido en el cigüeñal", "Falla de la válvula de retención"],
    preventivos: ["Cambio de aceite y filtros", "Ajuste de válvulas y correas"],
  },
  {
    tipo: "Torno CNC",
    marcas: ["Haas", "Mazak", "DMG Mori"],
    modelos: ["ST-20", "QT-250", "NLX 2500"],
    fallas: ["Error de posicionamiento del eje Z", "Falla del husillo principal", "Desgaste de guías lineales", "Alarma de lubricación"],
    preventivos: ["Calibración y lubricación de guías", "Cambio de aceite hidráulico", "Inspección de husillo y herramientas"],
  },
  {
    tipo: "Fresadora universal",
    marcas: ["Bridgeport", "Jet", "Knuth"],
    modelos: ["Series I", "JTM-4VS", "WF 4.1"],
    fallas: ["Juego excesivo en el cabezal", "Falla del avance automático", "Vibración al fresar"],
    preventivos: ["Ajuste de holguras y lubricación", "Inspección de engranajes"],
  },
  {
    tipo: "Bomba centrífuga",
    marcas: ["Grundfos", "Pedrollo", "Wilo"],
    modelos: ["CR 15-5", "CP 200", "Helix V 2204"],
    fallas: ["Fuga por el sello mecánico", "Cavitación y pérdida de caudal", "Sobrecalentamiento del motor"],
    preventivos: ["Cambio de sello y rodamientos", "Alineación de acople y limpieza de impulsor"],
  },
  {
    tipo: "Generador eléctrico",
    marcas: ["Caterpillar", "Cummins", "Perkins"],
    modelos: ["C4.4 65 kVA", "QSB6.7 150 kVA", "1106A-70TG1"],
    fallas: ["Baja tensión de salida", "Falla del regulador de voltaje", "Consumo excesivo de combustible"],
    preventivos: ["Cambio de aceite y filtros", "Prueba de carga y ajuste de regulador"],
  },
  {
    tipo: "Montacargas",
    marcas: ["Toyota", "Hyster", "Clark"],
    modelos: ["8FGU25", "H50FT", "C25"],
    fallas: ["Fuga en el cilindro de elevación", "Falla del sistema de frenos", "Desgaste de horquillas"],
    preventivos: ["Cambio de aceite hidráulico", "Inspección de frenos y cadenas"],
  },
  {
    tipo: "Prensa hidráulica",
    marcas: ["Schuler", "Sutherland", "Nargesa"],
    modelos: ["PM 150", "HD 100", "MV 200"],
    fallas: ["Pérdida de fuerza en el cilindro", "Fuga en la válvula de alivio", "Falla del manómetro"],
    preventivos: ["Cambio de aceite y sellos", "Calibración de presión"],
  },
  {
    tipo: "Taladro de columna",
    marcas: ["Jet", "Bosch", "Makita"],
    modelos: ["JDP-20VS", "GBM 1600", "DP 2016"],
    fallas: ["Juego en el husillo", "Falla del motor de avance", "Vibración excesiva"],
    preventivos: ["Lubricación de columna y husillo", "Ajuste de correas"],
  },
  {
    tipo: "Soldadora inverter",
    marcas: ["Lincoln", "Miller", "ESAB"],
    modelos: ["Ranger 250", "Multimatic 220", "Rebel 215"],
    fallas: ["Inestabilidad del arco", "Falla del ventilador interno", "Recalentamiento por ciclo de trabajo"],
    preventivos: ["Limpieza interna y revisión de conexiones", "Calibración de corriente"],
  },
  {
    tipo: "Rectificadora",
    marcas: ["Okamoto", "Studer", "Kellenberger"],
    modelos: ["ACC-820", "S20", "KEL-VITA"],
    fallas: ["Desgaste irregular de la muela", "Vibración en el cabezal", "Error de redondez"],
    preventivos: ["Balanceo de muela y lubricación", "Ajuste de guías"],
  },
  {
    tipo: "Sierra circular industrial",
    marcas: ["Makita", "DeWalt", "Bosch"],
    modelos: ["LC1230", "DWS780", "GCM 12"],
    fallas: ["Falla del freno de disco", "Desalineación de la guía", "Recalentamiento del motor"],
    preventivos: ["Cambio de disco y ajuste de guía", "Limpieza y lubricación"],
  },
];

const SERVICIOS = [
  "Diagnóstico y reparación de sistema hidráulico",
  "Mantenimiento correctivo de motor eléctrico",
  "Reemplazo de rodamientos y sellos",
  "Alineación y balanceo de conjunto rotativo",
  "Reparación de sistema neumático",
  "Calibración de válvulas y presostatos",
  "Cambio de correas y tensado",
  "Reparación de tablero eléctrico",
  "Soldadura y mecanizado de piezas",
  "Mantenimiento de sistema de lubricación",
  "Limpieza técnica y cambio de filtros",
  "Prueba de carga y puesta en marcha",
  "Ajuste de holguras y niveles",
  "Reparación de fuga de aceite",
  "Inspección termográfica de motor",
  "Reemplazo de mangueras y conexiones",
  "Alineación láser de acople",
  "Reparación de freno y embrague",
  "Pintura y protección anticorrosiva",
  "Servicio de montaje y desmontaje",
];

const TRABAJOS_REALIZADOS = [
  "Se reemplazó el rodamiento principal, se calibró el sistema hidráulico y se realizó prueba de funcionamiento sin novedades.",
  "Se cambió el sello mecánico, se alineó el acople y se verificó ausencia de fugas durante 30 minutos de operación.",
  "Se reparó el tablero eléctrico, se reemplazaron contactores y se midió aislamiento con resultado satisfactorio.",
  "Se realizó limpieza técnica, cambio de filtros y ajuste de presión según especificación del fabricante.",
  "Se soldó y mecanizó la pieza dañada, se comprobó dimensionalmente y se pintó con anticorrosivo.",
  "Se reemplazaron correas y mangueras, se tensó el conjunto y se probó la máquina a plena carga.",
  "Se calibró el regulador de voltaje y se ejecutó prueba de carga con banco resistivo durante una hora.",
  "Se desmontó el cilindro, se cambiaron sellos y se purgó el circuito hidráulico hasta eliminar el aire.",
  "Se ajustaron holguras de guías, se lubricó el sistema y se verificó precisión en pieza de prueba.",
  "Se atendió la falla reportada, se reemplazó el componente y se dejó la máquina operativa con recomendaciones.",
];

const OBSERVACIONES = [
  "Equipo con desgaste normal por horas de servicio.",
  "Se detectaron fugas menores que requieren seguimiento.",
  "El componente falló antes del intervalo recomendado.",
  "La máquina operó con sobrecarga en los últimos días.",
  "Se encontraron conexiones flojas en el tablero.",
  "El lubricante presentaba contaminación por partículas.",
  "La falla está asociada a falta de mantenimiento preventivo.",
  "Se recomienda programar la intervención en el siguiente turno.",
  "El equipo quedó fuera de servicio hasta recibir el repuesto.",
  "Se verificó el funcionamiento después de la intervención.",
];

const RECOMENDACIONES = [
  "Realizar mantenimiento preventivo cada 500 horas de operación.",
  "Reemplazar el repuesto con original para mantener la garantía.",
  "Verificar niveles de aceite semanalmente.",
  "Capacitar al personal en el arranque y parada del equipo.",
  "Instalar un filtro adicional en la línea de alimentación.",
  "Programar una inspección termográfica en 30 días.",
  "Evitar operar la máquina por encima de la carga nominal.",
  "Llevar un registro diario de horas y novedades.",
  "Revisar la alineación del acople después de 200 horas.",
  "Solicitar la calibración anual del instrumento de medición.",
];

const ADJUNTOS_BASE: Array<[string, string, string]> = [
  ["foto-falla-01.jpg", "image/jpeg", ".jpg"],
  ["foto-falla-02.jpg", "image/jpeg", ".jpg"],
  ["evidencia-desgaste.jpg", "image/jpeg", ".jpg"],
  ["reporte-diagnostico.pdf", "application/pdf", ".pdf"],
  ["medicion-vibracion.pdf", "application/pdf", ".pdf"],
  ["foto-tablero.png", "image/png", ".png"],
  ["inspeccion-visual.webp", "image/webp", ".webp"],
  ["prueba-carga.pdf", "application/pdf", ".pdf"],
  ["foto-rodamiento.jpg", "image/jpeg", ".jpg"],
  ["acta-servicio.pdf", "application/pdf", ".pdf"],
  ["evidencia-antes.jpg", "image/jpeg", ".jpg"],
  ["evidencia-despues.jpg", "image/jpeg", ".jpg"],
];

// ---------------------------------------------------------------------------
// Constructores de cada tabla
// ---------------------------------------------------------------------------

async function crearUsuarios(): Promise<PlanUsuario[]> {
  const adminEmail = (process.env.ADMIN_EMAIL ?? "admin@dyd.com").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD ?? "Admin1234";
  const tecnicoEmail = (process.env.DEMO_TECNICO_EMAIL ?? "tecnico@dyd.com")
    .trim()
    .toLowerCase();
  const tecnicoPassword = process.env.DEMO_TECNICO_PASSWORD ?? "Tecnico1234";

  if (adminPassword.length < 8) {
    throw new Error("ADMIN_PASSWORD debe tener al menos 8 caracteres");
  }
  if (tecnicoPassword.length < 8) {
    throw new Error("DEMO_TECNICO_PASSWORD debe tener al menos 8 caracteres");
  }

  const [hashAdmin, hashTecnico] = await Promise.all([
    hashPassword(adminPassword),
    hashPassword(tecnicoPassword),
  ]);

  const usados = new Set<string>();

  function emailUnico(preferido: string, alternativo: string): string {
    let email = preferido;
    let intento = 1;
    while (usados.has(email)) {
      email = alternativo.replace("@", `${intento}@`);
      intento++;
    }
    usados.add(email);
    return email;
  }

  const demoEmail = emailUnico(tecnicoEmail, "tecnico.demo@dyd.com");
  const admin = emailUnico(adminEmail, "admin.demo@dyd.com");
  const gerencia = emailUnico("gerencia@dyd.com", "direccion@dyd.com");

  const definiciones: Array<{
    nombres: string;
    apellidos: string;
    email: string;
    rol: "ADMINISTRADOR" | "TECNICO";
    activo: boolean;
    meses: number;
    hash: string;
  }> = [
    { nombres: "Administrador", apellidos: "DYD", email: admin, rol: "ADMINISTRADOR", activo: true, meses: 36, hash: hashAdmin },
    { nombres: "Rosa", apellidos: "Fuentes Delgado", email: gerencia, rol: "ADMINISTRADOR", activo: true, meses: 34, hash: hashAdmin },
    { nombres: "Técnico", apellidos: "Demo", email: demoEmail, rol: "TECNICO", activo: true, meses: 30, hash: hashTecnico },
    { nombres: "Juan", apellidos: "Paredes Ríos", email: emailUnico("juan.paredes@dyd.com", "juan.paredes1@dyd.com"), rol: "TECNICO", activo: true, meses: 28, hash: hashTecnico },
    { nombres: "María", apellidos: "Quispe Huamán", email: emailUnico("maria.quispe@dyd.com", "maria.quispe1@dyd.com"), rol: "TECNICO", activo: true, meses: 26, hash: hashTecnico },
    { nombres: "Carlos", apellidos: "Rojas Salinas", email: emailUnico("carlos.rojas@dyd.com", "carlos.rojas1@dyd.com"), rol: "TECNICO", activo: true, meses: 24, hash: hashTecnico },
    { nombres: "Ana", apellidos: "Torres Vega", email: emailUnico("ana.torres@dyd.com", "ana.torres1@dyd.com"), rol: "TECNICO", activo: true, meses: 20, hash: hashTecnico },
    { nombres: "Luis", apellidos: "Mendoza León", email: emailUnico("luis.mendoza@dyd.com", "luis.mendoza1@dyd.com"), rol: "TECNICO", activo: true, meses: 16, hash: hashTecnico },
    { nombres: "Pedro", apellidos: "Salazar Castro", email: emailUnico("pedro.salazar@dyd.com", "pedro.salazar1@dyd.com"), rol: "TECNICO", activo: false, meses: 30, hash: hashTecnico },
    { nombres: "Jorge", apellidos: "Castillo Rojas", email: emailUnico("jorge.castillo@dyd.com", "jorge.castillo1@dyd.com"), rol: "TECNICO", activo: false, meses: 27, hash: hashTecnico },
  ];

  return definiciones.map((d) => {
    const creado = timestampLima(sumarMeses(HOY, -d.meses), 9, 0);
    return {
      id_usuario: uuid("usuario", d.email),
      nombres: d.nombres,
      apellidos: d.apellidos,
      email: d.email,
      password_hash: d.hash,
      rol: d.rol,
      activo: d.activo,
      creado_en: creado,
      actualizado_en: creado,
    };
  });
}

function crearClientes(): PlanCliente[] {
  return CLIENTES_BASE.map((base, i) => {
    const esEmpresa = base.tipo === "empresa";
    const rucDni = esEmpresa
      ? rucPeruano(`20${String(10000000 + i * 137).padStart(8, "0")}`)
      : String(40000000 + i * 7919).slice(0, 8);
    const inactivo = i === 12 || i === 18 || i === 24;
    const creado = timestampLima(sumarMeses(HOY, -(36 - (i % 12))), 9 + (i % 6), 0);

    return {
      id_cliente: uuid("cliente", String(i + 1)),
      razon_social: base.razon,
      ruc_dni: rucDni,
      contacto: base.contacto,
      telefono: base.telefono,
      email: base.email,
      direccion: base.direccion,
      activo: !inactivo,
      creado_en: creado,
      actualizado_en: creado,
    };
  });
}

function crearProveedores(): PlanProveedor[] {
  return PROVEEDORES_BASE.map(([razonSocial, ruc, contacto, email], i) => {
    const creado = timestampLima(sumarMeses(HOY, -(30 - i)), 9, 30);

    return {
      id_proveedor: uuid("proveedor", String(i + 1)),
      razon_social: razonSocial,
      ruc,
      contacto,
      telefono: `+51 9${String(87654321 + i * 111111).slice(0, 8)}`,
      email,
      direccion: `Av. Industrial ${120 + i * 15}, Lima`,
      activo: i < 3,
      creado_en: creado,
      actualizado_en: creado,
    };
  });
}

function crearMateriales(proveedores: PlanProveedor[]): PlanMaterial[] {
  const codigos = crearCodigosMaterial(MATERIALES_BASE.length);

  return MATERIALES_BASE.map(([nombre, unidad, precio, stockBase], i) => {
    const creado = timestampLima(sumarMeses(HOY, -(36 - (i % 10))), 10, 0);
    const stockInicial = i >= 70 && i <= 72 ? 0 : stockBase;
    const proveedor = i % 5 === 4 ? null : proveedores[i % proveedores.length]!;

    return {
      id_material: uuid("material", String(i + 1)),
      codigo: codigos[i]!,
      nombre,
      unidad,
      stock_actual: "0.00",
      stock_minimo: "0.00",
      precio_unitario: dinero(precio),
      id_proveedor: proveedor?.id_proveedor ?? null,
      activo: i < 74,
      creado_en: creado,
      actualizado_en: creado,
      precioCentavos: precio,
      stockInicial,
      stockFinal: 0,
    };
  });
}

function crearMaquinas(clientes: PlanCliente[]): PlanMaquina[] {
  const estados: EstadoMaquina[] = [
    ...Array<EstadoMaquina>(8).fill("FUERA_DE_SERVICIO"),
    ...Array<EstadoMaquina>(8).fill("EN_MANTENIMIENTO"),
    ...Array<EstadoMaquina>(34).fill("OPERATIVA"),
  ];
  const estadosBarajados = rng.barajar(estados);

  return Array.from({ length: 50 }, (_, i) => {
    const tipoBase = TIPOS_MAQUINA[i % TIPOS_MAQUINA.length]!;
    const marca = rng.elegir(tipoBase.marcas);
    const modelo = rng.elegir(tipoBase.modelos);
    const esPropia = i < 10;
    const cliente = esPropia ? null : clientes[(i - 10) % clientes.length]!;
    const baseHorasDecimas = esPropia
      ? rng.entero(80000, 200000)
      : rng.entero(15000, 120000);
    const creado = timestampLima(sumarMeses(HOY, -(36 - (i % 13))), 8, 0);

    return {
      id_maquina: uuid("maquina", String(i + 1)),
      id_cliente: cliente?.id_cliente ?? null,
      codigo: `MAQ-${String(i + 1).padStart(3, "0")}`,
      nombre: `${tipoBase.tipo} ${marca} ${modelo}`,
      tipo: tipoBase.tipo,
      marca,
      modelo,
      nro_serie: `SN-${String(100000 + i * 37)}`,
      es_propia: esPropia,
      horas_uso: horasTxt(baseHorasDecimas),
      estado: estadosBarajados[i]!,
      creado_en: creado,
      actualizado_en: creado,
      baseHorasDecimas,
      fallas: tipoBase.fallas,
      preventivos: tipoBase.preventivos,
    };
  });
}

function crearRegistrosUso(
  maquinas: PlanMaquina[],
  usuarios: PlanUsuario[],
): PlanRegistroUso[] {
  const registros: PlanRegistroUso[] = [];
  const maquinasConUso = maquinas.slice(0, 40);
  const tecnicosActivos = usuarios.filter((u) => u.rol === "TECNICO" && u.activo);

  for (const [indiceMaquina, maquina] of maquinasConUso.entries()) {
    let sumaDecimas = 0;

    for (let j = 0; j < 15; j++) {
      const offsetMeses = -24 + Math.floor((j * 24) / 14);
      const base = sumarMeses(HOY, offsetMeses);
      const dia =
        offsetMeses === 0
          ? rng.entero(1, Math.max(1, HOY.getUTCDate()))
          : rng.entero(1, 28);
      const fecha = aFecha(
        `${base.getUTCFullYear()}-${String(base.getUTCMonth() + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`,
      );
      const horasDecimas = rng.entero(40, 140);
      sumaDecimas += horasDecimas;

      registros.push({
        id_registro_uso: uuid("registro-uso", `${maquina.id_maquina}:${j}`),
        id_maquina: maquina.id_maquina,
        id_usuario_registrado:
          tecnicosActivos[(indiceMaquina + j) % tecnicosActivos.length]!.id_usuario,
        horas: horasTxt(horasDecimas),
        fecha,
        creado_en: minFecha(timestampLima(fecha, 18, 0), AHORA),
        horasDecimas,
      });
    }

    maquina.horas_uso = horasTxt(maquina.baseHorasDecimas + sumaDecimas);
  }

  return registros;
}

function crearProgramaciones(maquinas: PlanMaquina[]): PlanProgramacion[] {
  const programaciones: PlanProgramacion[] = [];
  const maquinasProgramadas = maquinas.slice(0, 40);

  for (const [i, maquina] of maquinasProgramadas.entries()) {
    const tieneHoras = i % 3 !== 1;
    const tieneDias = i % 3 !== 0;
    const activo = i % 8 !== 0;
    const horasUso = Number(maquina.horas_uso);

    const frecuenciaHoras = tieneHoras
      ? Math.max(
          100,
          Math.min(
            rng.elegir([250, 500, 750, 1000, 1500, 2000]),
            Math.floor(horasUso * 0.6),
          ),
        )
      : null;
    const frecuenciaDias = tieneDias ? rng.elegir([30, 60, 90, 120, 180, 365]) : null;
    const diasAviso = rng.entero(3, 15);
    const horasAviso = rng.entero(5, 50);
    const objetivo = i < 8 ? "VENCIDO" : i < 18 ? "PROXIMO" : "AL_DIA";

    let horasUltimo: number | null = null;
    if (frecuenciaHoras !== null) {
      let usado: number;
      if (objetivo === "VENCIDO") {
        usado = frecuenciaHoras + rng.entero(10, 300);
      } else if (objetivo === "PROXIMO") {
        usado = Math.max(0, frecuenciaHoras - rng.entero(0, horasAviso));
      } else {
        usado = Math.max(0, frecuenciaHoras - horasAviso - rng.entero(10, 200));
      }
      horasUltimo = Math.max(0, horasUso - usado);
    }

    let proximo: Date | null = null;
    let fechaUltimo: Date | null = null;
    if (frecuenciaDias !== null) {
      if (objetivo === "VENCIDO") {
        proximo = sumarDias(HOY, -rng.entero(1, 90));
      } else if (objetivo === "PROXIMO") {
        proximo = sumarDias(HOY, rng.entero(0, diasAviso));
      } else {
        proximo = sumarDias(HOY, diasAviso + rng.entero(10, 180));
      }
      fechaUltimo = sumarDias(proximo, -frecuenciaDias);
    }

    const creado = timestampLima(sumarMeses(HOY, -(30 - (i % 6))), 10, 0);
    const detalleHoras = frecuenciaHoras ? `cada ${frecuenciaHoras} h` : "";
    const detalleDias = frecuenciaDias ? `cada ${frecuenciaDias} días` : "";

    programaciones.push({
      id_programacion: uuid("programacion", String(i + 1)),
      id_maquina: maquina.id_maquina,
      descripcion: `Mantenimiento preventivo ${detalleHoras}${
        detalleHoras && detalleDias ? " y " : ""
      }${detalleDias}`,
      frecuencia_horas: frecuenciaHoras,
      frecuencia_dias: frecuenciaDias,
      dias_aviso: diasAviso,
      horas_aviso: horasTxt(horasAviso * 10),
      horas_ultimo_mant:
        horasUltimo === null ? null : horasTxt(Math.round(horasUltimo * 10)),
      fecha_ultimo_mant: fechaUltimo,
      proximo_mant: proximo,
      activo,
      creado_en: creado,
      actualizado_en: creado,
    });
  }

  return programaciones;
}

function sumarHoras(fecha: Date, horas: number): Date {
  return new Date(fecha.getTime() + horas * 3600_000);
}

function ultimaFecha(...fechas: Array<Date | null | undefined>): Date {
  const validas = fechas.filter((f): f is Date => f instanceof Date);
  return validas.reduce((a, b) => (a.getTime() > b.getTime() ? a : b), validas[0]!);
}

function crearDetallesCotizacion(
  idCotizacion: string,
  materialPool: PlanMaterial[],
): PlanDetalle[] {
  const totalLineas = rng.entero(2, 5);
  const numServicios = rng.entero(1, Math.min(2, totalLineas - 1));
  const detalles: PlanDetalle[] = [];

  for (let j = 0; j < numServicios; j++) {
    detalles.push({
      id_detalle: uuid("detalle", `${idCotizacion}:${j}`),
      id_cotizacion: idCotizacion,
      tipo: "SERVICIO",
      descripcion: rng.elegir(SERVICIOS),
      id_material: null,
      cantidad: "1.00",
      precio_unitario: dinero(rng.entero(8000, 80000)),
    });
  }

  for (let j = numServicios; j < totalLineas; j++) {
    const material = rng.elegir(materialPool);
    const cantidad = rng.entero(1, 6);
    detalles.push({
      id_detalle: uuid("detalle", `${idCotizacion}:${j}`),
      id_cotizacion: idCotizacion,
      tipo: "MATERIAL",
      descripcion: material.nombre,
      id_material: material.id_material,
      cantidad: dinero(cantidad * 100),
      precio_unitario: dinero(material.precioCentavos),
    });
  }

  return detalles;
}

function crearMaterialesOrden(
  idOrden: string,
  cotizacion: PlanCotizacion,
  estado: EstadoOrden,
): PlanOrdenMaterial[] {
  if (estado === "PENDIENTE" || estado === "CANCELADA") return [];

  const lineas = cotizacion.detalles.filter(
    (d) => d.tipo === "MATERIAL" && d.id_material !== null,
  );
  const maximo = estado === "FINALIZADA" ? 4 : 3;
  const cantidadLineas =
    estado === "FINALIZADA"
      ? rng.entero(1, Math.max(1, Math.min(maximo, lineas.length)))
      : rng.entero(0, Math.max(0, Math.min(maximo, lineas.length)));

  const seleccion = rng.barajar(lineas).slice(0, cantidadLineas);
  const vistos = new Set<string>();
  const materiales: PlanOrdenMaterial[] = [];

  for (const [i, linea] of seleccion.entries()) {
    if (!linea.id_material || vistos.has(linea.id_material)) continue;
    vistos.add(linea.id_material);
    const cantidad = rng.entero(
      1,
      Math.max(1, Math.floor(Number(linea.cantidad))),
    );
    materiales.push({
      id_orden_material: uuid("orden-material", `${idOrden}:${i}`),
      id_orden_trabajo: idOrden,
      id_material: linea.id_material,
      cantidad: dinero(cantidad * 100),
      precio_unitario: linea.precio_unitario,
    });
  }

  return materiales;
}

function crearSolicitudes(
  clientes: PlanCliente[],
  maquinas: PlanMaquina[],
  usuarios: PlanUsuario[],
  programaciones: PlanProgramacion[],
  materiales: PlanMaterial[],
): PlanSolicitud[] {
  const admins = usuarios.filter((u) => u.rol === "ADMINISTRADOR");
  const tecnicosActivos = usuarios.filter((u) => u.rol === "TECNICO" && u.activo);
  const tecnicosTodos = usuarios.filter((u) => u.rol === "TECNICO");
  const clientesActivos = new Set(
    clientes.filter((c) => c.activo).map((c) => c.id_cliente),
  );
  const maquinasAbiertas = maquinas.filter(
    (m) => m.id_cliente === null || clientesActivos.has(m.id_cliente),
  );

  const programacionesPorMaquina = new Map<string, PlanProgramacion[]>();
  for (const p of programaciones) {
    if (!p.activo) continue;
    const lista = programacionesPorMaquina.get(p.id_maquina) ?? [];
    lista.push(p);
    programacionesPorMaquina.set(p.id_maquina, lista);
  }

  // Los materiales con stock inicial 0 se reservan para el reporte de stock bajo.
  const materialPool = [
    ...materiales.slice(0, 50),
    ...materiales.slice(0, 30),
    ...materiales.slice(0, 20),
    ...materiales.slice(50, 74),
  ].filter((m) => m.activo && m.stockInicial > 0);

  const poolTecnicosHistorico = rng.barajar(
    tecnicosTodos.flatMap((t) => Array<PlanUsuario>(25).fill(t)),
  );
  let indiceTecnicoHistorico = 0;

  function tecnicoHistorico(): PlanUsuario {
    const t =
      poolTecnicosHistorico[indiceTecnicoHistorico % poolTecnicosHistorico.length]!;
    indiceTecnicoHistorico++;
    return t;
  }

  function tecnicoParaEstado(estado: EstadoSolicitud): PlanUsuario {
    if (estado === "FINALIZADA" || estado === "CANCELADA") {
      return tecnicoHistorico();
    }
    return rng.elegir(tecnicosActivos);
  }

  const entradas: Array<{ estado: EstadoSolicitud; fechaDia: Date }> = [];

  // 24 finalizadas, una por mes, para que los reportes por mes no tengan huecos.
  for (let offset = -24; offset <= -1; offset++) {
    entradas.push({ estado: "FINALIZADA", fechaDia: fechaEnMesOffset(offset) });
  }
  for (let n = 0; n < 146; n++) {
    const offset = -24 + Math.floor(Math.pow(rng.siguiente(), 0.6) * 23);
    entradas.push({ estado: "FINALIZADA", fechaDia: fechaEnMesOffset(offset) });
  }
  for (let n = 0; n < 30; n++) {
    const offset = -24 + Math.floor(rng.siguiente() * 24);
    entradas.push({ estado: "CANCELADA", fechaDia: fechaEnMesOffset(offset) });
  }
  for (let n = 0; n < 35; n++) {
    entradas.push({
      estado: "EN_PROCESO",
      fechaDia: sumarDias(HOY, -rng.entero(12, 45)),
    });
  }
  for (let n = 0; n < 18; n++) {
    entradas.push({
      estado: "ASIGNADA",
      fechaDia: sumarDias(HOY, -rng.entero(5, 40)),
    });
  }
  for (let n = 0; n < 20; n++) {
    entradas.push({
      estado: "COTIZADA",
      fechaDia: sumarDias(HOY, -rng.entero(5, 50)),
    });
  }
  for (let n = 0; n < 12; n++) {
    entradas.push({
      estado: "EN_DIAGNOSTICO",
      fechaDia: sumarDias(HOY, -rng.entero(1, 20)),
    });
  }
  for (let n = 0; n < 15; n++) {
    entradas.push({
      estado: "RECIBIDA",
      fechaDia: n < 5 ? HOY : sumarDias(HOY, -rng.entero(1, 7)),
    });
  }

  const estadosGenerales: EstadoGeneral[] = [
    "BUENO",
    "BUENO",
    "BUENO",
    "REGULAR",
    "REGULAR",
    "REGULAR",
    "MALO",
    "MALO",
    "CRITICO",
  ];

  const limiteHoy = minFecha(timestampLima(HOY, 17, 0), AHORA);
  const limiteFin = minFecha(timestampLima(sumarDias(HOY, -1), 17, 0), AHORA);
  const planes: PlanSolicitud[] = [];

  for (const [indice, entrada] of entradas.entries()) {
    const abierta =
      entrada.estado === "RECIBIDA" ||
      entrada.estado === "EN_DIAGNOSTICO" ||
      entrada.estado === "COTIZADA" ||
      entrada.estado === "ASIGNADA" ||
      entrada.estado === "EN_PROCESO";
    const pool = abierta ? maquinasAbiertas : maquinas;
    const maquina =
      pool[(indice * 7 + rng.entero(0, pool.length - 1)) % pool.length]!;

    const programacionesMaquina =
      programacionesPorMaquina.get(maquina.id_maquina) ?? [];
    const esPreventivo =
      rng.prob(0.35) && programacionesMaquina.length > 0;
    const tipoServicio: TipoServicio = esPreventivo ? "PREVENTIVO" : "CORRECTIVO";
    const programacion = esPreventivo
      ? rng.elegir(programacionesMaquina)
      : null;

    const prioridadSugerida: Prioridad | null =
      tipoServicio === "PREVENTIVO" &&
      !maquina.es_propia &&
      maquina.estado === "OPERATIVA" &&
      rng.prob(0.6)
        ? "BAJA"
        : null;

    const prioridad = calcularPrioridad({
      esPropia: maquina.es_propia,
      estadoMaquina: maquina.estado,
      tipoServicio,
      proximoMantenimiento: programacion?.proximo_mant ?? null,
      prioridadSugerida,
    });

    const idSolicitud = uuid("solicitud", String(indice + 1));
    const fechaRecepcion = minFecha(
      timestampLima(
        entrada.fechaDia,
        rng.entero(8, 17),
        rng.entero(0, 59),
      ),
      AHORA,
    );

    let fechaDiag: Date | null = null;
    let fechaCot: Date | null = null;
    let fechaAsignacion: Date | null = null;
    let fechaInicio: Date | null = null;
    let fechaFin: Date | null = null;
    let fechaCancelacion: Date | null = null;

    if (entrada.estado !== "RECIBIDA") {
      fechaDiag = minFecha(sumarHoras(fechaRecepcion, rng.entero(4, 72)), limiteHoy);
    }

    const llevaCotizacion =
      entrada.estado === "COTIZADA" ||
      entrada.estado === "ASIGNADA" ||
      entrada.estado === "EN_PROCESO" ||
      entrada.estado === "FINALIZADA" ||
      (entrada.estado === "CANCELADA" && rng.prob(0.45));

    if (llevaCotizacion && fechaDiag) {
      fechaCot = minFecha(sumarHoras(fechaDiag, rng.entero(4, 48)), limiteHoy);
    }

    const llevaOrden =
      entrada.estado === "ASIGNADA" ||
      entrada.estado === "EN_PROCESO" ||
      entrada.estado === "FINALIZADA" ||
      (entrada.estado === "CANCELADA" && fechaCot !== null && rng.prob(0.5));

    if (llevaOrden && fechaCot) {
      fechaAsignacion = minFecha(
        sumarHoras(fechaCot, rng.entero(4, 72)),
        limiteHoy,
      );
    }

    if (
      (entrada.estado === "EN_PROCESO" || entrada.estado === "FINALIZADA") &&
      fechaAsignacion
    ) {
      fechaInicio = minFecha(
        sumarHoras(fechaAsignacion, rng.entero(24, 72)),
        limiteHoy,
      );

      if (entrada.estado === "EN_PROCESO") {
        const deseado = timestampLima(
          sumarDias(HOY, -rng.entero(1, 10)),
          rng.entero(9, 16),
          0,
        );
        fechaInicio = minFecha(maxFecha(fechaInicio, deseado), limiteHoy);
      }
    }

    if (entrada.estado === "FINALIZADA" && fechaInicio) {
      fechaFin = minFecha(
        sumarHoras(fechaInicio, rng.entero(24, 240)),
        limiteFin,
      );

      if (fechaFin.getTime() <= fechaInicio.getTime()) {
        fechaFin = sumarHoras(fechaInicio, rng.entero(24, 120));
        if (fechaFin.getTime() > limiteFin.getTime()) {
          const exceso = fechaFin.getTime() - limiteFin.getTime();
          fechaInicio = new Date(fechaInicio.getTime() - exceso);
          fechaFin = new Date(fechaFin.getTime() - exceso);
        }
      }
    }

    if (entrada.estado === "CANCELADA") {
      // La cancelación siempre ocurre después del último hito registrado.
      const ultimoHito = fechaAsignacion ?? fechaCot ?? fechaDiag ?? fechaRecepcion;
      fechaCancelacion = minFecha(
        sumarHoras(ultimoHito, rng.entero(2, 72)),
        limiteHoy,
      );
    }

    let diagnostico: PlanDiagnostico | null = null;
    if (fechaDiag) {
      const tecnico = tecnicoParaEstado(entrada.estado);
      const fallas = [rng.elegir(maquina.fallas), rng.elegir(maquina.fallas)]
        .filter((valor, i, lista) => lista.indexOf(valor) === i)
        .join("; ");

      diagnostico = {
        id_diagnostico: uuid("diagnostico", idSolicitud),
        id_solicitud: idSolicitud,
        id_maquina: maquina.id_maquina,
        id_tecnico: tecnico.id_usuario,
        estado_general: rng.elegir(estadosGenerales),
        fallas_detectadas: fallas,
        observaciones: rng.elegir(OBSERVACIONES),
        recomendaciones: rng.elegir(RECOMENDACIONES),
        fecha: fechaDiag,
        actualizado_en: fechaDiag,
      };
    }

    const cotizaciones: PlanCotizacion[] = [];
    if (fechaCot) {
      const versionesExtra =
        entrada.estado === "FINALIZADA" && rng.prob(0.1)
          ? rng.entero(1, 2)
          : 0;
      let fechaVersion = fechaCot;

      for (let v = 0; v <= versionesExtra; v++) {
        const idCotizacion = uuid("cotizacion", `${idSolicitud}:${v}`);
        const detalles = crearDetallesCotizacion(idCotizacion, materialPool);
        const totalCentavos = detalles.reduce(
          (acc, d) =>
            acc + Math.round(Number(d.cantidad) * Number(d.precio_unitario) * 100),
          0,
        );

        cotizaciones.push({
          id_cotizacion: idCotizacion,
          codigo: "",
          id_solicitud: idSolicitud,
          id_usuario: rng.elegir(admins).id_usuario,
          total: dinero(totalCentavos),
          observaciones:
            v === 0
              ? rng.prob(0.3)
                ? "Cotización sujeta a inspección final."
                : null
              : "Versión ajustada: se actualizan precios y alcance.",
          fecha: fechaVersion,
          actualizado_en: fechaVersion,
          detalles,
        });

        fechaVersion = minFecha(
          sumarHoras(fechaVersion, rng.entero(24, 96)),
          limiteHoy,
        );
      }
    }

    let orden: PlanOrden | null = null;
    const ultimaCot = cotizaciones[cotizaciones.length - 1] ?? null;
    const debeCrearOrden =
      entrada.estado === "ASIGNADA" ||
      entrada.estado === "EN_PROCESO" ||
      entrada.estado === "FINALIZADA" ||
      (entrada.estado === "CANCELADA" &&
        ultimaCot !== null &&
        fechaAsignacion !== null);

    if (debeCrearOrden && ultimaCot && diagnostico) {
      const idOrden = uuid("orden", idSolicitud);
      const tecnico = tecnicoParaEstado(entrada.estado);
      const asignacion =
        fechaAsignacion ??
        minFecha(sumarHoras(ultimaCot.fecha, rng.entero(2, 48)), limiteHoy);

      let estadoOrden: EstadoOrden;
      if (entrada.estado === "ASIGNADA") estadoOrden = "PENDIENTE";
      else if (entrada.estado === "EN_PROCESO") estadoOrden = "EN_PROCESO";
      else if (entrada.estado === "FINALIZADA") estadoOrden = "FINALIZADA";
      else estadoOrden = "CANCELADA";

      let inicioOrden: Date | null = null;
      let finOrden: Date | null = null;

      if (estadoOrden === "EN_PROCESO" || estadoOrden === "FINALIZADA") {
        inicioOrden =
          fechaInicio ??
          minFecha(sumarHoras(asignacion, rng.entero(24, 72)), limiteHoy);

        if (estadoOrden === "EN_PROCESO") {
          const deseado = timestampLima(
            sumarDias(HOY, -rng.entero(1, 10)),
            rng.entero(9, 16),
            0,
          );
          inicioOrden = minFecha(maxFecha(inicioOrden, deseado), limiteHoy);
        }
      }

      if (estadoOrden === "FINALIZADA" && inicioOrden) {
        finOrden =
          fechaFin ?? minFecha(sumarHoras(inicioOrden, rng.entero(24, 240)), limiteFin);

        if (finOrden.getTime() <= inicioOrden.getTime()) {
          finOrden = sumarHoras(inicioOrden, rng.entero(24, 120));
          if (finOrden.getTime() > limiteFin.getTime()) {
            const exceso = finOrden.getTime() - limiteFin.getTime();
            inicioOrden = new Date(inicioOrden.getTime() - exceso);
            finOrden = new Date(finOrden.getTime() - exceso);
          }
        }
      }

      const monto =
        estadoOrden === "FINALIZADA" && rng.prob(0.3)
          ? dinero(Math.round(Number(ultimaCot.total) * 110))
          : ultimaCot.total;

      orden = {
        id_orden_trabajo: idOrden,
        codigo: "",
        id_solicitud: idSolicitud,
        id_diagnostico: diagnostico.id_diagnostico,
        id_tecnico: tecnico.id_usuario,
        estado: estadoOrden,
        trabajo_realizado:
          estadoOrden === "FINALIZADA" ? rng.elegir(TRABAJOS_REALIZADOS) : null,
        monto,
        fecha_inicio: inicioOrden,
        fecha_fin: finOrden,
        creado_en: asignacion,
        actualizado_en: finOrden ?? inicioOrden ?? asignacion,
        materiales: crearMaterialesOrden(idOrden, ultimaCot, estadoOrden),
      };
    }

    const actualizado = ultimaFecha(
      fechaRecepcion,
      fechaDiag,
      fechaCot,
      fechaAsignacion,
      fechaInicio,
      fechaFin,
      fechaCancelacion,
    );

    planes.push({
      id_solicitud: idSolicitud,
      codigo: "",
      id_cliente: maquina.id_cliente,
      id_maquina: maquina.id_maquina,
      id_usuario_registrado: rng.elegir(admins).id_usuario,
      id_programacion: programacion?.id_programacion ?? null,
      tipo_servicio: tipoServicio,
      descripcion:
        tipoServicio === "CORRECTIVO"
          ? rng.elegir(maquina.fallas)
          : rng.elegir(maquina.preventivos),
      prioridad,
      estado: entrada.estado,
      fecha_recepcion: fechaRecepcion,
      actualizado_en: actualizado,
      diagnostico,
      cotizaciones,
      orden,
    });
  }

  return planes;
}

function crearMovimientos(
  planes: PlanSolicitud[],
  materiales: PlanMaterial[],
  usuarios: PlanUsuario[],
): PlanMovimiento[] {
  const admin = usuarios.find((u) => u.rol === "ADMINISTRADOR")!;
  const limiteHoy = minFecha(timestampLima(HOY, 17, 0), AHORA);
  const fechaInicial = timestampLima(sumarMeses(HOY, -25), 9, 0);

  const consumos: Array<{
    idMaterial: string;
    cantidad: number;
    fecha: Date;
    idOrden: string;
    idUsuario: string;
    codigoOrden: string;
  }> = [];

  for (const solicitud of planes) {
    if (!solicitud.orden) continue;
    const orden = solicitud.orden;

    for (const linea of orden.materiales) {
      const base = orden.fecha_inicio ?? orden.creado_en;
      const tope = orden.fecha_fin ? sumarHoras(orden.fecha_fin, -1) : limiteHoy;
      const fecha = maxFecha(
        minFecha(sumarHoras(base, rng.entero(1, 48)), tope),
        base,
      );

      consumos.push({
        idMaterial: linea.id_material,
        cantidad: Number(linea.cantidad),
        fecha,
        idOrden: orden.id_orden_trabajo,
        idUsuario: orden.id_tecnico,
        codigoOrden: orden.codigo,
      });
    }
  }

  const movimientos: PlanMovimiento[] = [];

  for (const material of materiales) {
    const consumosMaterial = consumos
      .filter((c) => c.idMaterial === material.id_material)
      .sort((a, b) => a.fecha.getTime() - b.fecha.getTime());

    let saldo = material.stockInicial;

    if (material.stockInicial > 0) {
      movimientos.push({
        id_movimiento: uuid("movimiento", `${material.id_material}:inicial`),
        id_material: material.id_material,
        id_usuario: admin.id_usuario,
        id_orden_trabajo: null,
        tipo: "ENTRADA",
        cantidad: material.stockInicial.toFixed(2),
        motivo: "Carga inicial de inventario",
        fecha: fechaInicial,
      });
    }

    for (const [i, consumo] of consumosMaterial.entries()) {
      if (saldo < consumo.cantidad) {
        const faltante = consumo.cantidad - saldo;
        const reposicion = Math.max(
          5,
          Math.ceil(faltante * 1.5) + rng.entero(2, 20),
        );
        const fechaReposicion = maxFecha(
          sumarDias(consumo.fecha, -rng.entero(2, 5)),
          sumarDias(fechaInicial, 1),
        );

        movimientos.push({
          id_movimiento: uuid(
            "movimiento",
            `${material.id_material}:reposicion:${i}`,
          ),
          id_material: material.id_material,
          id_usuario: admin.id_usuario,
          id_orden_trabajo: null,
          tipo: "ENTRADA",
          cantidad: reposicion.toFixed(2),
          motivo: "Compra de reposición",
          fecha: fechaReposicion,
        });
        saldo += reposicion;
      }

      movimientos.push({
        id_movimiento: uuid("movimiento", `${material.id_material}:salida:${i}`),
        id_material: material.id_material,
        id_usuario: consumo.idUsuario,
        id_orden_trabajo: consumo.idOrden,
        tipo: "SALIDA",
        cantidad: consumo.cantidad.toFixed(2),
        motivo: `Orden ${consumo.codigoOrden}`,
        fecha: consumo.fecha,
      });
      saldo -= consumo.cantidad;
    }

    material.stockFinal = saldo;
    material.stock_actual = saldo.toFixed(2);
  }

  // Los 12 materiales activos con menor stock quedan por debajo del mínimo.
  const activos = materiales.filter((m) => m.activo);
  const ordenados = [...activos].sort((a, b) => a.stockFinal - b.stockFinal);
  const bajos = new Set(ordenados.slice(0, 12).map((m) => m.id_material));

  for (const material of materiales) {
    material.stock_minimo = bajos.has(material.id_material)
      ? (Math.max(1, Math.round(material.stockFinal)) + rng.entero(5, 40)).toFixed(2)
      : Math.max(0, Math.round(material.stockFinal * 0.2)).toFixed(2);
  }

  return movimientos;
}

function crearAdjuntos(
  planes: PlanSolicitud[],
  usuarios: PlanUsuario[],
): PlanAdjunto[] {
  void usuarios;
  const limiteHoy = minFecha(timestampLima(HOY, 17, 0), AHORA);
  const adjuntos: PlanAdjunto[] = [];

  const conDiagnostico = planes.filter((s) => s.diagnostico !== null);
  const seleccionDiagnostico = rng.barajar(conDiagnostico).slice(0, 50);

  for (const solicitud of seleccionDiagnostico) {
    const diagnostico = solicitud.diagnostico!;
    const [nombre, mime, extension] =
      ADJUNTOS_BASE[adjuntos.length % ADJUNTOS_BASE.length]!;
    const subidoEn = minFecha(
      sumarHoras(diagnostico.fecha, rng.entero(1, 8)),
      limiteHoy,
    );

    adjuntos.push({
      id_adjunto: uuid("adjunto", `diagnostico:${solicitud.id_solicitud}`),
      id_diagnostico: diagnostico.id_diagnostico,
      id_orden_trabajo: null,
      nombre_original: nombre,
      clave_almacenamiento: `${uuid("archivo", `diagnostico:${solicitud.id_solicitud}`)}${extension}`,
      tipo_mime: mime,
      tamano_bytes: rng.entero(80000, 4_000_000),
      id_usuario_subio: diagnostico.id_tecnico,
      subido_en: subidoEn,
    });
  }

  const conOrden = planes.filter(
    (s) => s.orden !== null && s.orden.estado === "FINALIZADA",
  );
  const seleccionOrden = rng.barajar(conOrden).slice(0, 10);

  for (const solicitud of seleccionOrden) {
    const orden = solicitud.orden!;
    const [nombre, mime, extension] =
      ADJUNTOS_BASE[(adjuntos.length + 3) % ADJUNTOS_BASE.length]!;
    const subidoEn = minFecha(
      sumarHoras(orden.fecha_inicio ?? orden.creado_en, rng.entero(1, 24)),
      limiteHoy,
    );

    adjuntos.push({
      id_adjunto: uuid("adjunto", `orden:${solicitud.id_solicitud}`),
      id_diagnostico: null,
      id_orden_trabajo: orden.id_orden_trabajo,
      nombre_original: nombre,
      clave_almacenamiento: `${uuid("archivo", `orden:${solicitud.id_solicitud}`)}${extension}`,
      tipo_mime: mime,
      tamano_bytes: rng.entero(80000, 4_000_000),
      id_usuario_subio: orden.id_tecnico,
      subido_en: subidoEn,
    });
  }

  return adjuntos;
}

function crearAlertas(programaciones: PlanProgramacion[]): PlanAlerta[] {
  const alertas: PlanAlerta[] = [];

  for (const programacion of programaciones) {
    if (!programacion.activo || !programacion.proximo_mant) continue;

    const aviso = sumarDias(programacion.proximo_mant, -programacion.dias_aviso);
    if (aviso.getTime() > HOY.getTime()) continue;

    alertas.push({
      id_alerta: uuid("alerta", programacion.id_programacion),
      id_programacion: programacion.id_programacion,
      proximo_mant: programacion.proximo_mant,
      destinatario: "INTERNO",
      nivel: programacion.proximo_mant.getTime() <= HOY.getTime() ? "VENCIDO" : "PROXIMO",
      enviada_en: minFecha(timestampLima(aviso, 8, 0), AHORA),
    });
  }

  return alertas;
}

function aplicarResetPreventivo(
  planes: PlanSolicitud[],
  programaciones: PlanProgramacion[],
  registros: PlanRegistroUso[],
  maquinas: PlanMaquina[],
): void {
  const programacionPorId = new Map(
    programaciones.map((p) => [p.id_programacion, p]),
  );
  const basePorMaquina = new Map(
    maquinas.map((m) => [m.id_maquina, m.baseHorasDecimas]),
  );

  const finalizadas = planes
    .filter(
      (s) =>
        s.estado === "FINALIZADA" &&
        s.id_programacion !== null &&
        s.orden !== null &&
        s.orden.estado === "FINALIZADA" &&
        s.orden.fecha_fin !== null,
    )
    .sort(
      (a, b) => a.orden!.fecha_fin!.getTime() - b.orden!.fecha_fin!.getTime(),
    );

  for (const solicitud of finalizadas) {
    const programacion = programacionPorId.get(solicitud.id_programacion!);
    if (!programacion) continue;

    const fechaFin = solicitud.orden!.fecha_fin!;
    const fechaDia = aFecha(textoFecha(fechaFin));
    const base = basePorMaquina.get(solicitud.id_maquina) ?? 0;
    const suma = registros
      .filter(
        (r) =>
          r.id_maquina === solicitud.id_maquina &&
          r.fecha.getTime() <= fechaDia.getTime(),
      )
      .reduce((acc, r) => acc + r.horasDecimas, 0);

    programacion.fecha_ultimo_mant = fechaDia;
    programacion.horas_ultimo_mant = horasTxt(base + suma);
    programacion.proximo_mant = programacion.frecuencia_dias
      ? sumarDias(fechaDia, programacion.frecuencia_dias)
      : null;
  }
}

function asegurarPrioridades(
  planes: PlanSolicitud[],
  maquinas: PlanMaquina[],
  programaciones: PlanProgramacion[],
): void {
  const maquinaPorId = new Map(maquinas.map((m) => [m.id_maquina, m]));
  const programacionPorId = new Map(
    programaciones.map((p) => [p.id_programacion, p]),
  );
  const contar = (prioridad: Prioridad) =>
    planes.filter((s) => s.prioridad === prioridad).length;

  if (contar("BAJA") >= 15) return;

  const candidatas = planes.filter((solicitud) => {
    if (
      solicitud.prioridad !== "MEDIA" ||
      solicitud.tipo_servicio !== "PREVENTIVO"
    ) {
      return false;
    }

    const maquina = maquinaPorId.get(solicitud.id_maquina);
    if (!maquina || maquina.es_propia || maquina.estado !== "OPERATIVA") {
      return false;
    }

    const programacion = solicitud.id_programacion
      ? programacionPorId.get(solicitud.id_programacion)
      : null;

    return (
      calcularPrioridad({
        esPropia: maquina.es_propia,
        estadoMaquina: maquina.estado,
        tipoServicio: solicitud.tipo_servicio,
        proximoMantenimiento: programacion?.proximo_mant ?? null,
        prioridadSugerida: "BAJA",
      }) === "BAJA"
    );
  });

  const faltan = 15 - contar("BAJA");
  for (const solicitud of candidatas.slice(0, faltan)) {
    solicitud.prioridad = "BAJA";
  }
}

// ---------------------------------------------------------------------------
// Escritura
// ---------------------------------------------------------------------------

async function limpiar(tx: Prisma.TransactionClient): Promise<void> {
  // Orden inverso de dependencias para respetar las FKs RESTRICT.
  await tx.movimientoInventario.deleteMany();
  await tx.ordenMaterial.deleteMany();
  await tx.adjunto.deleteMany();
  await tx.ordenTrabajo.deleteMany();
  await tx.cotizacionDetalle.deleteMany();
  await tx.cotizacion.deleteMany();
  await tx.diagnostico.deleteMany();
  await tx.alertaPreventiva.deleteMany();
  await tx.solicitud.deleteMany();
  await tx.registroUso.deleteMany();
  await tx.programacionPreventiva.deleteMany();
  await tx.maquina.deleteMany();
  await tx.material.deleteMany();
  await tx.proveedor.deleteMany();
  await tx.cliente.deleteMany();
  await tx.usuario.deleteMany();
}

async function insertarLotes<T>(
  datos: T[],
  insertar: (lote: T[]) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < datos.length; i += 500) {
    await insertar(datos.slice(i, i + 500));
  }
}

async function ajustarSecuencias(
  tx: Prisma.TransactionClient,
  solicitudes: number,
  cotizaciones: number,
  ordenes: number,
): Promise<void> {
  await tx.$executeRawUnsafe(
    `CREATE SEQUENCE IF NOT EXISTS "solicitud_seq" START WITH 1 INCREMENT BY 1`,
  );
  await tx.$executeRawUnsafe(
    `CREATE SEQUENCE IF NOT EXISTS "cotizacion_seq" START WITH 1 INCREMENT BY 1`,
  );
  await tx.$executeRawUnsafe(
    `CREATE SEQUENCE IF NOT EXISTS "orden_trabajo_seq" START WITH 1 INCREMENT BY 1`,
  );

  await tx.$queryRawUnsafe(
    `SELECT setval('solicitud_seq', ${Math.max(1, solicitudes)}, true)`,
  );
  await tx.$queryRawUnsafe(
    `SELECT setval('cotizacion_seq', ${Math.max(1, cotizaciones)}, true)`,
  );
  await tx.$queryRawUnsafe(
    `SELECT setval('orden_trabajo_seq', ${Math.max(1, ordenes)}, true)`,
  );
}

// ---------------------------------------------------------------------------
// Verificación
// ---------------------------------------------------------------------------

interface Chequeo {
  chequeo: string;
  valor: number;
  esperado: string;
  ok: boolean;
}

async function contar(query: string): Promise<number> {
  const filas = await prisma.$queryRawUnsafe<Array<{ n: number }>>(query);
  return Number(filas[0]?.n ?? 0);
}

async function ejecutarSanidad(
  baseHoras: Map<string, number>,
): Promise<Chequeo[]> {
  const chequeos: Chequeo[] = [];

  function agregar(
    chequeo: string,
    valor: number,
    esperado: number,
    tipo: "igual" | "minimo" = "igual",
  ): void {
    const ok = tipo === "igual" ? valor === esperado : valor >= esperado;
    chequeos.push({
      chequeo,
      valor,
      esperado: tipo === "igual" ? String(esperado) : `>= ${esperado}`,
      ok,
    });
  }

  agregar(
    "Materiales con stock negativo",
    await contar(
      `SELECT count(*)::int AS n FROM materiales WHERE stock_actual < 0`,
    ),
    0,
  );

  agregar(
    "Materiales con stock != entradas - salidas",
    await contar(`
      SELECT count(*)::int AS n
      FROM materiales m
      LEFT JOIN (
        SELECT id_material,
               SUM(CASE WHEN tipo = 'ENTRADA' THEN cantidad ELSE -cantidad END) AS saldo
        FROM movimientos_inventario
        GROUP BY id_material
      ) mv ON mv.id_material = m.id_material
      WHERE m.stock_actual <> COALESCE(mv.saldo, 0)
    `),
    0,
  );

  agregar(
    "Solicitudes que exigen diagnóstico y no lo tienen",
    await contar(`
      SELECT count(*)::int AS n
      FROM solicitudes s
      WHERE s.estado IN ('EN_DIAGNOSTICO','COTIZADA','ASIGNADA','EN_PROCESO','FINALIZADA')
        AND NOT EXISTS (
          SELECT 1 FROM diagnosticos d WHERE d.id_solicitud = s.id_solicitud
        )
    `),
    0,
  );

  agregar(
    "Solicitudes COTIZADA o posterior sin cotización",
    await contar(`
      SELECT count(*)::int AS n
      FROM solicitudes s
      WHERE s.estado IN ('COTIZADA','ASIGNADA','EN_PROCESO','FINALIZADA')
        AND NOT EXISTS (
          SELECT 1 FROM cotizaciones c WHERE c.id_solicitud = s.id_solicitud
        )
    `),
    0,
  );

  agregar(
    "Solicitudes ASIGNADA o posterior sin orden",
    await contar(`
      SELECT count(*)::int AS n
      FROM solicitudes s
      WHERE s.estado IN ('ASIGNADA','EN_PROCESO','FINALIZADA')
        AND NOT EXISTS (
          SELECT 1 FROM ordenes_trabajo o WHERE o.id_solicitud = s.id_solicitud
        )
    `),
    0,
  );

  agregar(
    "Órdenes sin cotización",
    await contar(`
      SELECT count(*)::int AS n
      FROM ordenes_trabajo o
      WHERE NOT EXISTS (
        SELECT 1 FROM cotizaciones c WHERE c.id_solicitud = o.id_solicitud
      )
    `),
    0,
  );

  agregar(
    "Órdenes FINALIZADA sin fecha_fin o sin materiales",
    await contar(`
      SELECT count(*)::int AS n
      FROM ordenes_trabajo o
      WHERE o.estado = 'FINALIZADA'
        AND (
          o.fecha_fin IS NULL
          OR NOT EXISTS (
            SELECT 1 FROM orden_materiales om
            WHERE om.id_orden_trabajo = o.id_orden_trabajo
          )
        )
    `),
    0,
  );

  agregar(
    "Diagnósticos con máquina distinta a la solicitud",
    await contar(`
      SELECT count(*)::int AS n
      FROM diagnosticos d
      JOIN solicitudes s ON s.id_solicitud = d.id_solicitud
      WHERE d.id_maquina <> s.id_maquina
    `),
    0,
  );

  agregar(
    "Solicitudes con cliente distinto al de la máquina",
    await contar(`
      SELECT count(*)::int AS n
      FROM solicitudes s
      JOIN maquinas m ON m.id_maquina = s.id_maquina
      WHERE s.id_cliente IS DISTINCT FROM m.id_cliente
    `),
    0,
  );

  agregar(
    "Programaciones de otra máquina o inactivas",
    await contar(`
      SELECT count(*)::int AS n
      FROM solicitudes s
      JOIN programaciones_preventivas p ON p.id_programacion = s.id_programacion
      WHERE s.id_maquina <> p.id_maquina OR p.activo = false
    `),
    0,
  );

  agregar(
    "Códigos SOL/COT/OT duplicados",
    await contar(`
      SELECT count(*)::int AS n FROM (
        SELECT codigo FROM solicitudes
        WHERE codigo IS NOT NULL GROUP BY codigo HAVING count(*) > 1
        UNION ALL
        SELECT codigo FROM cotizaciones
        WHERE codigo IS NOT NULL GROUP BY codigo HAVING count(*) > 1
        UNION ALL
        SELECT codigo FROM ordenes_trabajo
        WHERE codigo IS NOT NULL GROUP BY codigo HAVING count(*) > 1
      ) x
    `),
    0,
  );

  agregar(
    "Alertas duplicadas por programación, fecha, destinatario y nivel",
    await contar(`
      SELECT count(*)::int AS n FROM (
        SELECT id_programacion, proximo_mant, destinatario, nivel
        FROM alertas_preventivas
        GROUP BY id_programacion, proximo_mant, destinatario, nivel
        HAVING count(*) > 1
      ) x
    `),
    0,
  );

  agregar(
    "Órdenes CANCELADA con fechas de ejecución",
    await contar(`
      SELECT count(*)::int AS n
      FROM ordenes_trabajo
      WHERE estado = 'CANCELADA'
        AND (fecha_inicio IS NOT NULL OR fecha_fin IS NOT NULL)
    `),
    0,
  );

  agregar(
    "Solicitudes CANCELADA con orden viva",
    await contar(`
      SELECT count(*)::int AS n
      FROM solicitudes s
      JOIN ordenes_trabajo o ON o.id_solicitud = s.id_solicitud
      WHERE s.estado = 'CANCELADA'
        AND o.estado IN ('EN_PROCESO','FINALIZADA')
    `),
    0,
  );

  const maquinasDb = await prisma.maquina.findMany({
    select: { id_maquina: true, horas_uso: true },
  });
  const registrosDb = await prisma.registroUso.groupBy({
    by: ["id_maquina"],
    _sum: { horas: true },
  });
  const sumaPorMaquina = new Map(
    registrosDb.map((r) => [r.id_maquina, Number(r._sum.horas ?? 0)]),
  );

  let horasInconsistentes = 0;
  for (const maquina of maquinasDb) {
    // baseHoras está en décimas; horas_uso y los registros están en horas.
    const esperado =
      (baseHoras.get(maquina.id_maquina) ?? 0) / 10 +
      (sumaPorMaquina.get(maquina.id_maquina) ?? 0);
    if (Math.abs(Number(maquina.horas_uso) - esperado) > 0.05) {
      horasInconsistentes++;
    }
  }

  agregar(
    "Máquinas con horas_uso inconsistente",
    horasInconsistentes,
    0,
  );

  agregar(
    "Meses con solicitudes",
    await contar(`
      SELECT count(DISTINCT date_trunc('month', fecha_recepcion))::int AS n
      FROM solicitudes
    `),
    24,
    "minimo",
  );

  agregar(
    "Estados de solicitud distintos",
    await contar(
      `SELECT count(DISTINCT estado)::int AS n FROM solicitudes`,
    ),
    7,
  );

  agregar(
    "Prioridades distintas",
    await contar(
      `SELECT count(DISTINCT prioridad)::int AS n FROM solicitudes`,
    ),
    3,
  );

  agregar(
    "Tipos de servicio distintos",
    await contar(
      `SELECT count(DISTINCT tipo_servicio)::int AS n FROM solicitudes`,
    ),
    2,
  );

  agregar(
    "Mínimo de órdenes por técnico",
    await contar(`
      SELECT min(c)::int AS n FROM (
        SELECT id_tecnico, count(*)::int AS c
        FROM ordenes_trabajo
        GROUP BY id_tecnico
      ) x
    `),
    15,
    "minimo",
  );

  agregar(
    "Meses con ingresos finalizados",
    await contar(`
      SELECT min(c)::int AS n FROM (
        SELECT date_trunc('month', fecha_fin) AS mes, count(*)::int AS c
        FROM ordenes_trabajo
        WHERE estado = 'FINALIZADA' AND monto > 0
        GROUP BY 1
      ) x
    `),
    1,
    "minimo",
  );

  return chequeos;
}

async function imprimirResumen(): Promise<void> {
  const tablas: Array<[string, () => Promise<number>]> = [
    ["usuarios", () => prisma.usuario.count()],
    ["clientes", () => prisma.cliente.count()],
    ["maquinas", () => prisma.maquina.count()],
    ["materiales", () => prisma.material.count()],
    ["programaciones_preventivas", () => prisma.programacionPreventiva.count()],
    ["alertas_preventivas", () => prisma.alertaPreventiva.count()],
    ["registros_uso", () => prisma.registroUso.count()],
    ["solicitudes", () => prisma.solicitud.count()],
    ["diagnosticos", () => prisma.diagnostico.count()],
    ["cotizaciones", () => prisma.cotizacion.count()],
    ["cotizacion_detalle", () => prisma.cotizacionDetalle.count()],
    ["ordenes_trabajo", () => prisma.ordenTrabajo.count()],
    ["orden_materiales", () => prisma.ordenMaterial.count()],
    ["movimientos_inventario", () => prisma.movimientoInventario.count()],
    ["adjuntos", () => prisma.adjunto.count()],
  ];

  const filas: Array<{ Tabla: string; Filas: number }> = [];
  for (const [tabla, contarTabla] of tablas) {
    filas.push({ Tabla: tabla, Filas: await contarTabla() });
  }
  filas.push({
    Tabla: "TOTAL",
    Filas: filas.reduce((acc, fila) => acc + fila.Filas, 0),
  });

  console.table(filas);
}

// ---------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------

const formateadorAnio = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA,
  year: "numeric",
});

function anioLima(fecha: Date): number {
  return Number(formateadorAnio.format(fecha));
}

/**
 * Asigna códigos correlativos globales con el año del registro, igual que
 * `siguienteCodigo()` en src/lib/codigos.ts. El contador es global; el año solo
 * forma parte del texto.
 */
function asignarCodigos(solicitudes: PlanSolicitud[]): {
  solicitudes: number;
  cotizaciones: number;
  ordenes: number;
} {
  const ordenadas = [...solicitudes].sort(
    (a, b) => a.fecha_recepcion.getTime() - b.fecha_recepcion.getTime(),
  );
  let nSolicitudes = 0;
  let nCotizaciones = 0;
  let nOrdenes = 0;

  for (const solicitud of ordenadas) {
    nSolicitudes++;
    solicitud.codigo = `SOL-${anioLima(solicitud.fecha_recepcion)}-${String(
      nSolicitudes,
    ).padStart(5, "0")}`;

    for (const cotizacion of solicitud.cotizaciones) {
      nCotizaciones++;
      cotizacion.codigo = `COT-${anioLima(cotizacion.fecha)}-${String(
        nCotizaciones,
      ).padStart(5, "0")}`;
    }

    if (solicitud.orden) {
      nOrdenes++;
      solicitud.orden.codigo = `OT-${anioLima(
        solicitud.orden.creado_en,
      )}-${String(nOrdenes).padStart(5, "0")}`;
    }
  }

  return {
    solicitudes: nSolicitudes,
    cotizaciones: nCotizaciones,
    ordenes: nOrdenes,
  };
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "El seed de datos de demostración no puede ejecutarse con NODE_ENV=production",
    );
  }

  const inicio = Date.now();
  console.log(
    `Generando datos de demostración DYD (ancla ${textoFecha(HOY)}, zona ${ZONA})...`,
  );

  const usuarios = await crearUsuarios();
  const clientes = crearClientes();
  const proveedores = crearProveedores();
  const materiales = crearMateriales(proveedores);
  const maquinas = crearMaquinas(clientes);
  const registros = crearRegistrosUso(maquinas, usuarios);
  const programaciones = crearProgramaciones(maquinas);
  const solicitudes = crearSolicitudes(
    clientes,
    maquinas,
    usuarios,
    programaciones,
    materiales,
  );

  aplicarResetPreventivo(solicitudes, programaciones, registros, maquinas);
  asegurarPrioridades(solicitudes, maquinas, programaciones);

  const codigos = asignarCodigos(solicitudes);
  const movimientos = crearMovimientos(solicitudes, materiales, usuarios);
  const adjuntos = crearAdjuntos(solicitudes, usuarios);
  const alertas = crearAlertas(programaciones);

  const baseHoras = new Map(
    maquinas.map((maquina) => [maquina.id_maquina, maquina.baseHorasDecimas]),
  );

  await prisma.$transaction(
    async (tx) => {
      await limpiar(tx);

      await tx.usuario.createMany({ data: usuarios });
      await tx.cliente.createMany({ data: clientes });
      await tx.proveedor.createMany({ data: proveedores });
      await tx.material.createMany({
        data: materiales.map((material) => ({
          id_material: material.id_material,
          codigo: material.codigo,
          nombre: material.nombre,
          unidad: material.unidad,
          stock_actual: material.stock_actual,
          stock_minimo: material.stock_minimo,
          precio_unitario: material.precio_unitario,
          id_proveedor: material.id_proveedor,
          activo: material.activo,
          creado_en: material.creado_en,
          actualizado_en: material.actualizado_en,
        })),
      });
      await tx.maquina.createMany({
        data: maquinas.map((maquina) => ({
          id_maquina: maquina.id_maquina,
          id_cliente: maquina.id_cliente,
          codigo: maquina.codigo,
          nombre: maquina.nombre,
          tipo: maquina.tipo,
          marca: maquina.marca,
          modelo: maquina.modelo,
          nro_serie: maquina.nro_serie,
          es_propia: maquina.es_propia,
          horas_uso: maquina.horas_uso,
          estado: maquina.estado,
          creado_en: maquina.creado_en,
          actualizado_en: maquina.actualizado_en,
        })),
      });

      await insertarLotes(registros, (lote) =>
        tx.registroUso.createMany({
          data: lote.map((registro) => ({
            id_registro_uso: registro.id_registro_uso,
            id_maquina: registro.id_maquina,
            id_usuario_registrado: registro.id_usuario_registrado,
            horas: registro.horas,
            fecha: registro.fecha,
            creado_en: registro.creado_en,
          })),
        }),
      );

      await tx.programacionPreventiva.createMany({ data: programaciones });

      await insertarLotes(solicitudes, (lote) =>
        tx.solicitud.createMany({
          data: lote.map((solicitud) => ({
            id_solicitud: solicitud.id_solicitud,
            codigo: solicitud.codigo,
            id_cliente: solicitud.id_cliente,
            id_maquina: solicitud.id_maquina,
            id_usuario_registrado: solicitud.id_usuario_registrado,
            id_programacion: solicitud.id_programacion,
            tipo_servicio: solicitud.tipo_servicio,
            descripcion: solicitud.descripcion,
            prioridad: solicitud.prioridad,
            estado: solicitud.estado,
            fecha_recepcion: solicitud.fecha_recepcion,
            actualizado_en: solicitud.actualizado_en,
          })),
        }),
      );

      const diagnosticos = solicitudes.flatMap((solicitud) =>
        solicitud.diagnostico ? [solicitud.diagnostico] : [],
      );
      await insertarLotes(diagnosticos, (lote) =>
        tx.diagnostico.createMany({ data: lote }),
      );

      const cotizaciones = solicitudes.flatMap(
        (solicitud) => solicitud.cotizaciones,
      );
      await insertarLotes(cotizaciones, (lote) =>
        tx.cotizacion.createMany({
          data: lote.map((cotizacion) => ({
            id_cotizacion: cotizacion.id_cotizacion,
            codigo: cotizacion.codigo,
            id_solicitud: cotizacion.id_solicitud,
            id_usuario: cotizacion.id_usuario,
            total: cotizacion.total,
            observaciones: cotizacion.observaciones,
            fecha: cotizacion.fecha,
            actualizado_en: cotizacion.actualizado_en,
          })),
        }),
      );

      const detalles = cotizaciones.flatMap(
        (cotizacion) => cotizacion.detalles,
      );
      await insertarLotes(detalles, (lote) =>
        tx.cotizacionDetalle.createMany({ data: lote }),
      );

      const ordenes = solicitudes.flatMap((solicitud) =>
        solicitud.orden ? [solicitud.orden] : [],
      );
      await insertarLotes(ordenes, (lote) =>
        tx.ordenTrabajo.createMany({
          data: lote.map((orden) => ({
            id_orden_trabajo: orden.id_orden_trabajo,
            codigo: orden.codigo,
            id_solicitud: orden.id_solicitud,
            id_diagnostico: orden.id_diagnostico,
            id_tecnico: orden.id_tecnico,
            estado: orden.estado,
            trabajo_realizado: orden.trabajo_realizado,
            monto: orden.monto,
            fecha_inicio: orden.fecha_inicio,
            fecha_fin: orden.fecha_fin,
            creado_en: orden.creado_en,
            actualizado_en: orden.actualizado_en,
          })),
        }),
      );

      const materialesOrden = ordenes.flatMap((orden) => orden.materiales);
      await insertarLotes(materialesOrden, (lote) =>
        tx.ordenMaterial.createMany({ data: lote }),
      );

      await insertarLotes(movimientos, (lote) =>
        tx.movimientoInventario.createMany({ data: lote }),
      );

      await insertarLotes(adjuntos, (lote) =>
        tx.adjunto.createMany({ data: lote }),
      );

      if (alertas.length > 0) {
        await tx.alertaPreventiva.createMany({ data: alertas });
      }

      await ajustarSecuencias(
        tx,
        codigos.solicitudes,
        codigos.cotizaciones,
        codigos.ordenes,
      );
    },
    { maxWait: 30_000, timeout: 300_000 },
  );

  await imprimirResumen();

  const chequeos = await ejecutarSanidad(baseHoras);
  console.table(chequeos);

  const fallidos = chequeos.filter((chequeo) => !chequeo.ok);
  if (fallidos.length > 0) {
    console.error(`\n${fallidos.length} chequeo(s) de sanidad fallaron.`);
    process.exitCode = 1;
  } else {
    console.log("\nTodos los chequeos de sanidad pasaron.");
  }

  console.log(
    `Seed completado en ${((Date.now() - inicio) / 1000).toFixed(1)} s.`,
  );
}

await main()
  .catch((error) => {
    console.error("\nEl seed de datos falló:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
