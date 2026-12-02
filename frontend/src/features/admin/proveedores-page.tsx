import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Eye, Loader2, Pencil, Plus, Power, Truck } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { mensajeDeError } from "@/lib/http";
import { formatCantidad, formatFecha } from "@/lib/format";
import {
  useActualizarProveedor,
  useCrearProveedor,
  useProveedorDetalle,
  useProveedores,
} from "@/features/admin/hooks/use-admin-queries";
import { useDebouncedValue } from "@/features/admin/hooks/use-debounced-value";
import { ConfirmDialog } from "@/features/admin/components/confirm-dialog";
import { DataTable, type Column } from "@/features/admin/components/data-table";
import {
  FiltersBar,
  SearchFilter,
  SelectFilter,
} from "@/features/admin/components/filters";
import { FormField } from "@/features/admin/components/form-field";
import { Modal } from "@/features/admin/components/modal";
import { DetailField } from "@/features/admin/components/states";
import { TablePagination } from "@/features/admin/components/table-pagination";
import type { Proveedor, ProveedorPayload } from "@/types/admin";

const LIMITE = 20;

const proveedorSchema = z.object({
  razon_social: z
    .string()
    .trim()
    .min(1, "La razón social es obligatoria")
    .max(150, "Máximo 150 caracteres"),
  ruc: z.string().trim().max(15, "Máximo 15 caracteres").optional(),
  contacto: z.string().trim().max(100, "Máximo 100 caracteres").optional(),
  telefono: z.string().trim().max(20, "Máximo 20 caracteres").optional(),
  email: z
    .union([z.literal(""), z.email("Ingresá un correo válido")])
    .optional(),
  direccion: z.string().trim().max(200, "Máximo 200 caracteres").optional(),
  activo: z.boolean().optional(),
});

type ProveedorFormValues = z.infer<typeof proveedorSchema>;

const VACIOS: ProveedorFormValues = {
  razon_social: "",
  ruc: "",
  contacto: "",
  telefono: "",
  email: "",
  direccion: "",
  activo: true,
};

function textoONull(valor?: string): string | null {
  const limpio = valor?.trim();
  return limpio ? limpio : null;
}

function ProveedorFormDialog({
  open,
  proveedor,
  onClose,
}: {
  open: boolean;
  proveedor: Proveedor | null;
  onClose: () => void;
}) {
  const crear = useCrearProveedor();
  const actualizar = useActualizarProveedor();
  const { toast } = useToast();
  const editando = Boolean(proveedor);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProveedorFormValues>({
    resolver: zodResolver(proveedorSchema),
    defaultValues: VACIOS,
  });

  useEffect(() => {
    if (!open) return;

    reset(
      proveedor
        ? {
            razon_social: proveedor.razon_social,
            ruc: proveedor.ruc ?? "",
            contacto: proveedor.contacto ?? "",
            telefono: proveedor.telefono ?? "",
            email: proveedor.email ?? "",
            direccion: proveedor.direccion ?? "",
            activo: proveedor.activo,
          }
        : VACIOS,
    );
  }, [open, proveedor, reset]);

  const onSubmit = handleSubmit(async (values) => {
    const payload: ProveedorPayload = {
      razon_social: values.razon_social.trim(),
      ruc: textoONull(values.ruc),
      contacto: textoONull(values.contacto),
      telefono: textoONull(values.telefono),
      email: textoONull(values.email),
      direccion: textoONull(values.direccion),
      ...(editando ? { activo: values.activo } : {}),
    };

    try {
      if (proveedor) {
        await actualizar.mutateAsync({ id: proveedor.id_proveedor, payload });
        toast({
          title: "Proveedor actualizado",
          description: payload.razon_social,
          variant: "success",
        });
      } else {
        await crear.mutateAsync(payload);
        toast({
          title: "Proveedor creado",
          description: payload.razon_social,
          variant: "success",
        });
      }
      onClose();
    } catch (error) {
      toast({
        title: "No se pudo guardar el proveedor",
        description: mensajeDeError(error),
        variant: "error",
      });
    }
  });

  const guardando = isSubmitting || crear.isPending || actualizar.isPending;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editando ? "Editar proveedor" : "Nuevo proveedor"}
      description={
        editando
          ? "Actualizá los datos de contacto del proveedor."
          : "Registrá una empresa que abastece de materiales al taller."
      }
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={guardando}
          >
            Cancelar
          </Button>
          <Button type="submit" form="proveedor-form" disabled={guardando}>
            {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
            {editando ? "Guardar cambios" : "Crear proveedor"}
          </Button>
        </>
      }
    >
      <form
        id="proveedor-form"
        onSubmit={onSubmit}
        className="grid gap-4 sm:grid-cols-2"
      >
        <FormField
          label="Razón social"
          htmlFor="razon_social"
          error={errors.razon_social?.message}
          required
          className="sm:col-span-2"
        >
          <Input
            id="razon_social"
            placeholder="Suministros Industriales S.A.C."
            {...register("razon_social")}
          />
        </FormField>

        <FormField label="RUC" htmlFor="ruc" error={errors.ruc?.message}>
          <Input id="ruc" placeholder="20512345678" {...register("ruc")} />
        </FormField>

        <FormField
          label="Contacto"
          htmlFor="contacto"
          error={errors.contacto?.message}
        >
          <Input
            id="contacto"
            placeholder="Nombre del contacto"
            {...register("contacto")}
          />
        </FormField>

        <FormField
          label="Teléfono"
          htmlFor="telefono"
          error={errors.telefono?.message}
        >
          <Input
            id="telefono"
            placeholder="+51 999 999 999"
            {...register("telefono")}
          />
        </FormField>

        <FormField label="Correo" htmlFor="email" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            placeholder="ventas@proveedor.com"
            {...register("email")}
          />
        </FormField>

        <FormField
          label="Dirección"
          htmlFor="direccion"
          error={errors.direccion?.message}
          className="sm:col-span-2"
        >
          <Textarea
            id="direccion"
            rows={2}
            placeholder="Av. Industrial 123, Lima"
            {...register("direccion")}
          />
        </FormField>

        {editando && (
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-2">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              {...register("activo")}
            />
            Proveedor activo
          </label>
        )}
      </form>
    </Modal>
  );
}

