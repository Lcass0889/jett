import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getSession()) redirect("/");
  const { next } = await searchParams;
  const demo = process.env.DEMO_LOGIN === "true" && process.env.NODE_ENV !== "production";
  return <LoginForm next={next && next.startsWith("/") && !next.startsWith("//") ? next : "/"} demo={demo} />;
}
