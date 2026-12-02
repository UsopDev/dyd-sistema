import { z } from "zod";

const texto = (max: number) =>
  z.string().trim().min(1).max(max).nullable().optional();

export const crearProveedorSchema = z.object({
  razon_social: z.string().trim().min(1).max(150),
  ruc: texto(15),
  contacto: texto(100),
  telefono: texto(20),
  email: z.email().max(120).nullable().optional(),
  direccion: texto(200),
});

export const actualizarProveedorSchema = crearProveedorSchema
  .partial()
  .extend({ activo: z.boolean().optional() })
  .refine((datos) => Object.keys(datos).length > 0, {
    message: "Envía al menos un campo",
  });

export const listarProveedoresSchema = z.object({
  q: z.string().trim().max(100).optional(),
  activo: z.enum(["true", "false"]).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(100).default(20),
});

export const idSchema = z.object({ id: z.uuid() });

export type CrearProveedorInput = z.infer<typeof crearProveedorSchema>;
export type ActualizarProveedorInput = z.infer<typeof actualizarProveedorSchema>;
export type ListarProveedoresInput = z.infer<typeof listarProveedoresSchema>;
