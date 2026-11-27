import { notFound } from "next/navigation";
import { publicOrg } from "@/server/services/public-chat";
import { AppError } from "@/server/errors";
import { PublicChat } from "./PublicChat";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  try {
    return await publicOrg(slug);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) return null;
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const org = await load((await params).slug);
  return { title: org ? `Atendimento · ${org.name}` : "Atendimento", robots: { index: false } };
}

export default async function ChatPage({ params }: { params: Promise<{ slug: string }> }) {
  const org = await load((await params).slug);
  if (!org) notFound();
  return <PublicChat org={{ slug: org.slug, name: org.name, greeting: org.greeting, businessHours: org.businessHours }} />;
}
