import { notFound } from "next/navigation";
import { closedChatInfo, publicOrg } from "@/server/services/public-chat";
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
  const org = await load((await params).slug).catch(() => null);
  return { title: org ? `Atendimento · ${org.name}` : "Atendimento", robots: { index: false } };
}

export default async function ChatPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const org = await load(slug).catch(() => null);
  if (!org) {
    // loja existe, mas o atendimento on-line está fechado: mostra como falar com a loja
    const closed = await closedChatInfo(slug);
    if (!closed) notFound();
    return (
      <main className="grid min-h-screen place-items-center bg-canvas px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center sm:p-8">
          <h1 className="text-xl font-semibold text-ink">O atendimento on-line da {closed.name} está fechado agora</h1>
          <p className="mt-2 text-sm text-ink-2">Fale com a loja por estes canais:</p>
          <ul className="mt-4 space-y-1 text-sm text-ink">
            {closed.email && (
              <li>
                <a href={`mailto:${closed.email}`} className="font-medium text-brand-700 underline">
                  {closed.email}
                </a>
              </li>
            )}
            {closed.phone && <li className="font-medium">{closed.phone}</li>}
            {!closed.email && !closed.phone && <li className="text-ink-3">Procure a loja pelos canais de sempre.</li>}
          </ul>
          {closed.businessHours && <p className="mt-4 text-xs text-ink-3">Horário de atendimento: {closed.businessHours}</p>}
        </div>
      </main>
    );
  }
  return <PublicChat org={{ slug: org.slug, name: org.name, greeting: org.greeting, businessHours: org.businessHours }} />;
}
