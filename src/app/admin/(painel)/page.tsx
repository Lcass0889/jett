import { plain } from "@/server/page";
import { adminOverview } from "@/server/admin/service";
import { OverviewView } from "./OverviewView";

export const metadata = { title: "Visão geral" };

export default async function AdminHome() {
  const data = await adminOverview();
  return <OverviewView d={plain(data) as unknown as Parameters<typeof OverviewView>[0]["d"]} />;
}
