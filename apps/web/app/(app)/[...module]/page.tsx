import { ModulePlaceholderView } from "@/components/modules/module-placeholder-view";
import { ModuleView, type ModuleName } from "@/components/modules/module-view";
import { UsersRealView } from "@/components/settings/users-real-view";

const modules = [
  "companies",
  "manifestations",
  "alerts",
  "reports",
  "settings",
  "help",
  "guides",
  "requests",
] as const satisfies readonly ModuleName[];

export default async function ModulePage({
  params,
}: {
  params: Promise<{ module: string[] }>;
}) {
  const { module } = await params;
  const [firstSegment] = module;

  if (module.length === 1 && firstSegment === "users") {
    return <UsersRealView />;
  }

  if (module.length === 1 && (modules as readonly string[]).includes(firstSegment)) {
    return <ModuleView module={firstSegment as ModuleName} />;
  }

  return <ModulePlaceholderView segments={module} />;
}
