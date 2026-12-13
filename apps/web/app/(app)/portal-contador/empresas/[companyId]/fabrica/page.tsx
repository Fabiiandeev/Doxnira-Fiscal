import { ContadorFabricaView } from "@/components/fabrica/contador-fabrica-view";

export const metadata = {
  title: "Portal do Contador — Fábrica (Somente Leitura)",
};

export default async function PortalContadorEmpresaFabricaPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const { companyId } = await params;
  return <ContadorFabricaView companyId={companyId} />;
}
