import type { Metadata } from 'next';
import { LegalPage } from '@/app/legal/LegalPage';
import { LegalDocumentContent,LegalInline } from '@/app/legal/LegalDocumentContent';
import { getPublishedLegalDocument } from '@/lib/legal-documents';
import { informationPageMetadata } from '@/lib/information-seo';
import { CHILEAN_ID_UPLOAD_GUIDANCE } from '@/lib/identity-document-copy';
export const dynamic='force-dynamic';
export async function generateMetadata():Promise<Metadata>{return informationPageMetadata('privacidad');}

export default async function Page() {
  const { document, version, updatedAt } = await getPublishedLegalDocument('privacy');
  return <LegalPage
    eyebrow="DOCUMENTACIÓN LEGAL"
    title={document.title}
    version={version}
    updatedAt={updatedAt}
    summary={document.summary ? <p><LegalInline text={document.summary} /></p> : undefined}
    notice={document.notice ? <LegalInline text={document.notice} /> : undefined}
  >
    <LegalDocumentContent document={document} sectionNote={{
      sectionId: 'documentos',
      content: <p className="legal-callout"><strong>Antes de adjuntar el carnet.</strong> {CHILEAN_ID_UPLOAD_GUIDANCE}</p>,
    }} />
  </LegalPage>;
}
