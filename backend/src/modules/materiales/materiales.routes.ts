import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { validar } from "../../lib/validar.js";
import { requireRol } from "../../middleware/auth.js";
import type { SesionUsuario } from "../../lib/jwt.js";
import { whereRangoFecha, rangosFechaCampos } from "../../lib/filtros.js";
import { generarCodigoMaterial } from "../../lib/codigos.js";

export const materialesRouter = Router();

const soloAdmin = requireRol("ADMINISTRADOR");

const MAXIMO = 99999999.99;

const idSchema = z.object({ id: z.uuid() });

// El stock_actual no se envía aquí: solo cambia mediante movimientos.
// El código se genera automáticamente si no se proporciona.
const crearSchema = z.object({
  codigo: z.string().trim().max(30).optional(),
  nombre: z.string().trim().min(1).max(100),
  unidad: z.string().trim().min(1).max(20),
  stock_minimo: z.number().min(0).max(MAXIMO).optional(),
  precio_unitario: z.number().min(0).max(MAXIMO).nullable().optional(),
  id_proveedor: z.uuid().nullable().optional(),
});

const proveedorSelect = {
  id_proveedor: true,
  razon_social: true,
  activo: true,
} as const;

async function validarProveedor(
  idProveedor: string | null | undefined,
  idActual?: string | null,
): Promise<string | null> {
  if (!idProveedor) return null;

  const proveedor = await prisma.proveedor.findUnique({
    where: { id_proveedor: idProveedor },
    select: { id_proveedor: true, activo: true },
  });

  if (!proveedor) return "Proveedor no encontrado";
  if (!proveedor.activo && idProveedor !== idActual) {
    return "El proveedor está desactivado";
  }

  return null;
}

const actualizarSchema = crearSchema
  .partial()
  .extend({ activo: z.boolean().optional() })
  .refine((datos) => Object.keys(datos).length > 0, {
    message: "Envía al menos un campo",
  });

const listarSchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    activo: z.enum(["true", "false"]).optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    limite: z.coerce.number().int().min(1).max(100).default(20),
  })
  .merge(rangosFechaCampos("creado_en", "actualizado_en"));

const paginacionSchema = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(100).default(20),
});

const movimientoSchema = z.object({
  tipo: z.enum(["ENTRADA", "SALIDA"]),
  cantidad: z.number().positive().max(MAXIMO),
  motivo: z.string().trim().min(1).max(150).optional(),
});

