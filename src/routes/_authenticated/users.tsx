import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Plus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createManagedUser } from "@/lib/users.functions";
import { roleLabels, useLanguage } from "@/lib/i18n";
import type { AppRole } from "@/lib/auth";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const roles: AppRole[] = ["super_admin", "accountant", "engineering_supervisor", "site_engineer", "contractor", "craftsman", "client"];
export const Route = createFileRoute("/_authenticated/users")({ head: () => ({ meta: [{ title: "Users & Roles | MAD Group" }, { name: "description", content: "Admin-managed ERP accounts and client unit links." }, { property: "og:title", content: "MAD Group Users & Roles" }, { property: "og:description", content: "Secure account administration." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: UsersPage });
function UsersPage() {
  const { t, language, localize } = useLanguage();
  const queryClient = useQueryClient();
  const createUser = useServerFn(createManagedUser);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AppRole>("site_engineer");
  const [unitId, setUnitId] = useState("");
  const query = useQuery({ queryKey: ["users"], queryFn: async () => { const [profiles, userRoles, units, links] = await Promise.all([supabase.from("profiles").select("*").order("full_name"), supabase.from("user_roles").select("*"), supabase.from("units").select("*").order("unit_number"), supabase.from("unit_clients").select("*")]); for (const result of [profiles, userRoles, units, links]) if (result.error) throw result.error; return { profiles: profiles.data ?? [], roles: userRoles.data ?? [], units: units.data ?? [], links: links.data ?? [] }; } });
  const submit = async (event: FormEvent) => { event.preventDefault(); setSaving(true); try { await createUser({ data: { fullName, email, password, role, ...(role === "client" ? { unitId } : {}) } }); toast.success(t("userCreated")); setOpen(false); setFullName(""); setEmail(""); setPassword(""); await queryClient.invalidateQueries({ queryKey: ["users"] }); } catch { toast.error(t("error")); } finally { setSaving(false); } };
  if (query.isLoading) return <LoadingState />;
  if (query.isError || !query.data) return <ErrorState retry={() => void query.refetch()} />;
  return <><PageHeader eyebrow="ADMIN · 06" title={t("users")} description={t("loginHint")} actions={<Button onClick={() => setOpen(true)}><Plus className="size-4" />{t("addUser")}</Button>} /><div className="card-surface divide-y">{query.data.profiles.map((profile) => { const userRole = query.data.roles.find((item) => item.user_id === profile.id)?.role; const link = query.data.links.find((item) => item.client_id === profile.id); const unit = query.data.units.find((item) => item.id === link?.unit_id); return <div key={profile.id} className="flex items-center gap-3 p-4"><div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted"><UserRound className="size-4" /></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{profile.full_name}</p><p className="mt-1 text-[10px] text-muted-foreground">{userRole ? roleLabels[userRole]?.[language] : t("noRole")}</p></div>{unit && <span className="numeric text-xs font-semibold">{unit.unit_number}</span>}<StatusBadge status={profile.active ? "approved" : "rejected"} /></div>; })}</div><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>{t("addUser")}</DialogTitle></DialogHeader><form onSubmit={submit} className="space-y-4"><div className="space-y-2"><Label>{t("fullName")}</Label><Input required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} /></div><div className="space-y-2"><Label>{t("email")}</Label><Input required type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></div><div className="space-y-2"><Label>{t("temporaryPassword")}</Label><Input required type="password" minLength={10} dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} /></div><div className="space-y-2"><Label>{t("role")}</Label><Select value={role} onValueChange={(value) => setRole(value as AppRole)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{roles.map((item) => <SelectItem key={item} value={item}>{roleLabels[item]?.[language]}</SelectItem>)}</SelectContent></Select></div>{role === "client" && <div className="space-y-2"><Label>{t("linkUnit")}</Label><Select value={unitId} onValueChange={setUnitId} required><SelectTrigger><SelectValue placeholder={t("selectUnit")} /></SelectTrigger><SelectContent>{query.data.units.filter((unit) => !query.data.links.some((link) => link.unit_id === unit.id)).map((unit) => <SelectItem key={unit.id} value={unit.id}>{unit.unit_number}</SelectItem>)}</SelectContent></Select></div>}<Button type="submit" className="w-full" disabled={saving || (role === "client" && !unitId)}>{saving ? t("saving") : t("createUser")}</Button></form></DialogContent></Dialog></>;
}
