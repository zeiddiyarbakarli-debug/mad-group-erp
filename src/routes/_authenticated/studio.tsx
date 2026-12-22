import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";
import { Check, Plus } from "lucide-react";
import { z } from "zod";
import { useAuth } from "@/lib/auth";
import { fs, STAGES, useStudio, type FsProject, type Stage } from "@/lib/studio";
import { useLookups } from "@/lib/modules";
import { cn } from "@/lib/utils";
import { HeaderAction, LoadingState } from "@/components/erp";
import { ModulePage, pageHead } from "@/components/module-kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AssembliesTab } from "@/components/studio/assemblies";
import { BoqTab, useBoq } from "@/components/studio/boq";
import { EngineerTab } from "@/components/studio/engineer";
import { DrawingsTab, useDrawings } from "@/components/studio/drawings";
import { Empty, useRun } from "@/components/studio/kit";
import { AgentDriver } from "@/components/studio/agent";
import { HistoryTab } from "@/components/studio/history";
import { LibraryTab } from "@/components/studio/library";
import { PropertyForm } from "@/components/studio/property";
import { PlanTab, usePlan } from "@/components/studio/plan";
import { ProposalTab } from "@/components/studio/proposal";
import { QualityTab } from "@/components/studio/quality";
import { RoomsTab, useRooms } from "@/components/studio/rooms";
import { ScheduleTab } from "@/components/studio/schedule";
import { SelectionsTab } from "@/components/studio/selections";
import { VisualsTab } from "@/components/studio/visuals";

const Model3D = lazy(() => import("@/components/studio/model3d"));
const Plan3D = lazy(() => import("@/components/studio/plan3d"));

export const Route = createFileRoute("/_authenticated/studio")({
  head: pageHead("Finishing Studio"),
  validateSearch: z.object({ id: z.string().uuid().optional() }),
  component: StudioPage,
});

const STAGE_TAB: Record<Stage, string> = {
  property: "property",
  design: "drawings",
  engineering: "assemblies",
  products: "library",
  specs: "selections",
  boq: "boq",
  visuals: "visuals",
  proposal: "proposal",
};

function StudioPage() {
  const { s } = useStudio();
  const { id } = Route.useSearch();
  return (
    <ModulePage
      roles={["super_admin", "accountant", "engineering_supervisor"]}
      resource="finishing_studio"
      title={s("title")}
      description={s("subtitle")}
    >
      {id ? <Detail id={id} /> : <List />}
    </ModulePage>
  );
}