materialesRouter.get("/", async (req, res) => {
  const filtros = validar(listarSchema, req.query, res) as z.output<
    typeof listarSchema
  > & {
    creado_en_desde?: string;
    creado_en_hasta?: string;
    actualizado_en_desde?: string;
    actualizado_en_hasta?: string;
    pagina: number;
    limite: number;
  };
  if (!filtros) return;

  const where = {
    ...(filtros.activo ? { activo: filtros.activo === "true" } : {}),
    ...whereRangoFecha(
      "creado_en",
      filtros.creado_en_desde,
      filtros.creado_en_hasta,
    ),
    ...whereRangoFecha(
      "actualizado_en",
      filtros.actualizado_en_desde,
      filtros.actualizado_en_hasta,
    ),
    ...(filtros.q
      ? {
          OR: [
            { nombre: { contains: filtros.q, mode: "insensitive" as const } },
            { codigo: { contains: filtros.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [materiales, total] = await Promise.all([
    prisma.material.findMany({
      where,
      include: { proveedor: { select: proveedorSelect } },
      orderBy: { nombre: "asc" },
      skip: (filtros.pagina - 1) * filtros.limite,
      take: filtros.limite,
    }),
    prisma.material.count({ where }),
  ]);

  res.json({
    materiales,
    total,
    pagina: filtros.pagina,
    limite: filtros.limite,
  });
});

// Prisma no compara dos columnas entre sí, por eso esta consulta es SQL directo.
// Debe ir antes de "/:id" para que "stock-bajo" no se interprete como un id.
materialesRouter.get("/stock-bajo", async (_req, res) => {
  const materiales = await prisma.$queryRaw<
    Array<{
      id_material: string;
      codigo: string | null;
      nombre: string;
      unidad: string;
      stock_actual: unknown;
      stock_minimo: unknown;
    }>
  >`
    SELECT id_material, codigo, nombre, unidad, stock_actual, stock_minimo
    FROM materiales
    WHERE activo = true AND stock_minimo > 0 AND stock_actual <= stock_minimo
    ORDER BY nombre ASC
  `;

  res.json({ materiales, total: materiales.length });
});

materialesRouter.post("/", soloAdmin, async (req, res) => {
  const datos = validar(crearSchema, req.body, res);
  if (!datos) return;

  const errorProveedor = await validarProveedor(datos.id_proveedor);
  if (errorProveedor) {
    res.status(400).json({ error: errorProveedor });
    return;
  }

  // Si no se proporciona código, generamos uno único de 6 caracteres
  let codigo = datos.codigo;
  if (!codigo) {
    codigo = await generarCodigoMaterial();
  } else {
    const repetido = await prisma.material.findUnique({ where: { codigo } });
    if (repetido) {
      res.status(409).json({ error: "Ya existe un material con ese código" });
      return;
    }
  }

  const data = Object.fromEntries(
    Object.entries({ ...datos, codigo }).filter(([, v]) => v !== undefined),
  ) as any;
  const material = await prisma.material.create({
    data,
    include: { proveedor: { select: proveedorSelect } },
  });
  res.status(201).json({ material });
});

materialesRouter.get("/:id", async (req, res) => {
  const params = validar(idSchema, req.params, res);
  if (!params) return;

  const material = await prisma.material.findUnique({
    where: { id_material: params.id },
    include: { proveedor: { select: proveedorSelect } },
  });

  if (!material) {
    res.status(404).json({ error: "Material no encontrado" });
    return;
  }

  res.json({ material });
});

materialesRouter.patch("/:id", soloAdmin, async (req, res) => {
  const params = validar(idSchema, req.params, res);
  if (!params) return;

  const datos = validar(actualizarSchema, req.body, res);
  if (!datos) return;

  const existente = await prisma.material.findUnique({
    where: { id_material: params.id },
  });

  if (!existente) {
    res.status(404).json({ error: "Material no encontrado" });
    return;
  }

  const errorProveedor = await validarProveedor(
    datos.id_proveedor,
    existente.id_proveedor,
  );
  if (errorProveedor) {
    res.status(400).json({ error: errorProveedor });
    return;
  }

  if (datos.codigo) {
    const repetido = await prisma.material.findUnique({
      where: { codigo: datos.codigo },
    });
    if (repetido && repetido.id_material !== params.id) {
      res.status(409).json({ error: "Ya existe un material con ese código" });
      return;
    }
  }

  const data = Object.fromEntries(
    Object.entries(datos).filter(([, v]) => v !== undefined),
  ) as any;
  const material = await prisma.material.update({
    where: { id_material: params.id },
    data,
    include: { proveedor: { select: proveedorSelect } },
  });
  res.json({ material });
});

materialesRouter.post("/:id/movimientos", soloAdmin, async (req, res) => {
  const params = validar(idSchema, req.params, res);
  if (!params) return;

  const datos = validar(movimientoSchema, req.body, res);
  if (!datos) return;

  const sesion = res.locals.sesion as SesionUsuario;

  const material = await prisma.material.findUnique({
    where: { id_material: params.id },
  });

  if (!material) {
    res.status(404).json({ error: "Material no encontrado" });
    return;
  }

  if (!material.activo) {
    res.status(400).json({ error: "El material está desactivado" });
    return;
  }

  // Todo en una transacción: o se actualiza el stock Y se registra el movimiento, o no se hace nada.
  const resultado = await prisma.$transaction(async (tx) => {
    // En una salida, la condición stock_actual >= cantidad va dentro del propio UPDATE,
    // así dos descuentos simultáneos no pueden dejar el stock en negativo.
    const where =
      datos.tipo === "SALIDA"
        ? { id_material: params.id, stock_actual: { gte: datos.cantidad } }
        : { id_material: params.id };

    const actualizados = await tx.material.updateMany({
      where,
      data:
        datos.tipo === "ENTRADA"
          ? { stock_actual: { increment: datos.cantidad } }
          : { stock_actual: { decrement: datos.cantidad } },
    });

    if (actualizados.count === 0) return null;

    const movimiento = await tx.movimientoInventario.create({
      data: {
        id_material: params.id,
        id_usuario: sesion.id,
        tipo: datos.tipo,
        cantidad: datos.cantidad,
        ...(datos.motivo !== undefined ? { motivo: datos.motivo } : {}),
      },
    });

    const actual = await tx.material.findUnique({
      where: { id_material: params.id },
      select: { stock_actual: true },
    });

    return { movimiento, stock_actual: actual?.stock_actual };
  });

  if (!resultado) {
    res.status(409).json({ error: "Stock insuficiente para esta salida" });
    return;
  }

  res.status(201).json(resultado);
});

materialesRouter.get("/:id/movimientos", async (req, res) => {
  const params = validar(idSchema, req.params, res);
  if (!params) return;

  const paginacion = validar(paginacionSchema, req.query, res);
  if (!paginacion) return;

  const existente = await prisma.material.findUnique({
    where: { id_material: params.id },
  });

  if (!existente) {
    res.status(404).json({ error: "Material no encontrado" });
    return;
  }

  const where = { id_material: params.id };

  const [movimientos, total] = await Promise.all([
    prisma.movimientoInventario.findMany({
      where,
      include: { usuario: { select: { nombres: true, apellidos: true } } },
      orderBy: { fecha: "desc" },
      skip: (paginacion.pagina - 1) * paginacion.limite,
      take: paginacion.limite,
    }),
    prisma.movimientoInventario.count({ where }),
  ]);

  res.json({
    movimientos,
    total,
    pagina: paginacion.pagina,
    limite: paginacion.limite,
  });
});
