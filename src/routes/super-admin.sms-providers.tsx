import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoaderCircle, Pencil, Plus, Power, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { SuperAdminBreadcrumbs } from "@/components/layout/SuperAdminBreadcrumbs";
import { SuperAdminLayout } from "@/components/layout/SuperAdminLayout";
import { apiRequest } from "@/lib/api";

type ProviderConfig = Record<string, unknown>;

type SmsProvider = {
  id: string;
  name: string;
  slug: string;
  sender_id?: string | null;
  is_active: boolean;
  is_default: boolean;
  priority: number;
  unit_cost: string;
  currency: string;
  config?: ProviderConfig | null;
};

type ProviderForm = {
  name: string;
  slug: string;
  senderId: string;
  providerType: "uganda" | "rwanda";
  baseUrl: string;
  endpoint: string;
  username: string;
  password: string;
  bearerToken: string;
  apiSecret: string;
  priority: string;
  unitCost: string;
  currency: string;
  isActive: boolean;
  isDefault: boolean;
};

const newProviderForm = (): ProviderForm => ({
  name: "",
  slug: "",
  senderId: "",
  providerType: "uganda",
  baseUrl: "",
  endpoint: "/sms/send",
  username: "",
  password: "",
  bearerToken: "",
  apiSecret: "",
  priority: "1",
  unitCost: "0",
  currency: "UGX",
  isActive: true,
  isDefault: false,
});

const asString = (value: unknown) => (typeof value === "string" ? value : "");

const formFromProvider = (provider: SmsProvider): ProviderForm => {
  const config = provider.config ?? {};
  const type =
    asString(config.provider ?? config.api_type).toLowerCase() === "rwanda" ? "rwanda" : "uganda";
  return {
    name: provider.name,
    slug: provider.slug,
    senderId: provider.sender_id ?? asString(config.sender ?? config.sender_id),
    providerType: type,
    baseUrl: asString(config.base_url ?? config.baseUrl),
    endpoint: asString(config.endpoint ?? config.path) || "/sms/send",
    username: asString(config.username ?? config.user),
    password: "",
    bearerToken: "",
    apiSecret: "",
    priority: String(provider.priority),
    unitCost: provider.unit_cost ?? "0",
    currency: provider.currency || (type === "rwanda" ? "RWF" : "UGX"),
    isActive: provider.is_active,
    isDefault: provider.is_default,
  };
};

const payloadFromForm = (form: ProviderForm) => {
  const config: ProviderConfig = {
    provider: form.providerType,
    api_type: form.providerType,
    base_url: form.baseUrl.trim(),
  };

  if (form.providerType === "rwanda") {
    config.endpoint = form.endpoint.trim() || "/sms/send";
    if (form.bearerToken.trim()) config.bearer_token = form.bearerToken.trim();
    if (form.apiSecret.trim()) config.api_secret = form.apiSecret.trim();
  } else {
    if (form.username.trim()) config.username = form.username.trim();
    if (form.password.trim()) config.password = form.password;
  }

  return {
    name: form.name.trim(),
    slug: form.slug.trim().toLowerCase(),
    sender_id: form.senderId.trim() || null,
    is_active: form.isActive,
    is_default: form.isDefault && form.isActive,
    priority: Number(form.priority) || 1,
    unit_cost: form.unitCost || "0",
    currency: form.currency.trim().toUpperCase(),
    config,
  };
};

export const Route = createFileRoute("/super-admin/sms-providers")({
  component: SmsProvidersPage,
});

