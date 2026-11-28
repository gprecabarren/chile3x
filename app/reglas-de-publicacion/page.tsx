import type { Metadata } from "next";
import { LegalPage } from "@/app/legal/LegalPage";
import { readPublicationRules } from "@/lib/publication-rules";
import { getSiteSettings } from "@/lib/site-settings";
import { informationPageMetadata } from "@/lib/information-seo";
import { CHILEAN_ID_UPLOAD_GUIDANCE } from "@/lib/identity-document-copy";

export async function generateMetadata(): Promise<Metadata> { return informationPageMetadata('reglas'); }

export const dynamic = "force-dynamic";

export default async function PublishingRulesPage() {
  const settings = await getSiteSettings();
  const rules = readPublicationRules(settings.publication_rules);
  const verificationRule = rules.find(rule => rule.title === "Verificación opcional");
  return <LegalPage eyebrow="MODERACIÓN" title="Reglas de publicación">
    {rules.map((rule, index) => <section key={`${index}-${rule.title}`}><h2>{index + 1}. {rule.title}</h2><p>{rule.body}</p>{rule === verificationRule && !rule.body.includes(CHILEAN_ID_UPLOAD_GUIDANCE) && <p>{CHILEAN_ID_UPLOAD_GUIDANCE}</p>}</section>)}
    {!verificationRule && <section><h2>Antes de adjuntar el carnet</h2><p>{CHILEAN_ID_UPLOAD_GUIDANCE}</p></section>}
  </LegalPage>;
}
