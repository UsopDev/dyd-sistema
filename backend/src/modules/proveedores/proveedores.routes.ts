import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { validar } from "../../lib/validar.js";
import { requireRol } from "../../middleware/auth.js";

export const proveedoresRouter = Router();

const soloAdmin = requireRol("ADMINISTRADOR");

const texto = (max: number) =>
  z.string().trim().min(1).max(max).nullable().optional();

const idSchema = z.object({ id: z.uuid() });

const crearSchema = z.object({
  razon_social: z.string().trim().min(1).max(150),
  ruc: texto(15),
  contacto: texto(100),
  telefono: texto(20),
  email: z.email().max(120).nullable().optional(),
  direccion: texto(200),
});

const actualizarSchema = crearSchema
  .partial()
  .extend({ activo: z.boolean().optional() })
  .refine((datos) => Object.keys(datos).length > 0, {
    message: "Envía al menos un campo",
  });

const listarSchema = z.object({
  q: z.string().trim().max(100).optional(),
  activo: z.enum(["true", "false"]).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(100).default(20),
});

proveedoresRouter.get("/", async (req, res) => {
  const filtros = validar(listarSchema, req.query, res) as z.output<
    typeof listarSchema
  > & {
    pagina: number;
    limite: number;
  };
  if (!filtros) return;

  const where = {
    ...(filtros.activo ? { activo: filtros.activo === "true" } : {}),
    ...(filtros.q
      ? {
          OR: [
            {
              razon_social: {
                contains: filtros.q,
                mode: "insensitive" as const,
              },
            },
            { ruc: { contains: filtros.q, mode: "insensitive" as const } },
            {
              contacto: {
                contains: filtros.q,
                mode: "insensitive" as const,
              },
            },
            { email: { contains: filtros.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [proveedores, total] = await Promise.all([
    prisma.proveedor.findMany({
      where,
      include: { _count: { select: { materiales: true } } },
      orderBy: { razon_social: "asc" },
      skip: (filtros.pagina - 1) * filtros.limite,
      take: filtros.limite,
    }),
    prisma.proveedor.count({ where }),
  ]);

  res.json({
    proveedores,
    total,
    pagina: filtros.pagina,
    limite: filtros.limite,
  });
});

proveedoresRouter.post("/", soloAdmin, async (req, res) => {
  const datos = validar(crearSchema, req.body, res);
  if (!datos) return;

  if (datos.ruc) {
    const repetido = await prisma.proveedor.findUnique({
      where: { ruc: datos.ruc },
    });
    if (repetido) {
      res.status(409).json({ error: "Ya existe un proveedor con ese RUC" });
      return;
    }
  }

  const data = Object.fromEntries(
    Object.entries(datos).filter(([, v]) => v !== undefined),
  ) as any;
  const proveedor = await prisma.proveedor.create({
    data,
    include: { _count: { select: { materiales: true } } },
  });
  res.status(201).json({ proveedor });
});

proveedoresRouter.get("/:id", async (req, res) => {
  const params = validar(idSchema, req.params, res);
  if (!params) return;

  const proveedor = await prisma.proveedor.findUnique({
    where: { id_proveedor: params.id },
    include: {
      _count: { select: { materiales: true } },
      materiales: {
        select: {
          id_material: true,
          codigo: true,
          nombre: true,
          unidad: true,
          stock_actual: true,
          activo: true,
        },
        orderBy: { nombre: "asc" },
        take: 50,
      },
    },
  });

  if (!proveedor) {
    res.status(404).json({ error: "Proveedor no encontrado" });
    return;
  }

  res.json({ proveedor });
});

proveedoresRouter.patch("/:id", soloAdmin, async (req, res) => {
  const params = validar(idSchema, req.params, res);
  if (!params) return;

  const datos = validar(actualizarSchema, req.body, res);
  if (!datos) return;

  const existente = await prisma.proveedor.findUnique({
    where: { id_proveedor: params.id },
  });

  if (!existente) {
    res.status(404).json({ error: "Proveedor no encontrado" });
    return;
  }

  if (datos.ruc) {
    const repetido = await prisma.proveedor.findUnique({
      where: { ruc: datos.ruc },
    });
    if (repetido && repetido.id_proveedor !== params.id) {
      res.status(409).json({ error: "Ya existe un proveedor con ese RUC" });
      return;
    }
  }

  const data = Object.fromEntries(
    Object.entries(datos).filter(([, v]) => v !== undefined),
  ) as any;
  const proveedor = await prisma.proveedor.update({
    where: { id_proveedor: params.id },
    data,
    include: { _count: { select: { materiales: true } } },
  });
  res.json({ proveedor });
});
