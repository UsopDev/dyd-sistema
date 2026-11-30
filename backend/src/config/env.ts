import { z } from "zod";

// CORS_ORIGIN acepta uno o varios orígenes separados por coma.
// Se normalizan los espacios y la barra final para que coincidan con el header Origin.
const origenesCors = z
  .string()
  .optional()
  .transform((valor) => {
    const origenes = valor
      ?.split(",")
      .map((origen) => origen.trim().replace(/\/+$/, ""))
      .filter(Boolean);

    return origenes?.length ? origenes : undefined;
  })
  .pipe(z.array(z.string().url()).optional());

const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_MINUTES: z.coerce.number().int().positive().default(15),
  CORS_ORIGIN: origenesCors,
  FRONTEND_URL: z.string().url().optional(),
});

const result = schema.safeParse(process.env);

if (!result.success) {
  console.error(
    "Variables de entorno inválidas:",
    z.treeifyError(result.error),
  );
  process.exit(1);
}

export const env = result.data;