export function ProveedoresPage() {
  const [pagina, setPagina] = useState(1);
  const [q, setQ] = useState("");
  const [activo, setActivo] = useState("");
  const qDebounced = useDebouncedValue(q);
  const { toast } = useToast();

  useEffect(() => {
    setPagina(1);
  }, [qDebounced, activo]);

  const consulta = useProveedores({
    q: qDebounced || undefined,
    activo: activo || undefined,
    pagina,
    limite: LIMITE,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [proveedorEditando, setProveedorEditando] =
    useState<Proveedor | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [proveedorAConfirmar, setProveedorAConfirmar] =
    useState<Proveedor | null>(null);

  const detalle = useProveedorDetalle(detalleId);
  const actualizar = useActualizarProveedor();
  const proveedores = consulta.data?.proveedores ?? [];
  const total = consulta.data?.total ?? 0;

  const abrirCrear = () => {
    setProveedorEditando(null);
    setFormOpen(true);
  };

  const abrirEditar = (proveedor: Proveedor) => {
    setProveedorEditando(proveedor);
    setFormOpen(true);
  };

  const alternarActivo = async () => {
    if (!proveedorAConfirmar) return;

    try {
      await actualizar.mutateAsync({
        id: proveedorAConfirmar.id_proveedor,
        payload: { activo: !proveedorAConfirmar.activo },
      });
      toast({
        title: proveedorAConfirmar.activo
          ? "Proveedor desactivado"
          : "Proveedor reactivado",
        description: proveedorAConfirmar.razon_social,
        variant: "success",
      });
      setProveedorAConfirmar(null);
    } catch (error) {
      toast({
        title: "No se pudo cambiar el estado",
        description: mensajeDeError(error),
        variant: "error",
      });
    }
  };

  const columnas: Column<Proveedor>[] = [
    {
      key: "razon_social",
      header: "Proveedor",
      cell: (proveedor) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-slate-900">
            {proveedor.razon_social}
          </p>
          <p className="text-xs text-slate-400">
            {proveedor.email ?? "Sin correo"}
          </p>
        </div>
      ),
    },
    {
      key: "ruc",
      header: "RUC",
      cell: (proveedor) => proveedor.ruc ?? "—",
    },
    {
      key: "contacto",
      header: "Contacto",
      cell: (proveedor) => (
        <div>
          <p>{proveedor.contacto ?? "—"}</p>
          <p className="text-xs text-slate-400">{proveedor.telefono ?? ""}</p>
        </div>
      ),
    },
    {
      key: "materiales",
      header: "Materiales",
      cell: (proveedor) => (
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <Truck className="h-3.5 w-3.5 text-slate-400" />
          {proveedor._count?.materiales ?? 0}
        </span>
      ),
    },
    {
      key: "activo",
      header: "Estado",
      cell: (proveedor) => (
        <Badge variant={proveedor.activo ? "success" : "neutral"}>
          {proveedor.activo ? "Activo" : "Inactivo"}
        </Badge>
      ),
    },
    {
      key: "acciones",
      header: "",
      headerClassName: "text-right",
      className: "text-right",
      cell: (proveedor) => (
        <div
          className="flex items-center justify-end gap-1"
          onClick={(event) => event.stopPropagation()}
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDetalleId(proveedor.id_proveedor)}
            aria-label={`Ver ${proveedor.razon_social}`}
          >
            <Eye className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => abrirEditar(proveedor)}
            aria-label={`Editar ${proveedor.razon_social}`}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setProveedorAConfirmar(proveedor)}
            aria-label={
              proveedor.activo ? "Desactivar proveedor" : "Reactivar proveedor"
            }
          >
            <Power className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Proveedores"
        description="Empresas que abastecen de materiales al taller."
      >
        <Button type="button" onClick={abrirCrear}>
          <Plus className="h-4 w-4" />
          Nuevo proveedor
        </Button>
      </PageHeader>

      <GlassCard className="p-4">
        <FiltersBar>
          <SearchFilter
            value={q}
            onChange={setQ}
            placeholder="Buscar por razón social, RUC o contacto"
          />
          <SelectFilter
            value={activo}
            onChange={setActivo}
            placeholder="Todos los estados"
            options={[
              { value: "true", label: "Activos" },
              { value: "false", label: "Inactivos" },
            ]}
          />
        </FiltersBar>
      </GlassCard>

      <GlassCard className="overflow-hidden">
        <DataTable
          columns={columnas}
          rows={proveedores}
          getRowKey={(proveedor) => proveedor.id_proveedor}
          loading={consulta.isLoading}
          error={
            consulta.error
              ? mensajeDeError(
                  consulta.error,
                  "No se pudieron cargar los proveedores",
                )
              : null
          }
          onRetry={() => void consulta.refetch()}
          onRowClick={(proveedor) => setDetalleId(proveedor.id_proveedor)}
          emptyTitle="Todavía no hay proveedores"
          emptyDescription="Registrá el primer proveedor para asociarlo a los materiales del inventario."
          footer={
            <TablePagination
              pagina={pagina}
              limite={LIMITE}
              total={total}
              onPageChange={setPagina}
              cargando={consulta.isFetching}
            />
          }
        />
      </GlassCard>

      <ProveedorFormDialog
        open={formOpen}
        proveedor={proveedorEditando}
        onClose={() => setFormOpen(false)}
      />

      <Modal
        open={Boolean(detalleId)}
        onClose={() => setDetalleId(null)}
        title={detalle.data?.razon_social ?? "Detalle del proveedor"}
        description="Datos de contacto y materiales asociados."
        size="lg"
        footer={
          detalle.data ? (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setDetalleId(null);
                  abrirEditar(detalle.data!);
                }}
              >
                <Pencil className="h-4 w-4" />
                Editar
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => setDetalleId(null)}
              >
                Cerrar
              </Button>
            </>
          ) : null
        }
      >
        {detalle.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 8 }).map((_, indice) => (
              <div key={indice} className="space-y-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-4 w-full max-w-[220px]" />
              </div>
            ))}
          </div>
        ) : detalle.error ? (
          <p className="text-sm text-rose-600">
            {mensajeDeError(detalle.error)}
          </p>
        ) : detalle.data ? (
          <div className="space-y-6">
            <dl className="grid gap-4 sm:grid-cols-2">
              <DetailField label="Razón social">
                {detalle.data.razon_social}
              </DetailField>
              <DetailField label="RUC">
                {detalle.data.ruc ?? "—"}
              </DetailField>
              <DetailField label="Contacto">
                {detalle.data.contacto ?? "—"}
              </DetailField>
              <DetailField label="Teléfono">
                {detalle.data.telefono ?? "—"}
              </DetailField>
              <DetailField label="Correo">
                {detalle.data.email ?? "—"}
              </DetailField>
              <DetailField label="Dirección">
                {detalle.data.direccion ?? "—"}
              </DetailField>
              <DetailField label="Estado">
                <Badge variant={detalle.data.activo ? "success" : "neutral"}>
                  {detalle.data.activo ? "Activo" : "Inactivo"}
                </Badge>
              </DetailField>
              <DetailField label="Alta">
                {formatFecha(detalle.data.creado_en)}
              </DetailField>
            </dl>

            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Materiales que abastece
                </h3>
                <Badge variant="neutral">
                  {detalle.data._count?.materiales ?? 0}
                </Badge>
              </div>

              {detalle.data.materiales && detalle.data.materiales.length > 0 ? (
                <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {detalle.data.materiales.map((material) => (
                    <li
                      key={material.id_material}
                      className="flex items-center justify-between gap-3 px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {material.nombre}
                        </p>
                        <p className="text-xs text-slate-400">
                          {material.codigo ?? "Sin código"} · {material.unidad}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm tabular-nums text-slate-600">
                          {formatCantidad(material.stock_actual)} {material.unidad}
                        </span>
                        {!material.activo && (
                          <Badge variant="neutral">Inactivo</Badge>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
                  Este proveedor todavía no tiene materiales asociados.
                </p>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(proveedorAConfirmar)}
        onClose={() => setProveedorAConfirmar(null)}
        onConfirm={() => void alternarActivo()}
        title={
          proveedorAConfirmar?.activo
            ? "Desactivar proveedor"
            : "Reactivar proveedor"
        }
        description={
          proveedorAConfirmar?.activo
            ? `El proveedor "${proveedorAConfirmar?.razon_social}" quedará inactivo. Los materiales que ya lo tienen asignado se conservan, pero no podrá asignarlo a materiales nuevos.`
            : `El proveedor "${proveedorAConfirmar?.razon_social}" volverá a estar activo y podrá asociarse a nuevos materiales.`
        }
        confirmLabel={
          proveedorAConfirmar?.activo ? "Desactivar" : "Reactivar"
        }
        danger={proveedorAConfirmar?.activo}
        loading={actualizar.isPending}
      />
    </div>
  );
}
