import { adminHasCapability, type AdminAccessLevel } from "./admin-permissions.ts";

const sections = [
  { slug: "operacion", label: "Operación", description: "Apertura de perfiles, moderación, planes y modo mantenimiento.", keywords: ["cerrar publicaciones", "pausar recepción de anuncios", "activar mantenimiento", "inauguración"] },
  { slug: "aviso-publico", label: "Aviso del sitio", description: "Cambia el mensaje y la velocidad de la franja +18 de la cabecera pública.", keywords: ["franja roja", "banner", "cabecera", "aviso público", "velocidad del texto"] },
  { slug: "google", label: "Google y medición", description: "Search Console y Google Analytics.", keywords: ["Search Console", "Analytics", "GTM", "medición de visitas", "indexación"] },
  { slug: "x", label: "Inicio con X", description: "Credenciales, estado y requisitos del acceso con X (Twitter).", keywords: ["Twitter", "OAuth", "acceso con redes sociales"] },
  { slug: "apple", label: "Inicio con Apple", description: "Credenciales, secretos y activación del acceso con Apple.", keywords: ["Apple ID", "Apple Developer", "OAuth", "acceso con redes sociales"] },
  { slug: "contacto", label: "Contacto y redes", description: "Soporte principal, WhatsApp del equipo, panel flotante y estadísticas.", keywords: ["cambiar número de WhatsApp", "soporte técnico", "redes sociales", "botón flotante"] },
  { slug: "correo", label: "Configuración de correo", description: "Remitentes, envío, recepción y alertas de moderación.", keywords: ["email transaccional", "remitente", "destinatario", "relay", "Cloudflare Email", "correos automáticos"] },
  { slug: "ayuda", label: "Bot de ayuda beta", description: "Controla la disponibilidad de Ayuda en Mi cuenta.", keywords: ["activar ayuda de usuarios", "buscador gratuito", "Johnny Sins"] },
  { slug: "medios", label: "Fotos de galería", description: "Marca de agua y desenfoque facial para futuras fotos públicas.", keywords: ["marca de agua", "difuminar caras", "desenfoque de rostros", "watermark"] },
] as const;

export function visibleAdminSettingsSections(admin: { accessLevel: AdminAccessLevel; isProtectedOwner?: boolean }) {
  if (!adminHasCapability(admin, "settings.manage")) return [];
  return sections.filter(section => section.slug !== "aviso-publico" || adminHasCapability(admin, "announcement.manage"));
}