function SmsProvidersPage() {
  const [providers, setProviders] = useState<SmsProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<SmsProvider | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<ProviderForm>(newProviderForm);

  const loadProviders = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<SmsProvider[]>("/platform/sms-providers?limit=100", {
        auth: "platform",
      });
      setProviders(Array.isArray(result) ? result : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load SMS providers");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProviders();
  }, [loadProviders]);

  const updateForm = <K extends keyof ProviderForm>(field: K, value: ProviderForm[K]) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const openCreate = () => {
    setEditing(null);
    setForm(newProviderForm());
    setEditorOpen(true);
  };

  const openEdit = (provider: SmsProvider) => {
    setEditing(provider);
    setForm(formFromProvider(provider));
    setEditorOpen(true);
  };

  const closeForm = () => {
    setEditing(null);
    setForm(newProviderForm());
    setEditorOpen(false);
  };

  const saveProvider = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.name.trim() || !form.slug.trim() || !form.baseUrl.trim()) {
      toast.error("Name, slug, and provider URL are required");
      return;
    }
    if (form.providerType === "uganda" && !editing && (!form.username.trim() || !form.password)) {
      toast.error("A username and password are required for a new Uganda provider");
      return;
    }
    if (form.providerType === "rwanda" && !editing && !form.bearerToken.trim()) {
      toast.error("A bearer token is required for a new Rwanda provider");
      return;
    }

    setSaving(true);
    try {
      const payload = payloadFromForm(form);
      if (editing) {
        await apiRequest(`/platform/sms-providers/${editing.id}`, {
          method: "PATCH",
          auth: "platform",
          body: JSON.stringify(payload),
        });
        toast.success("SMS provider updated");
      } else {
        await apiRequest("/platform/sms-providers", {
          method: "POST",
          auth: "platform",
          body: JSON.stringify(payload),
        });
        toast.success("SMS provider added");
      }
      closeForm();
      await loadProviders();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save SMS provider");
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (provider: SmsProvider, active: boolean) => {
    try {
      await apiRequest(`/platform/sms-providers/${provider.id}`, {
        method: "PATCH",
        auth: "platform",
        body: JSON.stringify({ is_active: active, ...(active ? {} : { is_default: false }) }),
      });
      toast.success(active ? "SMS provider enabled" : "SMS provider disabled");
      await loadProviders();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update SMS provider");
    }
  };

  const deleteProvider = async (provider: SmsProvider) => {
    if (!window.confirm(`Delete ${provider.name}? This cannot be undone.`)) return;
    setRemovingId(provider.id);
    try {
      await apiRequest(`/platform/sms-providers/${provider.id}`, {
        method: "DELETE",
        auth: "platform",
      });
      toast.success("SMS provider deleted");
      await loadProviders();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete SMS provider");
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <SuperAdminLayout
      title="SMS Providers"
      subtitle="Configure and control the providers used to send school SMS messages"
      headerExtra={
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
        >
          <Plus className="h-4 w-4" /> Add provider
        </button>
      }
      breadcrumbs={
        <SuperAdminBreadcrumbs
          items={[{ label: "Super Admin", to: "/super-admin" }, { label: "SMS Providers" }]}
        />
      }
    >
      <div className="space-y-6">
        <div className="rounded-xl border border-amber-300/60 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Credentials stay private</p>
          <p className="mt-1">
            Saved passwords, bearer tokens, and API secrets are never shown here. Leave a secret
            field empty when editing to keep its current value.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {providers.length} provider{providers.length === 1 ? "" : "s"} configured
          </p>
          <button
            type="button"
            onClick={() => void loadProviders()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            <RefreshCw className={"h-4 w-4 " + (loading ? "animate-spin" : "")} /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="grid place-items-center py-16 text-muted-foreground">
            <LoaderCircle className="h-6 w-6 animate-spin" />
          </div>
        ) : providers.length === 0 ? (
          <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
            No SMS providers configured yet. Add your first provider to enable SMS delivery.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Type / sender</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Cost</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {providers.map((provider) => {
                  const config = provider.config ?? {};
                  const type = asString(config.provider ?? config.api_type) || "Uganda";
                  return (
                    <tr key={provider.id} className="border-b last:border-0">
                      <td className="px-4 py-4">
                        <div className="font-semibold">{provider.name}</div>
                        <div className="mt-1 font-mono text-xs text-muted-foreground">
                          {provider.slug}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="capitalize">{type}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {provider.sender_id || "No sender ID"}
                        </div>
                      </td>
                      <td className="px-4 py-4">{provider.priority}</td>
                      <td className="px-4 py-4">
                        {provider.unit_cost} {provider.currency}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={
                              "rounded-full px-2 py-1 text-xs font-semibold " +
                              (provider.is_active
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-muted text-muted-foreground")
                            }
                          >
                            {provider.is_active ? "Active" : "Disabled"}
                          </span>
                          {provider.is_default && (
                            <span className="rounded-full bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
                              Default
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(provider)}
                            className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void setActive(provider, !provider.is_active)}
                            className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold"
                          >
                            <Power className="h-3.5 w-3.5" />{" "}
                            {provider.is_active ? "Disable" : "Enable"}
                          </button>
                          <button
                            type="button"
                            disabled={removingId === provider.id}
                            onClick={() => void deleteProvider(provider)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-destructive/40 px-2.5 py-1.5 text-xs font-semibold text-destructive disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {editorOpen && (
          <ProviderEditor
            form={form}
            editing={editing}
            saving={saving}
            onChange={updateForm}
            onCancel={closeForm}
            onSubmit={saveProvider}
          />
        )}
        {!editorOpen && (
          <button
            type="button"
            onClick={openCreate}
            className="rounded-lg border border-dashed px-4 py-3 text-sm font-medium text-muted-foreground hover:bg-muted"
          >
            Add a new SMS provider
          </button>
        )}
      </div>
    </SuperAdminLayout>
  );
}

function ProviderEditor({
  form,
  editing,
  saving,
  onChange,
  onCancel,
  onSubmit,
}: {
  form: ProviderForm;
  editing: SmsProvider | null;
  saving: boolean;
  onChange: <K extends keyof ProviderForm>(field: K, value: ProviderForm[K]) => void;
  onCancel: () => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const inputClass = "mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            {editing ? `Edit ${editing.name}` : "Add SMS provider"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Set the endpoint and credentials supplied by your SMS provider.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md p-2 hover:bg-muted"
          aria-label="Close provider editor"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <form onSubmit={onSubmit} className="space-y-5">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Provider name">
            <input
              value={form.name}
              onChange={(event) => onChange("name", event.target.value)}
              className={inputClass}
              placeholder="Uganda SMS provider"
            />
          </Field>
          <Field label="Slug">
            <input
              value={form.slug}
              onChange={(event) => onChange("slug", event.target.value.replace(/\s+/g, "-"))}
              className={inputClass}
              placeholder="uganda-provider"
            />
          </Field>
          <Field label="Provider type">
            <select
              value={form.providerType}
              onChange={(event) =>
                onChange("providerType", event.target.value as ProviderForm["providerType"])
              }
              className={inputClass}
            >
              <option value="uganda">Uganda / username and password</option>
              <option value="rwanda">Rwanda / bearer token</option>
            </select>
          </Field>
          <Field label="Sender ID">
            <input
              value={form.senderId}
              onChange={(event) => onChange("senderId", event.target.value)}
              className={inputClass}
              placeholder="EducationCare"
            />
          </Field>
          <Field label="Priority">
            <input
              type="number"
              min="1"
              value={form.priority}
              onChange={(event) => onChange("priority", event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Unit cost">
            <input
              type="number"
              min="0"
              step="0.0001"
              value={form.unitCost}
              onChange={(event) => onChange("unitCost", event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Currency">
            <input
              maxLength={3}
              value={form.currency}
              onChange={(event) => onChange("currency", event.target.value.toUpperCase())}
              className={inputClass}
              placeholder="UGX"
            />
          </Field>
          <Field label="Provider base URL" className="md:col-span-2">
            <input
              type="url"
              value={form.baseUrl}
              onChange={(event) => onChange("baseUrl", event.target.value)}
              className={inputClass}
              placeholder="https://provider.example/api"
            />
          </Field>
        </div>
        {form.providerType === "rwanda" ? (
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Endpoint">
              <input
                value={form.endpoint}
                onChange={(event) => onChange("endpoint", event.target.value)}
                className={inputClass}
                placeholder="/sms/send"
              />
            </Field>
            <Field label="Bearer token">
              <input
                type="password"
                autoComplete="new-password"
                value={form.bearerToken}
                onChange={(event) => onChange("bearerToken", event.target.value)}
                className={inputClass}
                placeholder={editing ? "Saved — enter to replace" : "Required"}
              />
            </Field>
            <Field label="API secret (optional)">
              <input
                type="password"
                autoComplete="new-password"
                value={form.apiSecret}
                onChange={(event) => onChange("apiSecret", event.target.value)}
                className={inputClass}
                placeholder={editing ? "Saved — enter to replace" : "Optional"}
              />
            </Field>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Username">
              <input
                value={form.username}
                onChange={(event) => onChange("username", event.target.value)}
                className={inputClass}
                placeholder="Provider username"
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(event) => onChange("password", event.target.value)}
                className={inputClass}
                placeholder={editing ? "Saved — enter to replace" : "Required"}
              />
            </Field>
          </div>
        )}
        <div className="flex flex-wrap gap-5">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => onChange("isActive", event.target.checked)}
            />{" "}
            Active
          </label>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={form.isDefault}
              disabled={!form.isActive}
              onChange={(event) => onChange("isDefault", event.target.checked)}
            />{" "}
            Use as default provider
          </label>
        </div>
        <div className="flex justify-end gap-3 border-t pt-4">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border px-4 py-2 text-sm font-semibold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {editing ? "Save changes" : "Add provider"}
          </button>
        </div>
      </form>
    </section>
  );
}

function Field({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={className}>
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
