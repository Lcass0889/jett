import { NextResponse } from "next/server";
import { destroyAdminSession } from "@/server/admin/auth";

export async function POST() {
  await destroyAdminSession();
  return NextResponse.json({ ok: true });
}
