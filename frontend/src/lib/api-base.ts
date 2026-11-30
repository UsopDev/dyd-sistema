const base = import.meta.env.VITE_API_BASE || "/api";

/** Base de la API sin barra final. En producción apunta al backend en Render. */
export const API_BASE = base.replace(/\/+$/, "");

/** Une la base con una ruta de la API (siempre empieza con "/"). */
export function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}
