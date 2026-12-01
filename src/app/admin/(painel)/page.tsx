import { plain } from "@/server/page";
import { adminOverview } from "@/server/admin/service";
import { OverviewView } from "./OverviewView";
import { readiness } from "@/server/platform/admin-config";

export const metadata = { title: "Visão geral" };

export default async function AdminHome() {
  const [data, ready] = await Promise.all([adminOverview(), readiness()]);
  const setup = { missing: ready.filter((r) => !r.ok && r.level === "obrigatorio").map((r) => r.title) };
  return <OverviewView d={{ ...(plain(data) as unknown as Parameters<typeof OverviewView>[0]["d"]), setup }} />;
}
