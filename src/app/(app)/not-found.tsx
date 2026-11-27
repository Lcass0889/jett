import { SearchX } from "lucide-react";
import { ButtonLink, Card, EmptyState } from "@/components/ui";

export default function NotFound() {
  return (
    <Card className="mx-auto mt-10 max-w-lg">
      <EmptyState icon={<SearchX className="size-5" />} title="Registro não encontrado" description="Ele não existe ou não pertence à sua organização." action={<ButtonLink href="/">Voltar ao Dashboard</ButtonLink>} />
    </Card>
  );
}