function List() {
  const { s } = useStudio();
  const { role } = useAuth();
  const navigate = useNavigate();
  const { unitOptions } = useLookups();
  const [creating, setCreating] = useState(false);
  const canWrite = role === "super_admin" || role === "engineering_supervisor";
  const q = useQuery({
    queryKey: ["studio", "projects"],
    queryFn: async () => {
      const { data, error } = await fs
        .from("fs_projects")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as FsProject[];
    },
  });
  const list = q.data ?? [];
  const unitName = (id: string | null) => unitOptions.find((u) => u.value === id)?.label ?? "—";
  return (
    <>
      {canWrite && (
        <HeaderAction>
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" /> {s("newFile")}
          </Button>
        </HeaderAction>
      )}
      {q.isLoading ? (
        <LoadingState />
      ) : list.length === 0 ? (
        <Empty text={s("noFiles")} />
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr>
                {[s("code"), s("fileTitle"), s("unit"), s("client"), s("stage"), s("status")].map(
                  (h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr
                  key={p.id}
                  className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
                  onClick={() => void navigate({ to: "/studio", search: { id: p.id } })}
                >
                  <td className="numeric px-3 py-2" dir="ltr">
                    <a
                      href={`/studio?id=${p.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                      onClick={(e) => e.preventDefault()}
                    >
                      {p.code}
                    </a>
                  </td>
                  <td className="px-3 py-2">{p.title}</td>
                  <td className="px-3 py-2" dir="ltr">
                    {unitName(p.unit_id)}
                  </td>
                  <td className="px-3 py-2">{p.client_name ?? "—"}</td>
                  <td className="px-3 py-2">{s(`st_${p.stage}`)}</td>
                  <td className="px-3 py-2">{s(`stat_${p.status}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{s("newFile")}</DialogTitle>
          </DialogHeader>
          <PropertyForm
            onDone={(newId) => {
              setCreating(false);
              void navigate({ to: "/studio", search: { id: newId } });
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function Detail({ id }: { id: string }) {
  const { s, language } = useStudio();
  const { role } = useAuth();
  const navigate = useNavigate();
  const canWrite = role === "super_admin" || role === "engineering_supervisor";
  const canPrice = role === "super_admin" || role === "accountant";
  const [tab, setTab] = useState("property");
  const run = useRun([
    ["studio", "project", id],
    ["studio", "projects"],
  ]);
  const q = useQuery({
    queryKey: ["studio", "project", id],
    queryFn: async () => {
      const { data, error } = await fs.from("fs_projects").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as FsProject | null;
    },
  });
  const rooms = useRooms(id);
  const drawings = useDrawings(id);
  const boq = useBoq(id);
  const plan = usePlan(id);
  const p = q.data;
  if (q.isLoading) return <LoadingState />;
  if (!p) return <Empty text={s("noFiles")} />;
  const idx = STAGES.indexOf(p.stage);
  const goStage = async (st: Stage) => {
    setTab(STAGE_TAB[st]);
    if (canWrite && p.stage !== st)
      await run(() => fs.from("fs_projects").update({ stage: st }).eq("id", id), false);
  };
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void navigate({ to: "/studio", search: {} })}
        >
          {s("back")}
        </Button>
        <p className="text-sm text-muted-foreground">
          <span className="numeric" dir="ltr">
            {p.code}
          </span>{" "}
          · {p.title} · {s(`stat_${p.status}`)}
        </p>
      </div>
      <ol
        className="card-surface grid grid-cols-4 gap-px overflow-hidden bg-border sm:grid-cols-8"
        aria-label={s("stage")}
      >
        {STAGES.map((st, i) => (
          <li key={st} className="bg-card">
            <button
              type="button"
              onClick={() => void goStage(st)}
              className={cn(
                "flex h-full w-full flex-col items-start gap-1 p-3 text-start text-xs",
                i === idx ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
              aria-current={i === idx ? "step" : undefined}
            >
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full border text-[10px]",
                  i < idx && "bg-foreground text-background",
                  i === idx && "bg-primary text-primary-foreground",
                )}
              >
                {i < idx ? <Check className="size-3" aria-hidden /> : i + 1}
              </span>
              {s(`st_${st}`)}
            </button>
          </li>
        ))}
      </ol>
      <AgentDriver fsId={id} canWrite={canWrite} />
      <Tabs
        value={tab}
        onValueChange={setTab}
        dir={language === "ar" ? "rtl" : "ltr"}
        className="min-w-0"
      >
        <TabsList className="no-print mb-4 h-auto max-w-full justify-start overflow-x-auto">
          {[
            ["property", "tabProperty"],
            ["rooms", "tabRooms"],
            ["plan", "tabPlan"],
            ["drawings", "tabDrawings"],
            ["library", "tabLibrary"],
            ["selections", "tabSelections"],
            ["assemblies", "tabAssemblies"],
            ["boq", "tabBoq"],
            ["schedule", "tabSchedule"],
            ["quality", "tabQuality"],
            ["visuals", "tabVisuals"],
            ["proposal", "tabProposal"],
            ["model3d", "tab3d"],
            ["engineer", "tabEngineer"],
            ["history", "history"],
          ].map(([v, k]) => (
            <TabsTrigger key={v} value={v!}>
              {s(k!)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="property">
          <div className="card-surface p-5">
            <PropertyForm key={p.updated_at} initial={p} locked={!canWrite} />
          </div>
        </TabsContent>
        <TabsContent value="rooms">
          <RoomsTab fsId={id} canWrite={canWrite} />
        </TabsContent>
        <TabsContent value="plan">
          {rooms.data && boq.data ? (
            <PlanTab project={p} rooms={rooms.data} boq={boq.data} canWrite={canWrite} />
          ) : (
            <LoadingState />
          )}
        </TabsContent>
        <TabsContent value="quality">
          <QualityTab
            project={p}
            rooms={rooms.data ?? []}
            boq={boq.data ?? []}
            canWrite={canWrite}
          />
        </TabsContent>
        <TabsContent value="drawings">
          <DrawingsTab fsId={id} canWrite={canWrite} />
        </TabsContent>
        <TabsContent value="library">
          <LibraryTab canWrite={canWrite} canPrice={canPrice} />
        </TabsContent>
        <TabsContent value="selections">
          <SelectionsTab project={p} rooms={rooms.data ?? []} canWrite={canWrite} />
        </TabsContent>
        <TabsContent value="schedule">
          <ScheduleTab project={p} canWrite={canWrite} />
        </TabsContent>
        <TabsContent value="visuals">
          <VisualsTab
            fsId={id}
            rooms={rooms.data ?? []}
            canWrite={canWrite}
            locked={p.status === "converted"}
          />
        </TabsContent>
        <TabsContent value="assemblies">
          <AssembliesTab canWrite={canWrite} />
        </TabsContent>
        <TabsContent value="boq">
          <BoqTab project={p} rooms={rooms.data ?? []} canWrite={canWrite} canPrice={canPrice} />
        </TabsContent>
        <TabsContent value="model3d">
          <Suspense fallback={<LoadingState />}>
            {tab === "model3d" &&
              (plan.data?.plan.rooms.length ? (
                <Plan3D plan={plan.data.plan} fileName={p.code} />
              ) : (
                <Model3D rooms={rooms.data ?? []} />
              ))}
          </Suspense>
        </TabsContent>
        <TabsContent value="engineer">
          <EngineerTab
            project={p}
            rooms={rooms.data ?? []}
            drawings={drawings.data ?? []}
            boq={boq.data ?? []}
            loading={!rooms.data || !drawings.data || !boq.data}
            canWrite={canWrite}
            onOpen={setTab}
          />
        </TabsContent>
        <TabsContent value="history">
          <HistoryTab fsId={id} allowed={role === "super_admin"} />
        </TabsContent>
        <TabsContent value="proposal">
          <ProposalTab
            project={p}
            rooms={rooms.data ?? []}
            drawings={drawings.data ?? []}
            boq={boq.data ?? []}
            canWrite={canWrite}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
