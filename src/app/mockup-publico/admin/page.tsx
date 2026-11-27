"use client";

import { useMock } from "@/mockup/store";
import { overviewData } from "@/mockup/admin";
import { OverviewView } from "@/app/admin/(painel)/OverviewView";
import { DemoAdminFrame } from "./_demo";

export default function DemoAdminHome() {
  const { state } = useMock();
  return (
    <DemoAdminFrame>
      <OverviewView d={overviewData(state)} />
    </DemoAdminFrame>
  );
}
