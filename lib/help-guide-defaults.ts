import type { helpGuides } from "@/db/schema";

const stepUpdates: Record<string, Record<string, string>> = {
  "photo-edit": {
    "Para la imagen principal utiliza Elegir foto de perfil. Para la galería utiliza Elegir archivos.": "Usa «Elegir foto de perfil» para la imagen principal o «Elegir fotos» en Fotos de la galería.",
  },
  video: {
    "En Fotos y videos → Elegir archivos, selecciona el video. Se admiten MP4, WebM y MOV compatibles.": "En Videos de la galería pulsa «Elegir videos» y selecciona un MP4, WebM o MOV compatible.",
    "Revisa el clip y su sonido, y activa la marca de agua si la deseas.": "Elige el inicio y el final del clip, revisa su sonido y decide si quieres agregar la marca de agua.",
  },
  "photo-effects": {
    "Los videos tienen marca de agua individual. Los cambios de efectos no modifican automáticamente archivos que ya subiste.": "Selecciona varios videos para aplicarles o quitarles la marca de agua antes de prepararlos. Los cambios se aplican a los archivos que prepares.",
  },
  "admin-bugs": {
    "Abre Testers.": "Abre Testing y elige Reportes de errores.",
  },
  "general-help": {
    "Puedes abrir una guía, seguir sus pasos y navegar a la sección indicada.": "En Explorar guías puedes buscar por categoría, abrir una guía y seguir los pasos sin perder el filtro.",
  },
};

export function currentStockHelpGuide(row: typeof helpGuides.$inferSelect): typeof helpGuides.$inferSelect {
  if (row.updatedBy || row.isDeleted || !row.isPublished) return row;
  const replacements = Object.hasOwn(stepUpdates, row.id) ? stepUpdates[row.id] : undefined;
  if (!replacements) return row;
  let parsed: unknown;
  try { parsed = JSON.parse(row.steps); } catch { return row; }
  if (!Array.isArray(parsed) || !parsed.every((step): step is string => typeof step === "string")) return row;
  const steps = parsed.map(step => Object.hasOwn(replacements, step) ? replacements[step] : step);
  // Refresh the original seed on reads. A saved edit, draft or removal retains
  // its version and customized instructions in both the catalog and editor.
  const oldTesting = row.id === "admin-bugs" && row.linkHref === "/admin/bugs";
  return {
    ...row,
    steps: JSON.stringify(steps),
    linkHref: oldTesting ? "/admin/testing?seccion=bugs" : row.linkHref,
    summary: oldTesting && row.summary === "Testers reúne los reportes de QA y las respuestas del equipo."
      ? "Testing reúne los reportes de QA y las respuestas del equipo." : row.summary,
  };
}
