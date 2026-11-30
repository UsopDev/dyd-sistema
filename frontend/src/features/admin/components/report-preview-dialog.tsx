import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Printer,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface ReportPreviewDialogProps {
  open: boolean;
  title: string;
  subtitle?: string;
  fileName: string;
  url: string | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
}

/**
 * Visor de vista previa de reportes.
 *
 * El PDF se muestra en un iframe con un blob URL (mismo origen), así que
 * Imprimir actúa sobre el documento y no sobre la página de la aplicación.
 */
export function ReportPreviewDialog({
  open,
  title,
  subtitle,
  fileName,
  url,
  loading,
  error,
  onRetry,
  onClose,
}: ReportPreviewDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const focoAnteriorRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    focoAnteriorRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;

      const panel = panelRef.current;
      if (!panel) return;

      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((elemento) => elemento.offsetParent !== null);

      if (focusables.length === 0) return;

      const primero = focusables[0];
      const ultimo = focusables[focusables.length - 1];

      if (event.shiftKey && document.activeElement === primero) {
        event.preventDefault();
        ultimo.focus();
      } else if (!event.shiftKey && document.activeElement === ultimo) {
        event.preventDefault();
        primero.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    const temporizador = window.setTimeout(() => panelRef.current?.focus(), 30);

    return () => {
      window.clearTimeout(temporizador);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflowAnterior;
      focoAnteriorRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const imprimir = () => {
    const ventana = iframeRef.current?.contentWindow;

    if (ventana) {
      try {
        ventana.focus();
        ventana.print();
        return;
      } catch {
        // Si el navegador bloquea la impresión del iframe, se abre el PDF.
      }
    }

    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  const descargar = () => {
    if (!url) return;

    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = fileName;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
  };

  const abrirEnPestana = () => {
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-stretch justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center sm:p-4">
      <button
        type="button"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
        aria-label="Cerrar vista previa"
        tabIndex={-1}
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-preview-title"
        tabIndex={-1}
        className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-2xl outline-none sm:h-[92vh] sm:max-h-[92vh] sm:w-[min(1280px,96vw)] sm:rounded-2xl sm:ring-1 sm:ring-slate-900/10"
      >
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <FileText className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="report-preview-title"
                  className="truncate text-sm font-bold tracking-tight text-slate-900 sm:text-base"
                >
                  {title}
                </h2>
                <Badge variant="info" className="shrink-0">
                  PDF
                </Badge>
              </div>
              {subtitle && (
                <p className="mt-0.5 truncate text-[11px] text-slate-500 sm:text-xs">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto sm:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={imprimir}
              disabled={!url || loading}
            >
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Imprimir</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={descargar}
              disabled={!url || loading}
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Descargar</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={abrirEnPestana}
              disabled={!url || loading}
            >
              <ExternalLink className="h-4 w-4" />
              <span className="hidden md:inline">Abrir en pestaña</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Cerrar vista previa"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <div className="relative min-h-0 flex-1 bg-slate-100">
          {loading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-50/90 px-6 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              <div>
                <p className="text-sm font-semibold text-slate-700">
                  Generando vista previa…
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Estamos preparando el PDF con el período seleccionado.
                </p>
              </div>
            </div>
          )}

          {error && !loading && (
            <div
              role="alert"
              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-100">
                <AlertTriangle className="h-6 w-6" />
              </span>
              <div className="max-w-md">
                <p className="text-sm font-semibold text-slate-800">
                  No se pudo generar la vista previa
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {error}
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                Reintentar
              </Button>
            </div>
          )}

          {url && !error && (
            <iframe
              ref={iframeRef}
              src={`${url}#view=FitH`}
              title={`Vista previa: ${title}`}
              className="h-full w-full border-0 bg-white"
            />
          )}

          {!url && !loading && !error && (
            <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-slate-400">
              Sin vista previa disponible.
            </div>
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-500 sm:px-5">
          <span className="truncate">
            Si el PDF no se muestra, usá “Abrir en pestaña”.
          </span>
          <span className="hidden shrink-0 font-medium text-slate-400 sm:inline">
            {fileName}
          </span>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
