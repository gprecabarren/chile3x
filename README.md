# Chile3X

Chile3X es un directorio nacional para adultos en Chile. Reúne anuncios de Escort, Agencia y Arriendo, con publicación moderada, cobertura por región y ciudad, filtros, canales de contacto y herramientas operativas para anunciantes y administración.

El proyecto está construido para operar en Cloudflare con Workers, D1 y R2, sin depender de WordPress ni de un hosting tradicional.

Para continuar el desarrollo desde este repositorio: [mapa de arquitectura y flujos](docs/mapa-desarrollo.md), [esquema completo de D1](docs/esquema-base-datos.md) e [inventario de rutas](docs/rutas-aplicacion.md). Leer también [AGENTS.md](AGENTS.md). Cada publicación en Cloudflare debe corresponder a un commit enviado a GitHub; comprobar ambas partes antes de darla por terminada.

Revisión del 24 de octubre: [formularios, fechas de viaje, paneles y WhatsApp en escritorio](docs/qa-paneles-viajes-2026-10-24.md). Las fechas nuevas se validan con el día de Chile tanto en el navegador como al guardar; los viajes terminados se conservan como datos privados y dejan de anunciarse como próximas visitas.

Actualización del 25 de octubre: [muestras privadas y seguimiento de contacto](docs/qa-muestras-2026-10-25.md). El mapa de desarrollo describe enlaces persistentes, papelera, galería compartida y conversión con autorización de un Escort adicional.

Actualización del 26 de octubre: [filtros y copia de enlaces, presentación compartida de muestras y equilibrio móvil](docs/qa-muestras-perfil-movil-2026-10-26.md).

Revisión adicional del 26 de octubre: [galería compartida, papelera, presencia e indexación](docs/qa-muestras-seo-2026-10-26.md). Incluye contraste directo con Search Console; distinguir el informe histórico de la inspección y la prueba en tiempo real.

Revisión legal del 26 de octubre: [textos, respaldo técnico y brechas de privacidad](docs/revision-legal-y-respaldo-tecnico-2026-10-26.md). La revisión `2026.10.26.1` mantiene el editor administrativo y prepara pagos futuros; su migración conserva historial, borradores y personalizaciones. La preparación local no acredita una publicación en D1 ni un despliegue.

Revisión del 27 de octubre: [paneles, herramientas de fotos, acceso y muestras](docs/qa-paneles-medios-acceso-2026-10-27.md). Documenta la corrección del cambio de contraseña administrativo, los efectos y el borrado de fotos para todos los roles, la edición normal con reemplazo pendiente, la presentación compartida de muestras y la exclusión de contactos administrativos de las métricas. La verificación local y la publicación se registran por separado.

Actualización del 28 de octubre: [recorte de video e invitaciones administrativas](docs/qa-recorte-acceso-2026-10-28.md). El gestor compartido permite elegir inicio y final antes de cargar un video; las invitaciones comprueban la cuenta personal de GitHub, conservan la verificación de correo mediante OAuth y permiten corregir el usuario antes del primer ingreso.

Revisión posterior del 28 de octubre: [cambio de cuenta de GitHub y creadores de muestras](docs/qa-sesiones-creadores-2026-10-28.md). El acceso normal también muestra el selector de cuentas; el reintento explícito cierra la sesión local y descarta el intento OAuth anterior. Las muestras identifican a su creador y permiten filtrar por él junto con los demás criterios.

Revisión del 29 de octubre: [marca de agua masiva y separación de fotos/videos](docs/qa-medios-lotes-2026-10-29.md). Las opciones de archivos seleccionados incluyen videos para la marca de agua; el gestor compartido separa ambas secciones de carga y conserva el recorte al cambiar efectos.

Orden de galería del 29 de octubre: [controles compartidos de izquierda/derecha](docs/qa-orden-galeria-2026-10-29.md) para cuenta normal, administración y muestras, con persistencia por tipo y protección de ediciones pendientes.

Moderación del 29 de octubre: [aprobación desde previsualización y editores](docs/qa-moderacion-medios-2026-10-29.md), con revisión explícita y visibilidad administrativa de pendientes incluso después de publicar.

Carga múltiple del 30 de octubre: [arrastre de archivos, pasos, biblioteca privada y acciones de muestras](docs/qa-carga-multiple-2026-10-30.md). La selección es local hasta confirmar cada sección; fotos y videos privados también se gestionan por separado.

Muestras vigentes sin vencimiento automático. Comparte `/ficha-escort` para recibir los datos de un perfil con Turnstile y revisarlos en `/admin/muestras/fichas-formulario`. Los formularios y perfiles compartidos admiten un segundo WhatsApp opcional. Consulta el [mapa técnico de muestras](docs/mapa-desarrollo.md#contenido-exclusivo-y-muestras).

Agencias del 31 de octubre: [titularidad, gestión y vinculación a cuentas](docs/qa-agencias-2026-10-31.md). Se separan el Escort personal, perfiles en custodia de una agencia e invitaciones con permisos revocables; el panel incluye flujos y límites por tipo.

<!-- TECHNICAL_HANDOFF_START -->
## Guía técnica de traspaso — 24 de octubre de 2026

Esta sección reúne la arquitectura general, navegación, configuración, seguridad, criterios visuales, pruebas e historial técnico necesario para continuar el mantenimiento. El historial anterior se conserva más abajo, sin borrar notas ni decisiones previas.

**Alcance real:** es una revisión dirigida de los puntos de entrada y contratos compartidos, acompañada de un inventario de archivos versionados y del historial de Git. **No es una auditoría exhaustiva línea por línea**, una certificación de seguridad ni una especificación de todos los procedimientos operativos del negocio. La presencia de una pantalla o un endpoint no demuestra que una integración esté activada o funcionando en producción.

**Base de referencia:** `fec81918fea48b853535e30baae921f907d141d5` (`fec8191`). El inventario histórico de ese commit tiene 887 archivos versionados, 83 páginas `page.tsx`, 121 manejadores `app/api/**/route.ts`, 64 migraciones SQL y 87 archivos `tests/*.test.mjs`. Se inspeccionaron los mensajes de los 257 commits alcanzables desde esa base; no se revisaron los diffs completos de los 257 commits. Estos números no incluyen archivos locales sin seguimiento y no son una promesa de cobertura funcional.

Al preparar esta guía había cambios locales ajenos al README, incluidos archivos del formulario, estilos, pruebas y documentos todavía sin confirmar. **No se incorporan ni se publican por el hecho de añadir esta documentación.** Ver siempre `git status` y `git diff` antes de continuar; una copia local con cambios no es idéntica al código desplegado.

### Índice del traspaso

- [Cómo usar esta guía y qué es fuente de verdad](#handoff-fuentes)
- [Arquitectura, dependencias y árbol de carpetas](#handoff-arquitectura)
- [Mapa de superficies públicas y paneles](#handoff-superficies)
- [Sesiones, permisos y límites de confianza](#handoff-seguridad)
- [Configuración, contenido y metadatos](#handoff-configuracion)
- [Temas, tipografía y responsividad](#handoff-interfaz)
- [Escrituras, concurrencia y respuestas inciertas](#handoff-concurrencia)
- [Caché, recursos y rendimiento](#handoff-cache)
- [Desarrollo, pruebas y despliegue](#handoff-desarrollo)
- [Persistencia, integraciones y recuperación](#handoff-respaldo)
- [Historia desde el inicio y cambios recientes](#handoff-historia)
- [Comprobaciones de esta documentación y pendientes](#handoff-cobertura)

<a id="handoff-fuentes"></a>
### 1. Cómo usar esta guía y qué es fuente de verdad

Para otra persona desarrolladora o un agente de IA:

1. Leer [AGENTS.md](AGENTS.md) completo antes de editar. Contiene las reglas de ambos temas, controles compartidos y composición móvil/escritorio.
2. Identificar rama, commit y cambios locales. No resetear, sobrescribir, limpiar ni incluir trabajo ajeno en un commit.
3. Leer el archivo de la ruta afectada, sus dependencias directas y sus pruebas; no deducir una regla actual solo por una nota histórica.
4. Diferenciar **código implementado**, **valor predeterminado**, **valor guardado en D1**, **secreto configurado** y **función verificada en un despliegue concreto**.
5. Trabajar con fixtures locales desechables. No crear cuentas reales, exportar datos personales, cambiar planes ni ejecutar eliminaciones o migraciones remotas como prueba.
6. Mantener las verificaciones de servidor. Un botón oculto, un campo deshabilitado o `noindex` no son controles de autorización.
7. Entregar cambios acotados con pruebas y límites explícitos; no prometer que se revisó todo el repositorio si solo se inspeccionó una parte.

Orden de referencia: código del commit revisado + migraciones + configuración efectiva del entorno → pruebas y evidencia fechada → esta guía → notas históricas. Las notas de una entrega son evidencia de aquella entrega, no del estado permanente del servicio.

No copiar al README tokens, cookies, contraseñas, documentos privados, volcados SQL, claves de cifrado, archivos de credenciales ni registros con datos personales. El repositorio puede ser público. Los identificadores de recursos no sustituyen credenciales, pero tampoco hace falta repetirlos en documentación narrativa.

<a id="handoff-arquitectura"></a>
### 2. Arquitectura, dependencias y árbol de carpetas

Versiones fijadas en [package.json](package.json), no sugerencias de actualización:

| Pieza | Referencia de esta base | Función técnica |
| --- | --- | --- |
| Node.js | `>=22.13.0` | Herramientas, compilación y scripts locales. |
| Gestor | `pnpm@9.15.5` | Instalación reproducible con lockfile. |
| React / React DOM | `19.2.8` | Componentes y renderizado. |
| API de Next | `16.3.8` | Convenciones App Router, componentes y APIs utilizadas por el código. |
| Vinext / Vite | `0.0.50` / `8.0.16` | Adaptación y compilación para el runtime configurado. No asumir un despliegue estándar de Next en Node o Vercel. |
| TypeScript | `5.9.3` | Contratos estáticos. |
| Drizzle ORM | `0.45.2` | Consultas SQLite sobre D1. |
| Wrangler | `4.92.0` | CLI fijada por el proyecto. |

El resto de dependencias y los once `pnpm.overrides` se consultan en el manifiesto. La resolución exacta está en [pnpm-lock.yaml](pnpm-lock.yaml). No borrar el lockfile ni quitar la instalación congelada para esconder una divergencia de configuración.

```text
app/           Páginas, layouts, componentes, manejadores HTTP y CSS
lib/           Políticas, validaciones y servicios compartidos
worker/        Entrada del runtime, cabeceras, caché y tareas de fondo
db/            Acceso a D1 y esquema tipado
drizzle/       Migraciones SQL y metadatos de migración
public/        Recursos estáticos versionados y fuentes locales
build/         Integración de empaquetado del proyecto
scripts/       Comprobaciones, QA y utilidades; leer antes de ejecutar
tests/         Pruebas automatizadas
docs/          Decisiones, guías y evidencias de entregas
.github/       Automatizaciones versionadas de GitHub
.openai/       Metadatos de hosting, no almacén de secretos
```

Puntos de entrada comprobados:

| Archivo | Responsabilidad |
| --- | --- |
| [vite.config.ts](vite.config.ts) | Plugins Vinext/Vite/Cloudflare, bindings locales y persistencia de Miniflare. |
| [wrangler.json](wrangler.json) | Worker desplegable, recursos, cron y observabilidad. Usa `dist/server/index.js` y `dist/client`. |
| [.openai/hosting.json](.openai/hosting.json) | Mapeo de bindings de hosting (`DB`, `MEDIA`). No contiene los datos del servicio. |
| [build/sites-vite-plugin.ts](build/sites-vite-plugin.ts) | Empaqueta metadatos de hosting y migraciones al terminar la compilación. |
| [worker/index.ts](worker/index.ts) | Recibe HTTP, integra renderizado y expone manejadores de cola, cron y correo. |
| [app/layout.tsx](app/layout.tsx) | Metadatos base, CSS común, selección visual, límites de sesión y elementos globales. |
| [db/index.ts](db/index.ts) | Obtiene el binding D1 y crea el cliente Drizzle, deduplicado por petición. |
| [db/schema.ts](db/schema.ts) | Esquema SQL tipado; no es una copia de los datos guardados. |
| [drizzle.config.ts](drizzle.config.ts) | Generación de migraciones SQLite desde el esquema. |
| [cloudflare-env.d.ts](cloudflare-env.d.ts) | Declaraciones de tipos complementarias del entorno. No aporta credenciales. |

Flujo HTTP general:

```text
Petición → Worker → comprobaciones de sesión / límites / presentación / caché
         → manejador App Router → servicios y políticas → D1 o R2
         → respuesta con cabeceras de seguridad y política de caché
```

Los componentes de cliente no pueden tratarse como una frontera de seguridad. Las decisiones sobre identidad, alcance de datos y permisos deben permanecer en servidor.

<a id="handoff-superficies"></a>
### 3. Mapa de superficies públicas y paneles

Este es un inventario de navegación, no una guía operativa de creación, promoción, aprobación o conversión de anuncios. Los nombres visibles, destinos y condiciones pueden depender de la sesión, capacidades y flags del entorno.

**Área pública:** portada `/`; páginas informativas `/quienes-somos`, `/faq`, `/contacto`, `/terminos`, `/privacidad` y `/reglas-de-publicacion`; noticias `/noticias` y sus artículos; `/novedades`; `/patrocinadores`; directorios y páginas territoriales; rutas públicas de detalle; acceso, registro y recuperación. `app/robots.ts` y `app/sitemap.ts` definen las salidas técnicas de rastreo. No asumir que toda ruta existente se incluye en el sitemap.

**Panel administrativo:** [app/admin/_components.tsx](app/admin/_components.tsx) construye la navegación y consulta capacidades. El mapa visible incluye:

| Sección | Área o ruta de navegación |
| --- | --- |
| Resumen | `/admin` |
| Anuncios | `/admin/anuncios-publicaciones` |
| Muestras privadas | Sección condicional; depende de flags y permisos. |
| Medios | `/admin/medios` |
| Reseñas | `/admin/resenas` |
| Reportes | `/admin/reportes` |
| Testing | `/admin/testing` |
| Cuentas | `/admin/cuentas` |
| Contenido del sitio | `/admin/contenido` |
| Telegram | `/admin/telegram` |
| Actividad | `/admin/actividad` |
| Historial correos | `/admin/correos` |
| Configuración | `/admin/configuracion` |
| Administradores | `/admin/administradores`, no disponible para todos los niveles. |
| Ayuda / foro beta | Visibilidad y acceso sujetos a la configuración y autorización existentes. |

Las tarjetas, avisos y contadores del menú no constituyen autorización. Los accesos directos también deben comprobarse en la página y su API correspondiente.

**Cuenta normal:** [app/mi-cuenta/_components.tsx](app/mi-cuenta/_components.tsx) construye las secciones Mi cuenta, Mis anuncios, Historias, Mensajes, Mi contenido, Mis datos, Favoritos y comentarios, Mis reportes, Telegram, Mis pruebas, Anuncios ocultos y Ayuda. Mis pruebas depende del rol `tester` y Ayuda de su flag. Favoritos y comentarios comparten navegación visual, pero no necesariamente una única URL o consulta. La identidad de la cuenta y la identidad de un registro publicado son entidades diferentes.

No confundir los roles de cuenta con los niveles administrativos. Tampoco confundir acceso GitHub al repositorio con acceso administrativo dentro de la aplicación.

<a id="handoff-seguridad"></a>
### 4. Sesiones, permisos y límites de confianza

Referencias: [lib/auth.ts](lib/auth.ts), [lib/session-policy.ts](lib/session-policy.ts), [worker/session-isolation.ts](worker/session-isolation.ts), [lib/admin-permissions.ts](lib/admin-permissions.ts), [lib/safe-return-to.ts](lib/safe-return-to.ts).

- La cuenta pública y la sesión administrativa tienen cookies distintas. La política de navegador detecta identidades simultáneas o cookies duplicadas en lugar de elegir arbitrariamente una.
- Las cookies de sesión se configuran `HttpOnly`, `Secure`, `SameSite=Lax` y con alcance de ruta. La cookie de coordinación del navegador no es por sí sola una credencial.
- `getCurrentAdmin()` exige una identidad administrativa y consulta la autorización vigente en D1; una sesión previa no debe conservar privilegios revocados.
- `getCurrentUser()` y la identidad restringida para recuperación/verificación no son intercambiables. El bloqueo por verificación de correo se comprueba también en servidor.
- Las mutaciones que usan `assertSameOrigin()` comparan el origen con el de la petición. Esta comprobación no reemplaza autenticación, autorización ni validación del cuerpo.
- Las rutas de retorno se normalizan mediante las funciones `safeAdminReturnTo` y `safeAccountReturnTo`; no aceptar una URL externa enviada por el cliente.
- La autorización administrativa usa capacidades, no solo el nombre visible del nivel. `admins.manage` exige además la condición de propietario protegido.
- Existen niveles `owner`, `administrator`, `moderator`, `editor` y `support`. La matriz exacta está en el archivo de permisos; no duplicarla en componentes con listas independientes.
- Los proveedores de identidad y Turnstile necesitan validación de servidor y configuración externa. Que exista un botón no prueba que el proveedor esté habilitado.

El Worker configura HSTS, `nosniff`, protección de marcos, política de referencia, COOP y CSP. No sustituir esa política por comodines para resolver una integración. La excepción de WebAssembly es acotada; no equivale a habilitar evaluación arbitraria de JavaScript.

Las áreas privadas llevan restricciones de caché e indexación. **`noindex` no vuelve privado un documento**; el control de acceso sigue siendo obligatorio. Las rutas de archivos requieren sus verificaciones de acceso y no deben sustituirse por un bucket público.

Estas son propiedades observadas del diseño, no una conclusión de que no existan vulnerabilidades. Los documentos de identidad, datos de salud, mensajes y evidencias requieren especial cuidado; no copiarlos a incidencias públicas, capturas, fixtures ni conversaciones con otras herramientas.

<a id="handoff-configuracion"></a>
### 5. Configuración, contenido y metadatos

Referencias: [lib/site-settings.ts](lib/site-settings.ts), [lib/admin-content-navigation.ts](lib/admin-content-navigation.ts), [app/admin/contenido/seo/SeoSettingsHelp.tsx](app/admin/contenido/seo/SeoSettingsHelp.tsx).

`siteSettingDefaults` contiene respaldos de instalación, **no necesariamente los valores efectivos del sitio**. Los cambios administrativos se guardan en D1. No reescribir una buena configuración pública para que coincida con el código predeterminado.

Contenido del sitio está dividido en dos grupos visuales: **Textos e imágenes** y **SEO y buscadores**. El índice principal no es otra pestaña equivalente a sus hijos; el selector activo elige la ruta más específica. La versión móvil utiliza un selector nativo agrupado.

| Editor general | Responsabilidad y límites |
| --- | --- |
| Inicio · dos diseños | Valores de texto y metadatos de cada diseño, separados dentro del formulario. No activa por sí mismo otro tema. |
| Noticias | Editor de artículos y sus metadatos; conserva identidad y URL del artículo. |
| Sitios asociados | Contenido, imágenes y agrupaciones de esa sección. |
| Términos y privacidad | Cuerpo legal por secciones, con borradores y versiones. No confundir con metadatos. |
| FAQ y reglas | Texto visible de preguntas, respuestas y reglas. |
| SEO global e identidad | Respaldos generales, identidad e indexación global. |
| SEO por página | Metadatos de las seis páginas informativas admitidas. No es un editor libre de cualquier ruta. |

El cuerpo visible de Quiénes somos no tiene un editor equivalente al de metadatos en la entrega de referencia; su presencia en SEO por página **no significa que se pueda editar allí todo su contenido**. Consultar el componente público antes de prometer esa función.

Prioridad de metadatos que no debe confundirse:

- `/` utiliza los textos SEO del **diseño de Home activo**. Sus metadatos propios tienen prioridad sobre el título y descripción globales.
- El título global es un respaldo para páginas sin título propio; no es un segundo título del Home.
- El H1 y los párrafos visibles son campos/contenidos distintos del título de pestaña y la descripción para buscadores.
- La indexación global es una política diferente de los textos de respaldo y sí afecta a la portada. Desactivarla no sustituye permisos de acceso.
- El editor informativo permite Contacto, FAQ, Términos, Privacidad, Reglas y Quiénes somos; la consulta de Inicio enlaza a su editor específico.
- Al abrir el editor se cargan los valores efectivos. Quitar una personalización recupera el respaldo de esa página o documento, que no tiene por qué coincidir con el título global.

Referencias de implementación: [lib/information-seo-policy.ts](lib/information-seo-policy.ts), [lib/information-seo.ts](lib/information-seo.ts), [app/admin/contenido/seo/paginas/InformationSeoEditor.tsx](app/admin/contenido/seo/paginas/InformationSeoEditor.tsx).

El puntaje existente es **completitud técnica**, no Rank Math ni una predicción de posiciones. Revisa ocho condiciones de igual peso: título, descripción, canónica estable, HTTPS, título social, descripción social, ruta de imagen admitida y ALT. Un `noindex` intencional no resta puntos. Una ruta permitida puede puntuar aunque el archivo falle al cargar; el error de carga se controla por separado. No hay análisis de palabras clave, densidad, calidad o legibilidad del contenido, ni ese puntaje en todos los formularios globales y de Home.

Canónicas, rutas, sitemap y datos estructurados siguen controlados por el sitio. Las imágenes sociales del editor informativo son recursos raster estáticos del mismo origen; no permite rutas locales del PC, SVG, medios privados ni un servicio de subida integrado.

<a id="handoff-interfaz"></a>
### 6. Temas, tipografía y responsividad

**Dos ejes independientes:** diseño de Home `classic` / `compact` y tema global `classic` / `liquid-glass`. No crear cuatro URLs públicas ni usar selección solo de cliente para representar esas combinaciones.

La presentación la fija el servidor: [worker/site-presentation.ts](worker/site-presentation.ts) prepara cabeceras y revisión de contenido; [lib/home-layout-policy.ts](lib/home-layout-policy.ts) y [lib/site-theme-policy.ts](lib/site-theme-policy.ts) normalizan valores; el layout renderiza la variante correspondiente. Los encabezados suministrados por un visitante no deben escoger una variante interna de caché.

| Recurso compartido | Uso |
| --- | --- |
| [app/globals.css](app/globals.css) | Base, fuente y reglas heredadas compartidas. |
| [app/corner-tokens.css](app/corner-tokens.css) | Radios con escala compartida; no aplicarla dos veces. |
| [app/ActionButton.tsx](app/ActionButton.tsx) | `ActionButton` / `ActionAnchor`; mantener semántica, etiquetas y handlers. |
| [app/action-controls.css](app/action-controls.css) y [app/modern-controls.css](app/modern-controls.css) | Controles y herencia tipográfica común. |
| [app/panel-controls.css](app/panel-controls.css) | Estilo de controles de los paneles. |
| [app/public-controls.css](app/public-controls.css) | Controles del área pública. |
| [app/public-reading.css](app/public-reading.css) | Lectura de páginas informativas, sin aplicar su escala al header. |
| [app/public-desktop.css](app/public-desktop.css) | Composición pública amplia, principalmente desde 1100 px. |
| [app/public-mobile.css](app/public-mobile.css) | Correcciones móviles por debajo de 860 px. |

La fuente global es **DM Sans autohospedada**, familia CSS `DM Sans Chile3X`, con archivo en `public/fonts/`. `--font-site`, `--font-panel` y `--font-display` están unificados. `body *` impone esa familia; código, preformateado, teclas, muestras e IP de sesión mantienen monospace intencionalmente. Un logotipo dentro de una imagen no cambia por esa regla. El archivo histórico de Manrope no demuestra que siga siendo la fuente activa. Tamaños, pesos y cursivas diferentes pueden dar sensación de otra fuente aun siendo la misma familia.

El CSS de Liquid Glass se enlaza **solo** en ese tema. La referencia actual es `GLASS_STYLESHEET` en la política de tema; un cambio en un asset ya desplegado exige nuevo nombre versionado y actualización de esa referencia. No importarlo globalmente ni precargarlo cuando el tema clásico está activo.

Invariantes visuales:

- Menús sin desplazamiento horizontal para ocultar fallos de layout; reflujo antes que recorte.
- Botones de ancho intrínseco salvo los casos móviles definidos; un texto mayor no implica agrandar todo el header.
- No añadir blur, transformaciones o contenedores de recorte al header/sidebar que atrapen diálogos fijos.
- Conservar foco visible, estados deshabilitados, labels y selects nativos.
- Usar los tokens de anchura pública; el contenido de lectura puede acotar su longitud de línea sin volver a una página estrecha completa.
- Probar ambos temas en 320/390 px y los tamaños de escritorio definidos en AGENTS.md, con textos largos, menús abiertos, teclado y escalado del navegador. La emulación en Chrome no prueba Safari en un iPhone físico.

La navegación por anclas del header es temporal: se marca al activar el enlace y se limpia ante desplazamiento manual. Las rutas completas conservan su selección de página. Referencias: [app/directorio/PublicNavigationLink.tsx](app/directorio/PublicNavigationLink.tsx), [lib/anchor-navigation-highlight.ts](lib/anchor-navigation-highlight.ts).

<a id="handoff-concurrencia"></a>
### 7. Escrituras, concurrencia y respuestas inciertas

Los editores administrativos comparten coordinación de revisión. Referencias: [lib/collaboration.ts](lib/collaboration.ts), [app/admin/ReviewScope.tsx](app/admin/ReviewScope.tsx), [worker/admin-mutation-response.ts](worker/admin-mutation-response.ts).

- Una revisión/reserva ayuda a coordinar personas, pero no reemplaza autorización.
- El formulario conserva la revisión leída y el servidor compara con la vigente. Las operaciones protegidas usan guardas y lote atómico; un conflicto responde `409` en vez de sobrescribir silenciosamente.
- Algunos contratos incorporan identificadores o recibos de mutación. Su existencia en un editor no permite asumir idempotencia universal de todas las APIs.
- Un `POST` correcto y la carga de la página destino son eventos diferentes. El adaptador administrativo puede confirmar con JSON y `redirectTo`; el cliente navega después.
- Un timeout o error de renderizado posterior **no demuestra que no se guardó**. Mantener el borrador, consultar la versión actual y no repetir automáticamente una acción incierta.
- Revalidar y auditar las escrituras sensibles en servidor; no aceptar campos extra solo porque el frontend no los dibuja.

Este contrato es especialmente importante cuando varias pestañas o personas editan configuración al mismo tiempo.

<a id="handoff-cache"></a>
### 8. Caché, recursos y rendimiento

[worker/public-cache.ts](worker/public-cache.ts) permite caché de borde solo para documentos HTML anónimos seleccionados. No comparte respuestas con cookies de sesión o `Authorization`, ni payloads RSC como si fueran HTML. La clave incorpora versión de despliegue, revisión de contenido y variantes públicas admitidas. Las respuestas al navegador vuelven a pasar por la política de caché privada/no-store; no confundir caché interna de borde con caché del navegador.

Términos y Privacidad tienen exclusiones explícitas para reflejar publicaciones nuevas. Existen otras exclusiones por ruta; no ampliar la lista de páginas cacheables sin leer la función y sus pruebas. Los recursos estáticos versionados tienen una política diferente de los documentos.

Lecciones de mantenimiento ya implementadas:

- Evitar precarga masiva de rutas RSC desde menús; [app/NavigationLink.tsx](app/NavigationLink.tsx) controla el comportamiento común.
- No añadir una lectura de configuración por componente ni usar caché global de identidad entre visitantes.
- El cliente Drizzle no recibe todo el esquema para habilitar una API relacional que el proyecto no utiliza; no reintroducir trabajo síncrono innecesario en cada petición.
- Los probes heredados de PHP/WordPress, archivos de entorno, `.git`, sourcemaps y rutas internas de desarrollo se rechazan antes del renderizado.
- `build.sourcemap` está desactivado. Las rutas del PC y artefactos de desarrollo no deben terminar en respuestas públicas.
- Diferenciar errores de instalación/lockfile, errores de aplicación y agotamiento de recursos. Un check de build fallido no significa que el último despliegue correcto haya desaparecido.

Los límites y precios de Cloudflare cambian: consultar documentación y uso actual, no convertir una cifra de una entrega antigua en garantía permanente. No contratar ni cambiar el plan como parte automática de una corrección.

<a id="handoff-desarrollo"></a>
### 9. Desarrollo, pruebas y despliegue

Comandos de proyecto, desde una copia de trabajo revisada:

```bash
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm lint
pnpm test
```

`pnpm test` **compila primero** y después ejecuta las pruebas de Node; no es un comando puramente lector. `pnpm build` genera `dist/`; `pnpm db:generate` genera migraciones y debe revisarse por separado. No ejecutar builds concurrentes en el mismo `dist/` ni confundir un resultado anterior con la prueba del último código modificado.

Para D1 local se usa la persistencia de prueba configurada en Vite (`.wrangler/visual-state`). La preparación de una base nueva es una escritura **solo local**, no una orden para producción:

```bash
pnpm exec wrangler d1 migrations apply chile3x-db --local --persist-to .wrangler/visual-state
```

La configuración local de compatibilidad y la de despliegue no son necesariamente iguales. No cambiar la fecha de producción solo para sortear una limitación del runtime instalado en el PC.

Antes de publicar: revisar diff y archivos a incluir; comprobar instalación congelada, tipos, lint, build y pruebas proporcionales; verificar migraciones pendientes sin aplicarlas por intuición; usar fixtures locales y revisar pantallas afectadas. La advertencia de lint de una entrega anterior no implica que no puedan aparecer otras nuevas.

En esta base, `main` está vinculada a Workers Builds. El commit enviado y el despliegue activo deben comprobarse por separado. Un push puede disparar un despliegue: no subir trabajo ajeno ni iniciar además un deploy manual en paralelo.

Comprobaciones de infraestructura de solo lectura:

```bash
pnpm exec wrangler deployments list --config wrangler.json
pnpm exec wrangler versions view VERSION_ID --config wrangler.json
```

El script `pnpm deploy` y el comando remoto de despliegue **sí publican**. Solo usarlos con autorización y después de validar. El comando histórico de Workers Builds usa la configuración raíz con `--keep-vars`; no sustituirla por un archivo generado que duplique bindings. Que `dist/` esté excluido de Git no significa que falte código: se reconstruye en CI.

La verificación mínima posterior debe incluir estado de checks, versión activa y lecturas de rutas afectadas. No copiar una captura o un resultado local como si fuera evidencia de la web publicada.

<a id="handoff-respaldo"></a>
### 10. Persistencia, integraciones y recuperación

| Capa | Qué contiene | ¿Está completamente respaldada por clonar GitHub? |
| --- | --- | --- |
| Git | Fuente, assets estáticos, migraciones, pruebas y documentación confirmados. | Sí para esos archivos, no para trabajo local sin commit. |
| D1 (`DB`) | Datos de aplicación, configuración efectiva, revisiones y registros. | No. El esquema y las migraciones no son los datos vivos. |
| R2 (`MEDIA`) | Archivos subidos y objetos administrados por la aplicación. | No. Sus metadatos en D1 tampoco sustituyen los bytes. |
| Secretos | Credenciales de OAuth, correo, bots, respaldos y otras integraciones. | No deben estar en Git; necesitan recuperación segura separada. |
| Configuración externa | Dominios, permisos de proveedores, webhook, colas, workflows y configuración de build. | Solo parte está declarada en archivos; comprobar el entorno real. |

El Worker expone tareas HTTP, cola, cron y correo. La configuración declara D1, R2, envío de correo, productor/consumidor de Telegram, cola de fallos y cron cada cinco minutos. El cron coordina mantenimiento, retención y reintentos; no suponer que las tareas programadas se ejecutan automáticamente durante cada sesión local de desarrollo.

Las integraciones de identidad, correo, Telegram, medición y copia externa necesitan configuración fuera del código. Las opciones deshabilitadas o preparadas no deben describirse como activas solo por tener una implementación. El envío de correo puede depender del proveedor/relay efectivo; un binding declarado no prueba entregabilidad.

Existe un workflow de copia externa cifrada: [.github/workflows/backup-to-google-drive.yml](.github/workflows/backup-to-google-drive.yml), documentado en [docs/respaldo-google-drive.md](docs/respaldo-google-drive.md). La definición prevé exportación de D1, copia incremental de R2 y manifiestos cifrados; necesita secretos y espacio disponibles. **No se verificó aquí una restauración ni la última ejecución satisfactoria.** Conservar las claves de recuperación fuera del repositorio y probar restauraciones en un entorno aislado antes de considerarlo un respaldo utilizable.

Un rollback de código no revierte automáticamente D1 ni recupera objetos eliminados. No restaurar una base remota, vaciar un bucket ni ejecutar una purga basándose solo en este README.

<a id="handoff-historia"></a>
### 11. Historia desde el inicio y cambios recientes

La historia verificable comienza el **29 de julio de 2026**, commit `d9931f3`. Git es la fuente para fechas y cambios confirmados; una conversación, un screenshot o una tarea pendiente no son un commit.

| Período | Evolución técnica general verificable en el historial |
| --- | --- |
| Julio de 2026 | Arranque del MVP, hosting, bindings D1/R2, administración, autenticación, dominio canónico, páginas públicas y bases de contenido/configuración. |
| Agosto de 2026 | Validaciones y seguridad, automatización de build, noticias, consentimiento de medición, documentos legales, respaldo cifrado y correcciones de móvil/rendimiento. |
| Septiembre de 2026 | Gestión granular de acceso, auditoría, proveedores de identidad, sesiones/dispositivos, integraciones externas, aislamiento de CSS privado y sucesivas correcciones de navegación y ubicación. |
| Octubre de 2026 | Correcciones de carga y sesión, paneles compartidos, coordinación concurrente, recuperación de renderizados, editores de documentos y actualización de interfaz/configuración. |

Entregas recientes que cambian la lectura del historial anterior:

| Commit | Cambio técnico de referencia |
| --- | --- |
| `ab44de9` / `9796fdd` | Coordinación de revisiones administrativas y recuperación de fallos de carga. |
| `5882591` / `9ec0e8e` | Editor legal versionado y ajustes de coordinación sin esconder conflictos de guardado. |
| `57a51fb` | Ajustes de espacios y texto del pie de página; era el último commit previo al bloque del 24 de octubre. |
| `6a16dea` | Sincronización de cambios de interfaz y controles de metadatos informativos acumulados. |
| `060679e` | Registro de despliegue y respaldo del repositorio. |
| `d0ae577` | Orientación de editores, metadatos de Quiénes somos y reparación de instalación reproducible. |
| `fec8191` | Resaltado temporal del ancla del header, explicación de prioridades SEO y puntaje técnico visible. |

Las mejoras de temas, bordes, tipografía, contenido, lectura pública y navegación de las últimas entregas tienen informes fechados, no una lista de pruebas válida para cualquier estado futuro:

- [docs/qa-liquid-glass-2026-10-21.md](docs/qa-liquid-glass-2026-10-21.md)
- [docs/qa-corners-liquid-glass-2026-10-22.md](docs/qa-corners-liquid-glass-2026-10-22.md)
- [docs/qa-sidebar-home-return-2026-10-23.md](docs/qa-sidebar-home-return-2026-10-23.md)
- [docs/qa-escritorio-amplio-2026-10-24.md](docs/qa-escritorio-amplio-2026-10-24.md)
- [docs/qa-header-movil-2026-10-24.md](docs/qa-header-movil-2026-10-24.md)
- [docs/qa-lectura-cobertura-2026-10-24.md](docs/qa-lectura-cobertura-2026-10-24.md)
- [docs/qa-editor-quienes-somos-2026-10-24.md](docs/qa-editor-quienes-somos-2026-10-24.md)
- [docs/qa-ayuda-seo-y-navegacion-2026-10-24.md](docs/qa-ayuda-seo-y-navegacion-2026-10-24.md)

La entrega `fec8191` dejó registradas 451 pruebas aprobadas, 24 recorridos de navegación y 36 vistas de editores. Es evidencia histórica de esa entrega, **no pruebas ejecutadas de nuevo por añadir esta guía**. También dejó una advertencia de lint preexistente indicada en su informe.

Cambios superados que pueden confundir al releer:

- Manrope fue una fuente anterior; la base actual declara DM Sans.
- Hubo respaldo de ubicación por red y pruebas de GPS; la selección territorial posterior documentada es manual.
- El antiguo acceso de fuente preferida de Google no debe reaparecer por copiar una sección vieja.
- Límites de archivos, rutas y disponibilidad de integraciones variaron entre entregas. Para esos contratos consultar política vigente, servidor y pruebas, no el primer número encontrado aquí.
- El fallo de instalación `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH` se corrigió restaurando los once overrides ya resueltos y fijando el gestor; no se solucionó quitando la protección del lockfile.

Para consultar el historial completo y un archivo concreto sin modificar el repositorio:

```bash
git log --reverse --date=short --format="%h %ad %s"
git log --follow -- README.md
git show COMMIT -- RUTA_DEL_ARCHIVO
git status --short
git diff --stat
```

<a id="handoff-cobertura"></a>
### 12. Comprobaciones de esta documentación y pendientes

Esta guía se contrastó con manifiesto/lockfile, configuración de build y runtime, entrada Worker, layout global, acceso a D1, políticas de sesión/permisos/retorno, navegación de ambos paneles, configuración de contenido, política de metadatos informativos, coordinación de escrituras, caché, workflow de respaldo, informes de QA y mensajes del historial de Git.

No se ejecutaron pruebas de aplicación ni se modificaron datos o archivos de negocio para redactarla. No se revisaron semánticamente las 121 APIs ni cada componente, no se confirmaron todas las integraciones externas, no se auditó todo el historial de secretos y no se realizó una restauración. El inventario no debe presentarse como esa auditoría.

Comprobar las referencias nuevas con:

```bash
node scripts/verify-readme-handoff.mjs
```

La comprobación valida enlaces locales y anclas de **esta sección**, consistencia de versiones declaradas y estructura del documento; no certifica el código ni verifica enlaces de toda la documentación histórica. Capturas, fixtures y bases de QA pueden estar excluidos de Git: su mención histórica no garantiza que una persona que clone el repositorio los reciba.

Referencias oficiales para contrastar comandos y configuración:

- [Desarrollo local de D1](https://developers.cloudflare.com/d1/best-practices/local-development/)
- [Comandos de versiones y despliegues de Workers](https://developers.cloudflare.com/workers/wrangler/commands/workers/)
- [Configuración de Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

<!-- TECHNICAL_HANDOFF_END -->

## Notas e historial anteriores conservados

Las secciones siguientes mantienen la documentación anterior. Son una combinación de descripción funcional y entregas históricas; las fechas, versiones, límites y capturas pertenecen a su contexto original. En caso de contradicción, verificar el código y la configuración efectiva en lugar de aplicar automáticamente la nota más antigua.

## Resumen y navegación de Mi cuenta — 10 de octubre de 2026

- Cabecera normal con correo privado en un botón que vuelve a `/mi-cuenta`, truncado con puntos suspensivos si es largo; identidad administrativa conservada. Navegación en dos filas en PC, menú desplegable en móvil. Crear anuncio no ocupa el menú: está al comienzo de Mi cuenta y dentro de Mis anuncios, cuyo acceso salta directamente a esa sección.
- Favoritos y comentarios comparten una sección y dos pestañas alineadas a la izquierda, enlazadas a sus URLs anteriores, conservando avisos, moderación del propietario, retirada de pendientes y marcadores. Favoritos pagina 24 anuncios y solo hidrata esa selección visible, respetando ocultos y cuentas inactivas. Telegram queda con ese nombre en ambos paneles.
- Mi cuenta empieza con correo, estado de verificación y usuario editable directamente, reutilizando el endpoint autenticado, protección de origen, normalización y comprobación de disponibilidad. Solo cambia el usuario de la cuenta, no el correo, rol ni handles de anuncios. Se corrige la validación del mínimo de tres caracteres también en servidor.
- Resumen de mensajes sin leer, comentarios recibidos por revisar, favoritos guardados y comentarios enviados. Los contadores dinámicos comparten el sondeo existente, sin otra consulta periódica. En el inicio las tarjetas reemplazan los avisos duplicados; la advertencia de verificación y los avisos en otras secciones se conservan.
- Anunciantes ven visualizaciones y contactos diarios deduplicados de sus anuncios actuales en 30 días, favoritos y me gusta actuales, medios pendientes y filtros por estado. Cuentas sin anuncios no cargan esos agregados. Tanto el resumen como el detalle usan días de Chile; las interacciones no representan clientes ni mensajes enviados. El contador de pulsaciones brutas de WhatsApp sigue exclusivo de administración.
- Consultas agregadas por propietario, sin datos de visitantes ni consultas por cada anuncio, excluyendo la papelera. Área privada noindex y sin caché compartida; no cambian URLs públicas, canonical ni sitemap. QA HTTP local con dos cuentas desechables `.invalid`, anuncios de los tres tipos, datos ajenos y de papelera; revisión visual a 1440, 1024, 390 y 360 px, incluidas pestañas, menú, editor de usuario y estado vacío. Capturas en `tmp/qa-account-dashboard-pc.png` y `tmp/qa-account-social-mobile.png`.
- Publicado con versión `d8c82b04-faa0-405f-9118-923247748d05`, sin migraciones ni nuevos recursos. Compilación, tipos, lint y 168 pruebas correctos. Comprobación de producción de solo lectura: rutas privadas protegidas, estilos idénticos a los probados, inicio anónimo con canonical conservado y acceso noindex. Las cuentas locales de QA se limpiaron; la prueba responsive fue en Chrome, no en un iPhone físico.
- Refinamiento posterior publicado con versión `f484ae92-71a6-4c51-9d6a-b4d6c0b8262c`: acción superior Crear anuncio, pestañas a la izquierda y correo clickeable en recuadro. 171 pruebas, tipos, lint y build correctos; aviso de correo pendiente comprobado encima del contenido en 13 rutas privadas, y métricas ausentes solo cuando no hay anuncios. Chrome a 1440, 390 y 360 px, incluido correo sintético de 146 caracteres sin desbordes. Capturas `tmp/qa-account-actions-pc.png`, `tmp/qa-account-tabs-left-pc.png` y `tmp/qa-account-long-email-mobile.png`. Estilos publicados comprobados contra el archivo probado; no se modificaron cuentas reales y los fixtures locales se retiraron.

## Medios, mensajería y comentarios — 10 de octubre de 2026

- Se corrige el límite predeterminado de 1 MiB de formularios multipart de vinext que rechazaba incluso un video válido de 1,1 MB. El Worker conserva límites específicos por ruta y responde con JSON controlado; los clientes también entienden respuestas 413 de texto, sin mostrar errores de análisis JSON. Los documentos privados conservan su límite independiente de 15 MB.
- Videos: originales MP4/WebM/MOV/M4V de hasta 50 MB y 10 segundos; preparación local con Mediabunny cargado bajo demanda en el editor. Los archivos compatibles pequeños no se recomprimen, MOV/H.264 se puede remultiplexar y, si hace falta, se convierte a una salida compatible de hasta 8 MB, 30 fps y resolución limitada sin ampliar. Solo el resultado final entra a R2; duración, contenedor y códecs se comprueban de nuevo en el servidor antes de guardarlo. Si el dispositivo no puede decodificar HEVC, se explica la alternativa MP4/H.264 / «Más compatible». No se contrató un servicio de transcodificación ni se guardan originales adicionales. La prueba en Chrome incluyó MOV/HEVC; un iPhone físico con Safari sigue siendo una comprobación independiente.
- Crear usa «Guardar y enviar a revisión» y muestra la confirmación. En la edición normal y administrativa, medios y documentos opcionales preceden al formulario largo; también existe el acceso directo «Fotos y videos». Cambiar/subir/eliminar medios no cambia la publicación del anuncio aprobado: únicamente el archivo nuevo espera revisión y la principal aprobada anterior permanece hasta aprobar el reemplazo. Guardar cambios editoriales sí conserva la moderación habitual. Se preserva el horario heredado si no se cambia al formulario semanal.
- La cabecera de cuentas normales muestra solo el nombre de usuario. Inicio y Mi cuenta avisan de mensajes sin leer y comentarios pendientes del anunciante mediante una consulta agregada autenticada cada 45 segundos, únicamente con la pestaña visible. No se cargan cuerpos ni identidades en esa consulta. El chat identifica el remitente de cada burbuja, el avatar lleva al anuncio y el indicador de la conversación se limpia al leer sin recargar toda la página. La navegación resalta la ruta o ancla real, no el primer enlace fijo.
- Reseñas: solo el propietario del anuncio puede aprobar/rechazar; puede eliminar pendientes o publicados. Administración únicamente consulta/elimina, incluida la cuenta de autor enlazada; sus endpoints rechazan aprobar/rechazar. El autor ve su pendiente en privado y puede retirarlo. Pendientes son consultables solo por autor, anunciante y administración; rechazadas/retiradas/eliminadas dejan de aparecer en los paneles y APIs públicas, con estado interno para resolver carreras concurrentes. Comentarios recibidos/enviados y el panel administrativo paginan en SQL a 50 por página.
- La migración aditiva `0042_reviews_author_history.sql` añade el índice de reseñas por autor y `profile_contact_events.click_count` (histórico inicial = 1). El contador de pulsaciones de WhatsApp aparece solo para administración dentro de la ficha del anuncio. Suma repeticiones sin crear otra fila por navegador/día; el indicador anterior de contactos únicos diarios no cambia. No representa mensajes enviados ni personas únicas; no puede reconstruir las repeticiones anteriores al despliegue.
- Fotos públicas: visor nativo `dialog` sobre el anuncio, imagen completa sin recorte ni ampliación artificial, X, Escape y anterior/siguiente. Bloquea el fondo y restaura desplazamiento/foco al cerrar. Conserva enlaces originales accesibles y rastreables como respaldo sin JavaScript. No modifica títulos, canonical, H1, archivos de imagen ni URLs de fichas.
- Validación: build, TypeScript, ESLint y 163 pruebas automatizadas aprobadas; HTTP local real para videos >1 MiB, documento de 14 MB, permisos, los tres tipos de anuncio, reemplazo/eliminación de fotos, dos cuentas de chat, reseñas privadas/moderación del propietario y 3 pulsaciones de WhatsApp en una fila. Paginación adicional comprobada con 52 comentarios y retiro de esos fixtures. Chrome comprobó PC y móvil sin desbordes, cierre/restauración del visor, remitentes/avatar, contador de lectura y navegación activa. El anuncio real de Nora se verificó después de publicar, sin modificar sus fotos, reseñas ni mensajes.
- Despliegue `b3bb9d6b-71ed-41b8-a03c-c3fac500278c`, migración 0042 aplicada. La guía pública existente fue actualizada con respaldo local, manteniendo título, slug y fecha inicial. Las lecturas anónimas de inicio, Nora y guía conservan canonical/indexabilidad y no incluyen contadores privados ni avisos de cuentas; el procesador de video no se descarga al visitar la ficha pública. Capturas de la ficha publicada en `tmp/nora-photo-viewer-production-20261010.png` y `tmp/nora-photo-viewer-production-mobile-20261010.png`; pruebas privadas usan exclusivamente cuentas locales `.invalid` y archivos sintéticos.

## Verificación provisional de correo y privacidad manual — 9 de octubre de 2026

- El registro público con correo y contraseña crea la sesión inmediatamente y fija 7 días desde el registro para verificar. Mi cuenta muestra un contador y el acceso a `/verificar-correo`. El reenviado tiene un límite persistente de 5 minutos, no prolonga el plazo y no invalida enlaces vigentes. Cada enlace de verificación vence en 24 horas y se consume una sola vez. Google y Apple conservan su comprobación de correo del proveedor cuando están habilitados.
- El vencimiento bloquea en el servidor la navegación y las operaciones de una sesión existente; el cliente también redirige al vencer el plazo o volver a una pestaña suspendida. La verificación, recuperación, salida y recursos necesarios siguen disponibles. No modifica suspensiones voluntarias ni bloqueos administrativos. Las vistas privadas continúan con `noindex`, sin caché compartida; las páginas públicas anónimas conservan su indexación y caché.
- Administración puede filtrar el estado del correo y el método original de registro, ve una tarjeta de bloqueados en `/admin` y puede autorizar una excepción motivada desde una ficha de cuenta. Solo `accounts.manage`; la excepción queda auditada, no verifica el correo ni retira otros bloqueos. Retirarla concede 7 días nuevos. Las cuentas antiguas conservan «registro anterior sin confirmar» cuando no consta el método inicial; Google/Apple vinculados se muestran por separado.
- La migración aditiva `0041_email_verification_grace.sql` concede 7 días nuevos a las cuentas pendientes anteriores, sin bloquearlas retroactivamente. El cron existente de 5 minutos envía hasta 5 recordatorios por ciclo mediante el correo ya configurado; reintenta fallos no más de una vez por hora. El bloqueo no depende de que el correo llegue. No se contrató otro proveedor.
- Después de 31 días contados desde el inicio del bloqueo por correo, el cron mueve hasta 50 anuncios por ciclo a papelera administrativa recuperable (Escort, Agencia y Arriendo). Conserva archivos y estado de moderación; no elimina cuentas, medios ni anuncios definitivamente. Verificar o conceder una excepción evita movimientos nuevos. Si ya están en papelera, primero resolver el bloqueo y luego restaurarlos desde administración.
- Las fotos principales y de galería mantienen el editor manual por arrastre y ahora admiten clic/toque para marcar hasta 10 zonas (caras, tatuajes, etc.). Permite ajustar/quitar cada zona y revisar el resultado local antes de enviarlo. Las zonas manuales sustituyen la detección automática; no se promete anonimato. El enlace del panel de WhatsApp al directorio se muestra en rojo.

## Acceso móvil, cobertura ilustrada y noticias — 7 de octubre de 2026

- Última corrección de cabecera solicitada: se elimina «Iniciar sesión» de la hamburguesa para evitar el duplicado, manteniendo el acceso rápido junto a Regiones y ciudades/Escorts y el botón de PC. Los enlaces de directorio, información y cierre de sesiones del menú permanecen. En escritorio con sesión, el logo queda a la izquierda mediante su margen automático y la identidad, los botones de cierre y Publicar anuncio se agrupan a la derecha con separación fija de 12 px. La regla solo se aplica desde 861 px: no cambia la distribución móvil, los formularios, las autorizaciones ni las consultas.
- Verificación de esa última cabecera: compilación, TypeScript, ESLint y 120 pruebas sin errores; Chrome comprobó administrador local a aproximadamente 1240, 1920, 1024 y 861 px, y cuenta normal con nombre largo en el ancho de escritorio menor. La separación entre identidad/cierre/publicación fue 12 px y no hubo desbordes. Menú anónimo a 360/390 px: un único ingreso visible, sin ingreso en la hamburguesa y cierre mediante Escape conservado. Solo se crearon dos cuentas/sesiones desechables en D1 local; se retiraron junto con sus cookies, sin cerrar la sesión administrativa real. Commit funcional `6f81df4` en `main`; despliegue de Chile3X `ddb8ea09-1e7f-4dff-8c40-62e39d5e7941`. Chrome verificó de nuevo la cabecera publicada con sesión, alineación y separaciones de 12 px. Captura final en `tmp/header-grouped-production-final-20261007.jpg`; prueba móvil en `tmp/header-single-login-mobile-local-20261007.png`. Se restauraron los ajustes temporales de pantalla y se cerró el servidor local. No se modificaron D1 remoto, autorizaciones, analíticas, textos SEO ni el plan.
- Corrección posterior: «Continúa en Chile3X» usa una sección semántica y navegación propias, sin heredar la cuadrícula del footer general. Título y descripción quedan juntos; los cinco accesos se distribuyen en filas en PC y en dos columnas en móvil, con el directorio principal a todo el ancho. Se conservan el H2, los textos y los destinos de los enlaces, sin añadir JavaScript, consultas ni modificar metadatos.
- Nueva prueba visual solicitada por el propietario: fondo nocturno original con una figura adulta ficticia de vestido opaco y contraluz rojo, sin desnudez, sin reutilizar las imágenes de referencia. Usa WebP horizontal de 28,6 KB y un recorte vertical propio de 15,3 KB para móvil, capas de contraste y `object-fit` sin deformación. No cambia textos ni SEO del home, no añade JavaScript ni consultas y conserva la ilustración de Chile y el banner inferior. Prompt completo y procedencia en `docs/hero-night-art.md`. Sustituye únicamente la decisión previa de mantener el hero sin imagen.
- Estas dos correcciones pasaron compilación, TypeScript, ESLint sin advertencias y 119 pruebas. Chrome revisó el fondo local en PC de 1024/1536 px y móvil de 390 px, y el bloque de noticias en PC y móviles de 360/390 px: sin desbordes y con botones de al menos 44 px de altura. La prueba de noticias se creó únicamente en D1 local, no en producción. El runtime local instalado necesita la fecha `2026-05-22` como ajuste de ejecución; la configuración de producción `2026-09-11` no se modifica.
- Ajuste anterior solicitado por el propietario: se restauró el tercer acceso rápido móvil que existía antes, con texto normal y tres columnas a 480 px o menos. En sesión sigue mostrando «Mi cuenta» o «Administración». La repetición de «Iniciar sesión» en la hamburguesa se retira en la última corrección descrita arriba. El botón de PC no se modifica; los enlaces Agencias y Arriendos continúan en el menú de teléfonos pequeños.
- Entrega de estas correcciones: commits `79a9c2d` y `c64d9cb` enviados a `main`; despliegue final de Chile3X `2dca32fc-3b21-4872-9819-100e864d9be3`. Compilación, TypeScript, ESLint y 119 pruebas pasaron. Chrome comprobó el menú anónimo local a 390 px, con los tres accesos rápidos, estilo uniforme, cierre y navegación a `/ingresar`. Se conservó la sesión administrativa real del navegador: no se cerró para hacer la prueba. Chrome revisó la portada y el bloque final de la guía ya publicados en PC y a 390 px, sin desbordes; la comprobación HTTP anónima confirmó el acceso rápido de ingreso, los dos WebP, un H1 por página, canonical, Article/BreadcrumbList y sitemap. Capturas en `tmp/login-menu-mobile-local-20261007.png`, `tmp/hero-night-production-desktop-20261007.png`, `tmp/hero-night-production-mobile-20261007.png`, `tmp/news-next-production-desktop-20261007.png` y `tmp/news-next-production-mobile-20261007.png`. Se retiró la noticia de prueba exclusivamente local, se cerró su servidor y se restauraron los ajustes temporales de Chrome. No se modificaron D1 remoto, analíticas, secretos ni el plan gratuito. No se afirma haber probado Safari/iPhone físico.
- La tarjeta compacta «Encuentra por territorio» incluye una ilustración horizontal transparente de Chile, generada con la herramienta integrada. El PNG de 47,7 KB tiene alternativa WebP de 38,8 KB y dimensiones explícitas. No vuelve la fotografía rechazada del hero; se conservan degradado, H1, cifras territoriales y banner inferior. Detalles en `docs/chile-coverage-art.md`.
- Se publicó `/noticias/como-funciona-chile3x-crear-cuenta-publicar-anuncio`: registro directo y asistido, dos diagramas de seis pasos, revisión separada de anuncio y medios, restricciones, categorías, Online, chat, Telegram, privacidad y gestión de cuenta. No promete gratuidad permanente, resultados ni disponibilidad de Apple. No expone identidades de cuentas con excepciones. Fuente editable en `docs/content`; el contenido publicado se administrará desde el CMS habitual.
- Los cuatro artículos anteriores recibieron enlaces internos HTTPS válidos, aclaraciones y acceso a la guía, conservando sus slugs y fechas originales de publicación. Los cambios editoriales quedaron auditados y respaldados en `tmp/news-before-editorial-*.json`, fuera de Git. Las páginas editoriales muestran autoría de Chile3X y fechas reales; Article, BreadcrumbList, Open Graph y canonical comparten la misma URL.
- `getNewsBySlug` deduplica por petición, no entre usuarios. Se desactiva la precarga especulativa de enlaces editoriales y se reutilizan formateadores de fecha con zona chilena. El sitemap consulta solo URL y fecha de noticias publicadas e indexables, sin cargar sus cuerpos ni portadas. Las guías de ciudad enlazan a la nueva guía y el contexto de Biobío explica la cobertura real sin inventar localidades.
- La revisión se realizó en Chrome, **sin conector Semrush**. El informe del 7 de octubre rastreó 88/100 páginas: 217 referencias internas rotas, 23 páginas con 5XX, 12 referencias rotas en sitemap y una página no rastreable. Las muestras de Concepción, Agencias y la guía nueva respondieron después `200`, incluso con el agente de Semrush en Concepción. Esto no demuestra que los errores del crawler estén resueltos ni que se deba retirar esas URLs del sitemap. El riesgo de CPU documentado abajo continúa pendiente de una solución estructural.
- On Page SEO Checker de Concepción advierte un `403` para su crawler; sus sugerencias generales no constituyen una auditoría completa. La muestra de enlaces externos rotos corresponde a WhatsApp devolviendo `429`; se conserva el contacto. No se rellenan textos por una proporción texto/HTML ni se eliminan `nofollow` legítimos para mejorar una puntuación.
- Estrategia regional recomendada: comparar Sexosur, PubliEscort, El Silencio y Concex para Concepción/Biobío. El rastreo de posición existente muestra posiciones 27–29 para tres variantes de Concepción, con datos de hace 85 horas: no prueba dominio regional de los cuatro competidores ni tráfico real. La selección de competidores del panel **no quedó guardada**: Chrome permitió leer los informes pero los controles de configuración no respondieron. No se modificaron suscripciones, seguridad, analíticas ni Jurisconecta.
- Verificación y entrega: commits funcionales `eed900c` y `63e9dac` enviados a `main`; compilación, TypeScript, ESLint y **117 pruebas** sin errores. Despliegue final de Chile3X `4a20923a-7cc4-4923-9eeb-394a440c143a`. La comprobación posterior validó un H1, canonical, Article/BreadcrumbList, los 17 destinos internos de la guía, el sitemap XML y ambos formatos de la ilustración. Chrome comprobó la portada y la guía publicadas en escritorio y a 390 px reales: sin desbordes, imagen cargada y diagramas de tres columnas en PC/una en móvil. Capturas locales en `tmp/chile-coverage-production-20261007.png`, `tmp/chile-coverage-card-mobile-20261007.png` y `tmp/chile-guide-mobile-final-20261007.png`; no se afirma una prueba física de Safari/iPhone. Se restauraron los ajustes temporales de pantalla de Chrome. El informe detallado de Semrush mostró 85 % de salud; la tarjeta de resumen de 88 % estaba desactualizada. Los errores de rastreo y la configuración pendiente indicados arriba no se presentan como resueltos.

## Portada compacta y contador local — 7 de octubre de 2026

- Se retiró únicamente la fotografía de silueta añadida al banner superior, sus dos WebP y sus estilos de superposición. Vuelve el degradado original; el banner fotográfico inferior sigue intacto. El encabezado principal, los enlaces y los metadatos SEO no cambian.
- La tarjeta «Encuentra por territorio» ya no muestra «COBERTURA INICIAL» ni «Desde Arica hasta Punta Arenas». Usa menos relleno, título y sombra más compactos y dos columnas para las cifras. Regiones y ciudades se calculan con la configuración territorial existente. No añade JavaScript ni llamadas a D1.
- La guía de todas las ciudades/comunas recibe `profiles.length`: no contiene un «12» fijo. Cuenta los anuncios visibles de la página actual, después de filtros y paginación; no promete el total de toda la ciudad si hay otras páginas. La frase del contador se omite cuando no hay resultados, manteniendo la guía local y sus enlaces. Los datos estructurados describen los mismos anuncios renderizados.
- Se conserva la caché anónima existente, de hasta diez minutos; los cambios de publicación pueden tardar ese intervalo en verse sin sesión. Las sesiones privadas siguen fuera de la caché compartida. No requiere migraciones, mayor plan ni recursos nuevos de Cloudflare.
- Verificación: compilación, TypeScript, ESLint y 111 pruebas automatizadas sin errores. Chrome revisó 360/390 px en móvil y 1024/1440 px en escritorio, sin desbordes. En D1 **local**, ocultar/restaurar un anuncio cambió el contador 12 → 11 → 12; se comprobó el singular, la ausencia de la frase con cero resultados y otras ciudades. El estado local fue restaurado; no se modificaron anuncios reales. Se conservaron un único H1, canónicas y JSON-LD.
- Entrega: commit funcional `2af61bd` enviado a `main`; despliegue de Chile3X `dc0e0cdf-1ae6-401d-9f2d-c3a856e690fc`. Portada, CSS nuevo, Concepción, búsqueda vacía y sitemap respondieron `200`. Las 12 publicaciones de Concepción coincidieron con los 12 elementos del JSON-LD; la búsqueda vacía omitió la frase y conservó `noindex, follow`. Chrome confirmó el degradado original y la tarjeta publicada a 390 px reales. No se alteraron analíticas ni se cambió el plan.

## Revisión QA y privacidad de imágenes — 7 de octubre de 2026

- Administración puede «Aprobar todos los archivos» públicos de un anuncio desde su ficha o Medios. Exige permiso de moderación y confirmar que se revisaron los archivos mostrados. Una instantánea impide aprobar archivos de otro anuncio o que hayan sido reemplazados; las nuevas cargas quedan fuera del lote. La transacción mantiene una sola foto principal aprobada y registra auditoría. No publica el anuncio ni aprueba documentos privados o contenido exclusivo. Los lotes se limitan a 20 archivos para respetar los límites de D1; galerías históricas mayores conservan revisión individual.
- Ingreso y recuperación de contraseña usan dos columnas desde 900 px y conservan la disposición móvil, los controles de seguridad, los endpoints y los retornos existentes. Registro ofrece la solicitud por WhatsApp arriba y abajo; los anuncios conservan «Guardar y enviar a revisión» en ambos extremos del mismo formulario. «Iniciar sesión» tiene mayor contraste sin aumentar su letra ni cambiar de posición.
- Arriendos no muestran servicios, atributos personales, tarifas de Escort, plataformas para creadores ni revisión médica. El servidor descarta esos campos aunque se falsifique una petición; la lectura pública filtra también metadatos históricos incompatibles sin borrar registros en masa. La revisión médica sigue disponible para Escort y las características del inmueble, ubicación, precio mensual, horarios y contactos siguen operativas.
- El difuminado ahora se rasteriza dentro del JPEG que se guarda, sin depender de `CanvasRenderingContext2D.filter`, cuya compatibilidad no es uniforme. El detector se carga solo al solicitarlo y procesa la imagen localmente. Si falla, supera veinte segundos de carga o no detecta rostros, no se sube una foto sin difuminar: se ofrecen zonas manuales con selección táctil/mouse o controles de teclado. Estas zonas funcionan sin cargar el detector. Marca de agua y difuminado siguen siendo independientes; en administración se confirma la vista previa antes de reemplazar la imagen. El reemplazo no modifica la aprobación. **Difuminar no garantiza anonimato:** hay que revisar tatuajes, reflejos y demás detalles identificables; la imagen reemplazada no conserva su original en R2.
- En esta entrega se probó una silueta decorativa oscura de [André Eusébio en Unsplash](https://unsplash.com/photos/a-person-with-long-hair-standing-in-the-dark-D_D_36PXm6s), conforme a la [licencia Unsplash](https://unsplash.com/license). **Se retiró posteriormente por preferencia del propietario**, como documenta la sección anterior; ya no se carga en la portada ni se incluyen sus archivos en el despliegue actual.
- Verificación: 109 pruebas automatizadas, TypeScript y ESLint sin errores; pruebas HTTP con sesiones y D1/R2 exclusivamente locales para permisos, origen, instantáneas, aislamiento de nuevas cargas, foto principal única, auditoría, cuentas inactivas, papelera y saneamiento de Arriendos. Chrome comprobó el difuminado automático y manual, el JPEG guardado y el rechazo cuando no hay rostro. Se revisaron PC y anchos móviles de 360/390 px; no se afirma haber probado un iPhone/Safari físico. La aprobación por lote también se ejecutó desde la interfaz móvil de prueba. Los datos desechables se retiraron del entorno local; no se aprobaron ni alteraron fotos reales de producción.
- Entrega: commit funcional `7842874` enviado a `main`; compilación y despliegue de Chile3X `a1a62190-4b72-4574-8563-0c8b1593a371`. Portada, ingreso, recuperación, registro, directorio, sitemap y ambas imágenes nuevas respondieron `200` después del despliegue. Chrome verificó la portada publicada con un único H1 y la navegación de PC sin recortar «Iniciar sesión». No requirió migraciones nuevas, cambio de plan ni recursos de Jurisconecta. La advertencia sobre el presupuesto de CPU de Workers Free de la sección siguiente sigue vigente.

## Directorio y navegación — octubre de 2026

- La cuenta existente `hiragasaito4@hotmail.com` tiene una excepción expresa al cupo de Escort: puede crear anuncios de ese tipo sin límite de cantidad, desde su panel o mediante creación asistida. El permiso exige simultáneamente su ID interno y su correo actual; no se transmite a otra cuenta que reutilice ese correo ni se concede desde un formulario. Las demás cuentas conservan un único Escort fuera de papelera. La migración `0039_scoped_escort_exception.sql` aplica la misma regla en inserciones, cambios de propietario y restauraciones; no borra ni modifica anuncios existentes. La excepción no omite moderación, restricciones de cuentas deshabilitadas, permisos ni límites de medios/almacenamiento. Solo administración sigue pudiendo restaurar anuncios.
- La portada ofrece un selector rápido independiente de los filtros del directorio: «Ir a una ciudad» agrupa las ciudades y comunas configuradas bajo encabezados regionales no clicables. La región se puede localizar también con el control «Ir a una región» y cada ciudad enlaza a su página local. El listado territorial que ya se renderiza en el servidor conserva los enlaces y la estructura SEO del home.
- Los directorios públicos de Escort, Agencia, Arriendo y ciudad aplican sus filtros en D1. Cada petición obtiene como máximo 25 identificadores ordenados de forma estable, hidrata fotos y relaciones solo para los 24 anuncios visibles y usa el identificador adicional para mostrar «Siguiente». No consulta el recuento completo en cada visita: el número mostrado corresponde a la página actual. Los filtros y enlaces `?pagina=` conservan sus parámetros, y una página fuera del rango responde `404`.
- Las páginas paginadas sin filtros usan canonical propio; las combinaciones de filtros quedan en `noindex,follow` para evitar duplicados. El sitemap obtiene únicamente ruta y fecha de actualización de anuncios públicos reales, sin traer galerías ni servicios. La migración `0038_sturdy_slipstream.sql` agrega un índice parcial para el listado público, sin tocar registros existentes.
- La estrategia evita nuevas dependencias pagadas de Cloudflare. D1 Free sigue sujeto a límites diarios de filas leídas/escritas: el índice puede añadir escrituras de mantenimiento cuando cambia un anuncio indexado, pero reduce lecturas del listado común. Las búsquedas de texto y los saltos a páginas muy profundas aún pueden recorrer más filas; si el volumen crece mucho, evaluar cursores o búsqueda indexada antes de ampliar la cobertura. La vista local usa `.wrangler/visual-state` y no cambia los datos de D1 remotos.

## Error 1102 y presupuesto de CPU — 7 de octubre de 2026 (UTC)

- Los logs de Chile3X confirmaron `exceededCpu` para el Ray `a469743b188ba58f`: la portada agotó CPU durante el renderizado. No era el límite diario de peticiones. No se cambió el plan ni ningún recurso de Jurisconecta.
- Los enlaces de las navegaciones compartidas no precargan por defecto todas las secciones visibles al abrir una página. La navegación al pulsarlos sigue siendo cliente; `prefetch` explícito puede habilitarse cuando convenga. Esto evita ráfagas de renderizados RSC innecesarios.
- D1 conserva sus consultas tipadas, uniones y escrituras, pero no reconstruye las 62 tablas de la API relacional en cada `getDb()`: esa API no se utiliza. La consulta de identidad administrativa se memoiza únicamente dentro del renderizado React de una solicitud, nunca entre usuarios ni solicitudes. La autorización vigente sigue comprobándose al entrar nuevamente.
- Los formateadores de fecha y precio son objetos inmutables reutilizables. El día chileno conserva `America/Santiago`, incluidos horario de verano y cortes diarios de visualizaciones/contactos.
- La caché pública admite variantes de ciudad manual validadas contra la cobertura, separadas por ciudad y versión del despliegue. Cookies territoriales duplicadas o inválidas no se almacenan. Sesiones, paneles, autorizaciones y respuestas RSC siguen excluidos; las respuestas del navegador permanecen privadas y sin almacenamiento. El TTL público existente sigue siendo de diez minutos, también para el indicador Online.
- En la muestra de producción, las repeticiones anónimas con caché consumieron aproximadamente 1 ms y respondieron `200`. **Es una mitigación, no una garantía de eliminación definitiva del 1102:** renderizados nuevos y solicitudes con sesión todavía pueden superar los 10 ms de CPU por petición documentados para Workers Free. El framework SSR/RSC sigue representando una parte importante del coste. Para garantizar margen bajo carga se necesita reducir más el renderizado dinámico (por ejemplo, prerenderizar páginas públicas) o evaluar otro presupuesto de ejecución; no se contrató un plan pagado. Referencias: [límites de Workers](https://developers.cloudflare.com/workers/platform/limits/) y [errores de Workers](https://developers.cloudflare.com/workers/observability/errors/).

Verificación y entrega:

- Commit funcional `d032556` en `main`: reducción de trabajo repetido del Worker, variantes públicas de ciudad y excepción de Escort limitada a la identidad indicada. ESLint excluye únicamente artefactos generados de `.wrangler`, `.vinext` y `tmp`, no el código ni las pruebas del proyecto.
- `pnpm build`, `pnpm typecheck`, `pnpm lint` y las 102 pruebas de `node --experimental-strip-types --test tests/*.test.mjs` pasaron. Los fixtures locales comprobaron 100 Escort en la identidad autorizada, bloqueo del segundo Escort normal, cambio de propietario, restauración, correos que no coinciden y reutilización del correo en otra identidad. La prueba HTTP local creó cuatro anuncios desde usuario/administración, mantuvo su moderación pendiente, rechazó un permiso falsificado y comprobó ambos formularios y restauración administrativa; todos esos datos de prueba se retiraron del entorno local.
- Despliegue de Chile3X `a913aef7-a1e9-48e3-8845-15149dee9226`, con configuración y secretos existentes conservados. D1 remoto tiene `0039` aplicada, exactamente una identidad que cumple la excepción y ninguna infracción de claves foráneas. Los recuentos antes y después siguen siendo 62 cuentas, 39 anuncios y 31 medios: no se crearon anuncios de prueba en producción. Se guardó un respaldo previo privado en `tmp`, excluido de Git.
- La portada cargó en Chrome sin el error 1102; portada, directorio y sitemap respondieron `200` en la comprobación HTTP posterior. Esto no sustituye la advertencia de presupuesto de CPU anterior ni demuestra que una carga futura esté libre de errores.

## Revisión de errores — septiembre de 2026

- La portada y los directorios ya no solicitan GPS ni deducen una ciudad a partir de la IP. La persona elige manualmente entre las ciudades y comunas de cobertura mediante una barra compacta que permanece visible al desplazarse en móvil. «Ver todo Chile» borra la preferencia; solo se guarda el identificador de la ciudad elegida. La cabecera con sesión distribuye mejor las pestañas del directorio en PC, sin cambiar el menú móvil.
- Las páginas de ciudad separan visualmente los niveles VIP, Premium y Bronze de Agencias, Masajes y Arriendos mediante un subtítulo breve y semántico, sin añadir texto repetitivo para buscadores. Las tarjetas de anuncios reciben un movimiento de 3 px al pasar el mouse en PC; en dispositivos táctiles no hay animación y se respeta la preferencia de movimiento reducido.
- La ficha pública inicia en paralelo las consultas independientes de historias, reseñas, vínculos de agencia, contenido y métricas después de localizar el anuncio. Esto reduce la espera acumulada de navegación sin cambiar la moderación, el contenido ni los metadatos SEO.
- El bloque «Gestiona este aviso publicado» distribuye la explicación y los controles de moderación en dos columnas reales en PC y se apila en pantallas estrechas. El encabezado con sesión separa más los enlaces del directorio en escritorio sin alterar el menú móvil.
- `/registro` utiliza hasta 720 px en escritorio y organiza ubicación, datos opcionales y contraseñas en pares de columnas; Google y Apple conservan una disposición centrada. El botón externo de Google se vuelve a dibujar solo cuando cambia realmente el ancho y usa un contenedor nuevo, evitando botones duplicados durante una carga asíncrona. La vista móvil mantiene su disposición original. Los campos de texto y sus etiquetas comparten el mismo estilo de cursor. La portada local de ciudad corrige la concordancia de «publicaciones visibles» en el título y la guía.
- La caché compartida guarda únicamente documentos anónimos. Las sesiones de usuario y administrador, los paneles y las respuestas de navegación no comparten caché; el navegador debe consultar otra vez después de ingresar o cerrar sesión. Cada despliegue usa el identificador de versión del Worker en su clave, por lo que una versión nueva nunca vuelve a entregar HTML de una versión anterior.
- Deshabilitar una cuenta oculta sus anuncios, historias y metadatos públicos sin alterar el estado de moderación guardado. Administración conserva el acceso para revisarlos. El contenido exclusivo autorizado sigue dependiendo de su biblioteca de cuenta, no del estado del anuncio.
- El inicio respeta anuncios ocultos tanto en destacados como en historias. Los perfiles reales aprobados tienen prioridad absoluta en destacados; mientras todavía no exista ninguno, la portada usa como respaldo temporal los anuncios de demostración públicos para no dejar vacía su sección principal. Los accesos para anunciarse llevan al formulario de anuncio cuando ya hay sesión.
- La creación asistida de anuncios desde una cuenta conserva al propietario y continúa directamente con la carga de foto principal, hasta 10 imágenes y 3 videos. Los medios subidos desde esta pantalla por Propietario o Administrador con permisos de cuentas y medios se aprueban al instante; el anuncio sigue necesitando publicación explícita en moderación. Los medios que suba después la persona titular mantienen su revisión normal.
- `Administración > Cuentas` y `Administración > Anuncios y publicaciones` permiten filtrar por origen de creación. Cada ficha muestra si cuenta o anuncio lo creó la persona o un administrador y, cuando consta, el usuario GitHub responsable. Los registros anteriores se reconstruyen solo con auditoría o evidencia inequívoca; los demás quedan como «origen sin verificar». La cuenta `usr_aba93821-2428-4fa5-a227-c12fda319cde` conserva auditoría de creación por `@benjaminmartinezjeldres`.
- D1 rechaza nuevas duplicaciones del único anuncio Escort permitido por cuenta, incluso con formularios simultáneos, salvo la excepción autorizada documentada arriba. No modifica los anuncios históricos: se detectaron dos Escort en una cuenta preexistente y requieren revisión humana antes de cualquier fusión o eliminación.
- `Administración > Anuncios y publicaciones` sustituye la antigua ruta `/admin/perfiles` (que redirige sin perder filtros). La papelera se abre desde esta misma sección y no ocupa un acceso independiente en la navegación administrativa. Las personas titulares pueden enviar sus anuncios a la papelera desde `Mi cuenta` o la edición; Propietario y Administrador también pueden hacerlo desde la lista o la ficha. La papelera administrativa filtra por tipo, origen y administrador, muestra el historial de movimientos y permite restaurar o eliminar definitivamente con confirmación escrita. Un Escort enviado a la papelera deja libre su único cupo; la restauración se bloquea si ya existe otro Escort activo, salvo en la cuenta con excepción expresa. Una cuenta puede conservar varios anuncios de Agencia o Arriendo.
- Los anuncios en papelera desaparecen del directorio, de la cuenta y de los recursos públicos, pero sus fotos, videos, historias y documentos siguen asociados mientras puedan restaurarse. Administración puede abrir sus fotos y videos desde la papelera y eliminar archivos individuales con los controles existentes de Medios. Al eliminar definitivamente un anuncio, se retiran sus registros asociados y objetos R2; la biblioteca de contenido exclusivo pertenece a la cuenta y no se borra por eliminar uno de sus anuncios. Los medios públicos y exclusivos individuales mantienen su eliminación directa desde sus propios controles; devolverlos a revisión no los borra automáticamente.
- Un error al ingresar conserva la página de destino. Los retornos rechazan URLs externas o malformadas y mantienen filtros y anclas. Un fallo al registrar conserva los datos no sensibles; si la cuenta ya se guardó pero falló el envío de correo, permite reenviar la verificación sin intentar crearla otra vez.
- Las reseñas tienen un orden determinista incluso con fechas idénticas; todas continúan accesibles mediante «Ver más reseñas».
- Los medios públicos revalidan su disponibilidad antes de reutilizarse. Las imágenes sin cambios pueden responder con `304`, evitando descargarlas nuevamente.
- El menú móvil recupera texto legible y controles más cómodos. Hasta 480 px, Agencias y Arriendos quedan agrupados bajo «Directorio» en el menú; Regiones, Escorts e Iniciar sesión/Mi cuenta permanecen visibles. El menú tiene nombre accesible, cierre con Escape y altura limitada con desplazamiento interno. En PC, los iconos de contacto quedan alineados justo debajo de «Iniciar sesión» dentro del propio bloque de navegación, sin ocupar una fila completa ni chocar con las acciones principales.
- Las navegaciones entre el directorio y una ficha reinician el desplazamiento de inmediato. El sitio no aplica desplazamiento suave global porque un toque durante esa animación podía dejar un anuncio abierto a mitad o al final de la página en dispositivos móviles.
- Los consentimientos del registro tienen casillas de 22 px. Se retiró la carga innecesaria de la biblioteca de Google Preferred Sources, cuyo botón ya estaba desactivado.
- Las cuentas públicas distinguen la deshabilitación voluntaria del bloqueo administrativo. La primera se revierte mediante una confirmación segura al volver a iniciar sesión; la segunda solo puede retirarla el equipo administrador. Si ambos estados coinciden, prevalece el bloqueo administrativo.
- Cada persona puede ocultar y volver a mostrar sus anuncios sin borrar datos ni cambiar su aprobación. La pausa ligada a futuros períodos pagados conserva su lógica en el servidor, pero sus controles públicos permanecen deshabilitados hasta activar la facturación.
- Los cambios que afecten únicamente teléfono, WhatsApp, correo público o redes de un anuncio aprobado se publican inmediatamente. Las modificaciones editoriales, de ubicación, categorías, servicios o precios siguen regresando a revisión.
- Tanto la persona como administración pueden eliminar permanentemente una cuenta pública mediante confirmación reforzada. Se borran cuenta, anuncios, medios y relaciones identificables; solo queda una huella criptográfica sin correo legible para informar un registro posterior con la misma dirección. El otro participante puede conservar el texto de un chat previo, pero la cuenta eliminada queda desprendida y aparece únicamente como “Usuario de Chile3X”.
- `Administración > Cuentas` aplica búsqueda, estado y anuncios asociados directamente en D1 y pagina de 30 en 30. Se desactivó la precarga automática de fichas pesadas para impedir ráfagas de solicitudes RSC al abrir un listado.
- `Administración > Medios > Medios por cuenta` reúne galerías públicas y contenido exclusivo por propietario, prioriza cuentas con archivos en revisión y permite filtrar por cuenta, estado y tipo de archivo. Cada vista obtiene de D1 solo los 12 grupos de la página actual. En cada imagen pública pueden elegirse, por separado y opcionalmente, marca de agua y difuminado de rostros; la vista previa debe confirmarse antes de reemplazar el objeto en R2, sin alterar la moderación ni procesar videos.
- El detector facial necesita WebAssembly: la CSP concede `wasm-unsafe-eval` en las pantallas de edición que ofrecen difuminado y en documentos con cookie de sesión privada. Así, una navegación cliente desde el resumen o la portada con sesión no hereda una CSP que impida cargar el detector. Los documentos públicos anónimos ajenos al editor no reciben ese permiso. No se habilita `unsafe-eval` para JavaScript ni se carga el detector hasta que alguien solicita difuminar una imagen.
- Los formularios y filtros muestran un indicador global mientras procesan. Si la respuesta supera doce segundos, se presenta una advertencia explícita de demora sin volver a enviar la operación automáticamente.
- En pantallas móviles, el acceso flotante a WhatsApp queda fijado abajo a la derecha para no cubrir títulos ni controles.
- Los paneles de administración y de cuenta utilizan Manrope autohospedada como tipografía de interfaz. Los botones de acción usan texto de 13–14 px acorde con su altura táctil, manteniendo compactos los controles que solo contienen iconos.
- Las cuatro tarjetas del resumen administrativo funcionan como accesos directos a todos los anuncios, anuncios pendientes, archivos pendientes y anuncios pausados. El aviso rojo de moderación queda separado visualmente de las métricas para mejorar la jerarquía en móvil y escritorio.
- Cada cuenta pública y cada identidad administrativa puede revisar sus sesiones activas desde su resumen. Se muestran dispositivo, navegador, método de ingreso, IP, ubicación aproximada, inicio, última actividad y vencimiento; la sesión actual queda identificada y las demás se pueden cerrar por separado o en conjunto.
- Todos los niveles administrativos pueden abrir su resumen para gestionar sus propios dispositivos. Las estadísticas privadas siguen apareciendo solo a los roles autorizados y el panel operativo global queda restringido a Propietario y Administrador.
- El resumen administrativo incorpora errores registrados, correos fallidos, duración de operaciones y una revisión agregada de D1/R2. La comparación de almacenamiento es manual, tiene un límite seguro de 20.000 objetos, no elimina archivos y conserva solo cantidades y tamaños, nunca claves privadas de R2.
- La explicación interna sobre cómo se priorizan o destacan anuncios en el inicio solo aparece cuando existe una sesión pública o administrativa; los visitantes anónimos continúan viendo los anuncios destacados, pero no ese criterio operativo ni su estado vacío.
- En pantallas móviles, seleccionar cualquier enlace de «Secciones de administración» o «Secciones de mi cuenta» repliega el menú en el acto para que la página elegida quede visible y el cambio de sección sea evidente.
- Se incorporó el ecosistema de Telegram de Chile3X: una sola Comunidad con un espacio público y otro privado para Miembros, vinculación segura de identidades, invitaciones temporales, moderación automática conservadora y auditoría administrativa.
- `Novedades` es un canal separado del blog editorial. Una publicación creada en `Administración > Telegram` se envía mediante un outbox durable al tema configurado, y una publicación enviada por un administrador autorizado desde Telegram aparece en `/novedades` sin duplicarse.
- El acceso a Miembros exige una cuenta activa con correo verificado y una identidad Telegram vinculada. No requiere un anuncio aprobado y nunca se restablece automáticamente después de deshabilitar, reactivar o desvincular una cuenta: la persona debe usar «Volver a entrar».
- Deshabilitar o eliminar una cuenta revoca su acceso a Telegram. Administración puede vetar o retirar el veto desde la ficha de la cuenta; `/unban` solo modifica vínculos que estén realmente vetados y no puede revertir una desvinculación voluntaria.
- Los permisos de Telegram respetan las mismas funciones granulares del panel: `telegram.view`, `telegram.publish`, `telegram.moderate` y `telegram.manage`. Ser administrador de un chat no permite usar al bot para exceder la función asignada en Chile3X.
- El webhook valida un secreto con comparación segura, mide el cuerpo real en bytes, deduplica por `update_id`, procesa mediante Cloudflare Queues y borra el contenido del evento después de completarlo. Las tomas de trabajos de webhook y outbox son atómicas para soportar entregas repetidas.
- El enlace público de Telegram se configura una sola vez desde administración y alimenta el encabezado, pie de página y paneles. La ruta pública `/novedades` se incluye en el sitemap.
- El encabezado muestra Telegram como un acceso compacto junto a WhatsApp y correo, reutilizando el mismo icono del footer. Después de iniciar sesión, `Mi cuenta` ofrece el botón largo destacado y una guía visual de tres pasos para vincularse y entrar a Miembros.
- El panel de Telegram consulta la salud real del webhook, muestra actualizaciones pendientes y el último error informado por Telegram, documenta el recorrido completo y permite filtrar moderación por texto, estado, medida y gravedad.
- La vinculación administrativa muestra un recorrido numerado y su estado pendiente, puede abrirse desde la propia fila del administrador y no activa el aviso global de demora al entregar el control a Telegram. El aviso de demora tampoco muestra el logotipo, evitando la versión deformada que producía el contenedor estrecho.
- Los accesos compactos del encabezado conservan un ancho cuadrado fijo para que WhatsApp, Telegram y correo no se aplasten cuando comparten espacio con la sesión o la navegación.
- El perfil del bot, su ayuda privada y los menús de comandos se administran mediante la Bot API: `/start` y `/help` explican el acceso, `/rules` queda disponible para toda la comunidad y los comandos sensibles siguen limitados a administradores vinculados y autorizados.
- «Iniciar con Apple» quedó implementado de extremo a extremo y visible, pero deliberadamente deshabilitado hasta contar con Apple Developer. El panel permite guardar los identificadores sin publicar el acceso, comprueba por separado los secretos de Cloudflare y no permite activar una configuración incompleta.
- El botón Apple deshabilitado conserva la misma jerarquía visual que Google sin mostrar junto a él el texto técnico sobre Apple Developer; la explicación y la configuración permanecen únicamente en el panel administrativo y esta documentación.
- El flujo Apple valida firma, emisor, audiencia, vigencia, nonce, correo verificado e identificador estable; impide reutilizar correos de Google o administración, conserva el correo bloqueado, precarga nombres editables y cifra la autorización necesaria para revocarla al eliminar la cuenta.
- `/patrocinadores` publica la nueva guía **Sitios asociados** con un H1 único, grupos múltiples con H2, canonical, metadatos sociales, `CollectionPage`/`ItemList` y entrada condicional en el sitemap. Mientras exista un único grupo, su nombre genérico no ocupa espacio visual; al crear un segundo, aparecen los encabezados editables de todos los grupos. El acceso queda deliberadamente discreto en el footer y al final del menú hamburguesa; no se añadió una tarjeta de Paradisse.
- `Administración > Sitios asociados` permite publicar u ocultar toda la página, crear grupos desplegables, ordenar grupos y tarjetas, cargar o reemplazar fondos y logos en R2, marcar enlaces compensados y mantener cada tarjeta sin título o subtítulo visible. El botón ofrece `Contactar` y `Conocer más` como sugerencias, pero acepta cualquier texto breve personalizado.
- La selección inicial contiene ocho sitios autorizados tomados como referencia visual de Paradisse y los tres directorios ya presentes en el footer: Open Adult Directory, AngelisNET y Foro La EstoKada. Los banners horizontales usan un modo de marca centrado para conservar la imagen completa en escritorio y móvil.
- Cada anuncio público real ofrece un chat interno a cuentas con sesión. La bandeja conserva el anuncio de origen y el historial, muestra mensajes sin leer en la navegación, admite silencio y bloqueo, limita envíos repetidos y advierte antes de compartir contraseñas, códigos, documentos o datos bancarios. Al deshabilitar o eliminar una cuenta, el otro participante ve “Usuario de Chile3X”, sin foto, enlace ni nombre que identifique a la persona, y no puede enviarle nuevos mensajes. Los avisos del navegador son voluntarios y funcionan mientras Chile3X permanece abierto.
- El indicador `Online` se deriva de actividad reciente y visible de la cuenta propietaria. El navegador envía como máximo un pulso cada 45 segundos cuando existe interacción; la base deja de considerarla activa tras tres minutos y nunca expone la hora exacta. Las páginas públicas anónimas pueden conservar una versión en caché durante hasta diez minutos, por lo que la etiqueta visible no siempre cambia en tiempo real.
- El directorio de Escort, Agencia y Arriendo incluye una barra de selección manual con búsqueda entre ciudades y comunas de cobertura; en móvil permanece visible al desplazarse y deja libre el encabezado principal. Los filtros avanzados siguen disponibles en su panel; debajo, una barra rápida reúne nombre, categoría, edad, `Online` y verificación, usando un solo formulario para evitar parámetros duplicados. Las categorías VIP, Premium, Bronze, Masajes, Agencias y Arriendos llevan a los resultados adecuados; la ciudad se conserva al filtrar. La portada muestra bajo el H1 solo un resumen de la ciudad elegida, nunca un botón GPS. Chile3X guarda únicamente su identificador en `chile3x_preferred_city_v2`. Los H1 y las URL canónicas permanecen sin cambios.
- El panel «Encuentra con más precisión» distribuye su título y controles en dos columnas en PC y reduce su altura en móvil cuando está cerrado. Las páginas de ciudad muestran instrucciones acordes a los filtros disponibles. `Online` y `Verificados` se presentan como botones que se tornan rojos al seleccionarlos, sin casillas blancas visibles; conservan sus controles de formulario accesibles y el comportamiento de búsqueda existente.
- Los clics de WhatsApp mantienen el conteo diario anónimo existente. Cuenta, ubicación aproximada de Cloudflare, dispositivo y ruta solo se agregan cuando la persona aceptó la medición; no se conserva la IP en ese registro. Administración puede revisar los últimos eventos desde `Administración > Actividad`.
- `Administración > Actividad` incluye además un centro filtrable de notificaciones para cuentas registradas y anuncios creados o modificados, con estados leído/no leído y vínculos directos a la ficha correspondiente. El historial se pagina de 20 registros en 20, sin cargar los restantes hasta solicitar la página siguiente.
- Una cuenta deshabilitada conserva sus anuncios para revisión administrativa, pero no puede crear ni aprobar publicaciones y sus anuncios no se entregan públicamente. El panel identifica expresamente estos casos.
- Si una identidad Telegram vinculada cambia su `@usuario` o nombre, el webhook actualiza los datos mostrados en el panel con el siguiente mensaje o evento recibido de esa persona.
- Manrope se sirve desde el mismo dominio mediante WOFF2, sin rutas locales de Windows. Los módulos de privacidad y progreso se cargan después del contenido principal y Google Tag Manager se posterga hasta una interacción o doce segundos para reducir JavaScript no utilizado durante la carga crítica.
- La revisión de PageSpeed Insights del 23 de septiembre de 2026 partió en 87/100 móvil y 96/100 escritorio. Después del despliegue, escritorio llegó a 98/100 y las repeticiones móviles variaron entre 80 y 83/100 según el LCP/TBT sintético; los datos reales siguen aprobando Core Web Vitals con LCP 2,3 s, INP 112 ms y CLS 0. La medición posterior a la separación de estilos descargó 42,3 KiB de CSS crítico en 810 ms, frente a 55,0 KiB en 1.420 ms, redujo el ahorro estimado por bloqueo de renderizado de 350 a 160 ms y el CSS sin usar estimado de 49 a 36 KiB. Accesibilidad, buenas prácticas y SEO permanecen en 100/100. El logo visible usa una variante WebP ajustada a su tamaño real, el banner principal bajó de 94 KiB a unos 16 KiB y la insignia de AngelisNET se sirve localmente para eliminar su caché e imagen externas. El Worker añade `Cross-Origin-Opener-Policy: same-origin-allow-popups`, compatible con el acceso de Google.
- Los estilos exclusivos de administración, cuenta, Telegram, sesiones y panel operativo se sirven desde `/assets/panels-20260923.css` únicamente dentro de `/admin` y `/mi-cuenta`. El CSS compilado que bloquea la portada bajó de 284,9 KiB a 208,9 KiB sin eliminar reglas: las 795 líneas retiradas del archivo global están conservadas en la hoja privada. Esta separación reduce aproximadamente 76 KiB sin comprimir (26,7 %); la hoja privada ocupa 15 KiB comprimida y solo se descarga cuando corresponde.
- Los breakpoints móviles privados cierran ahora la hoja de paneles para conservar su prioridad después de separar el CSS: a 360 px, administración y cuenta recuperan márgenes simétricos de 20 px, encabezados apilados, tarjetas y formularios de una columna, galerías exclusivas sin recorte y filtros de Telegram adaptables. La URL `?v=20260929` evita que teléfonos con caché inmutable reutilicen la versión anterior.
- Las alertas restantes de Lighthouse asociadas a `beacon.min.js` de Cloudflare Web Analytics dependen de ese proveedor. La aplicación no duplica el script ni intenta falsear su caché; los mapas de origen permanecen fuera de producción para no publicar el código fuente. La CSP bloquea atributos de script en línea y conserva únicamente la compatibilidad mínima que necesita el arranque de React/vinext; migrarla a nonces y Trusted Types requiere soporte completo del runtime antes de retirar `unsafe-inline`.

Verificación reproducible:

```sh
pnpm lint
pnpm typecheck
pnpm test
```

Las pruebas automáticas cubren el Worker compilado, aislamiento de caché por versión y por preferencia territorial, fallos de caché, retornos seguros, datos de reintento sin contraseñas, la criptografía y los estados de Apple, mensajería privada y anonimización, presencia reciente, selección territorial manual, respaldo inicial de destacados, clics de contacto consentidos, notificaciones administrativas, cuentas deshabilitadas, actualización de identidad Telegram, Manrope autohospedada, la entrega de los flujos de vinculación a Telegram sin falsos avisos de espera, las protecciones de interfaz para la cabecera y el desplazamiento entre el directorio y una ficha, el separador de categorías, la carga paralela de datos de la ficha, las adaptaciones de registro y moderación, el dibujo único del botón de Google y el CRUD, SEO, visibilidad, orden y almacenamiento del catálogo de sitios asociados. Con `pnpm dev` y las migraciones aplicadas **solo a la D1 local**, `node scripts/qa-local.mjs` comprueba paneles, creación asistida, cuentas deshabilitadas, anuncios ocultos, paginación de reseñas y revocación de sesión usando cuentas ficticias. Después se ejecuta `node scripts/qa-local.mjs cleanup`, que elimina únicamente esas cuentas y anuncios locales. Nunca ejecutar estas pruebas contra producción ni subir los estados temporales de `outputs/`.

La caché de documentos anónimos dura hasta 600 segundos dentro de una misma versión: una moderación puede tardar ese intervalo en reflejarse en una página ya cacheada, pero un despliegue invalida de inmediato el contenido anterior. Las páginas con sesión, los paneles y las respuestas de navegación no utilizan esa caché compartida. Las pruebas de tamaños móviles no sustituyen una comprobación en un iPhone físico ni una prueba de carga sostenida en Cloudflare.

## Estado funcional

La plataforma se encuentra en beta controlada. Los pagos y la venta automatizada de contenido no se procesan dentro de Chile3X: cualquier acuerdo comercial ocurre directamente entre las personas involucradas.

Actualmente incluye:

- Registro, inicio de sesión, verificación de correo, recuperación de acceso y cambio de contraseña desde la cuenta. Como alternativa, el botón oficial de Google permite vincular un correo verificado sin guardar tokens de acceso ni solicitar Gmail, Drive, contactos o calendario. El acceso con Apple está preparado con la misma lógica y se muestra deshabilitado hasta completar su configuración externa.
- Cuenta separada de anuncio: una cuenta puede administrar anuncios, y cada anuncio conserva su propio enlace público `@usuario-del-anuncio`.
- Nombre de usuario único por cuenta, generado al crearla y editable desde `Mi cuenta > Mis datos`. No puede coincidir con otra cuenta ni con el `@` de un anuncio.
- Una cuenta puede tener un anuncio Escort y varios anuncios de Agencia o Arriendo. Una Agencia puede solicitar incorporar anuncios Escort existentes, que requieren aceptación de la persona dueña.
- Formularios específicos por tipo de anuncio, borradores, envío a revisión y ocultamiento reversible. La pausa y los períodos pagados están preparados pero deshabilitados en la interfaz hasta activar la facturación.
- Moderación de anuncios, foto principal, galería, documentos privados, historias, reportes, reseñas y contenido exclusivo.
- Directorio nacional con regiones ordenadas por su número oficial, páginas de ciudad, filtros combinables, búsqueda por nombre, conteos de anuncios y orden aleatorio dentro de cada categoría.
- En teléfonos, el panel avanzado del directorio muestra inicialmente solo el encabezado y un botón para desplegar sus campos; «Ver más filtros» permanece anidado. El filtro rápido de nombre, categoría, edad, presencia y verificación queda siempre visible debajo. En PC, región y ciudad se muestran en el panel avanzado y los atributos adicionales siguen desplegables. El ejemplo del nombre es «Ej.: Valentina, Camila, Alejandra». Los perfiles y encabezados SEO permanecen en el HTML de la página.
- Etiquetas y filtros para niveles VIP (dorado), Premium (morado) y Bronze (bronce), además de categorías complementarias y servicios. La migración `0036_bronze_tier` convierte el antiguo valor `gold` y actualiza el valor predeterminado en D1. Las etiquetas incompatibles se validan tanto en interfaz como en servidor.
- Las secciones de ciudad, las etiquetas de tarjetas y perfiles y la guía del formulario usan iconos y colores coherentes con cada nivel. El FAQ editable explica que son niveles de visibilidad y no una valoración de las personas.
- Fichas públicas con contactos directos, redes sociales, tarifas por duración, disponibilidad semanal, agenda de viajes, galería, videos, historias, favoritos, likes, reseñas, reportes y un botón para compartir por las opciones del dispositivo o mediante WhatsApp, Telegram, correo y copia de enlace.
- Chat privado asociado al anuncio, con historial, bandeja, no leídos, silencio, bloqueo, límites anti-spam y avisos voluntarios del navegador; las fotografías públicas usan esquinas levemente redondeadas y los anuncios muestran `Online` solo durante actividad reciente.
- Selector manual y buscable de ciudad o comuna en los directorios. En la portada solo aparece un resumen compacto después del bloque principal. No se solicita ubicación GPS ni se asigna ciudad automáticamente por IP; solo persiste la ciudad elegida para priorizar resultados.
- El distintivo de verificación abre una explicación con foto, fecha de aprobación e información sobre la revisión de identidad y documento. Las cantidades de favoritos y «Me gusta» permanecen visibles junto a cada acción.
- Una cuenta con sesión iniciada puede solicitar avisos para las ciudades que ya tienen anuncios públicos. Si el anuncio cambia a esa ciudad y administración vuelve a aprobarlo, recibe un correo único; su dirección nunca se expone al anunciante.
- Historias públicas de texto o imagen, con visualización por país, ciudad y resultado filtrado. Las historias de imagen caducan y se eliminan automáticamente de la base de datos según su ciclo de vida.
- Contenido exclusivo asociado a la cuenta del anunciante: puede mostrarse al final de un único anuncio Escort, pero permanece disponible para los compradores autorizados incluso si el anuncio se pausa o se elimina.
- Biblioteca privada para compradores en `Mi cuenta > Mi contenido`, donde cada acceso se muestra con el nombre de usuario de la cuenta vendedora, sin exponer correos.
- Panel administrativo para cuentas, anuncios, medios, documentos, reportes, reseñas, SEO, contenidos, noticias, FAQ, reglas de publicación y ajustes del sitio.
- Administración de sesiones y dispositivos dentro de los resúmenes existentes, disponible para cuentas visitantes, anunciantes, testers y todos los niveles administrativos, sin crear una sección adicional.
- Panel operativo desplegable en el resumen administrativo, con filtros por período, área y resultado, historial de eventos, entrega de correos y auditorías agregadas de D1/R2.
- Comunidad Telegram administrable desde `Administración > Telegram`, con chats descubiertos, asignación de roles, normas, límites anti-spam, vinculación administrativa, casos de moderación, auditoría y Novedades bidireccionales.
- Integración de cuenta en `Mi cuenta > Telegram`, con vínculo de doble confirmación, acceso manual a Miembros, revocación y mensajes claros para cuentas vetadas o deshabilitadas.
- Página pública de sitios asociados administrada íntegramente desde el panel, con grupos, orden, imágenes propias en R2, textos opcionales, enlaces externos trazables y desactivación completa sin dejar enlaces públicos ni URLs indexables.
- Pestaña **Administradores** para autorizar usuarios exactos de GitHub, asignar funciones, cerrar sus sesiones y revocar o reactivar accesos sin tocar el repositorio.
- Cada invitación administrativa reserva desde el inicio un correo verificado de GitHub. Ese correo no puede coexistir con una cuenta de anunciante o tester, y GitHub debe confirmarlo durante el primer acceso.
- Historial administrativo separado y paginado: identifica a cada administrador por su cuenta interna y GitHub, registra fecha/hora, resultado, objeto afectado y valores anteriores/posteriores, con filtros por administrador, área, acción, objeto, resultado y rango de fechas.
- Gestión de cuentas desde administración: búsqueda simple y avanzada, filtros combinables, detalle de datos, anuncios asociados, estado, creación de anuncios asistida, contraseña temporal, enlace de recuperación, WhatsApp y llamada directa cuando existe teléfono.
- Noticias administrables con metadatos SEO, imágenes moderadas y URLs públicas.
- Páginas de términos, privacidad, reglas de publicación, FAQ, contacto y quiénes somos editables desde configuración cuando corresponda.
- Aviso para mayores de 18 años, consentimiento de medición, Turnstile en formularios sensibles y modo mantenimiento.
- Transición de carga global liviana, basada solo en CSS y dos corazones abstractos —sin el logotipo—, con demora breve para no parpadear en navegaciones rápidas ni agregar peticiones externas. Los formularios usan únicamente un indicador circular y texto de estado.

## Modelo operativo

### Cuenta

Una cuenta identifica a una persona que visita, compra contenido, anuncia o administra el portal. Tiene correo, contraseña, nombre visible, nombre de usuario, datos personales protegidos y un estado de acceso.

El correo y la fecha de nacimiento no se modifican desde la cuenta para evitar suplantaciones. Los cambios que requieran corrección se gestionan por soporte. Una cuenta vinculada a Google o Apple conserva permanentemente el correo verificado con el que se creó. La cuenta puede cambiar su contraseña sin conocer la anterior mientras ya esté autenticada.

Desde `Mi cuenta > Mis datos`, la persona puede deshabilitar temporalmente su acceso o eliminarlo permanentemente. Una cuenta deshabilitada voluntariamente conserva sus datos y ofrece restablecimiento confirmado en el siguiente ingreso. Un bloqueo administrativo impide ese restablecimiento hasta que Chile3X lo retire. La eliminación permanente no conserva anuncios, medios, accesos ni datos personales y crea una cuenta completamente nueva si el correo vuelve a registrarse.

### Anuncio

Un anuncio es la publicación visible dentro del directorio. Tiene tipo, ciudad, perfil público, galería, estado de moderación, atributos, contactos y un identificador propio `@usuario-del-anuncio`.

`Mi cuenta > Mis anuncios` y la pantalla de edición permiten ocultar o volver a mostrar la publicación inmediatamente. Esto es independiente del estado de moderación y de la futura pausa de un período pagado. Actualizar solo los contactos públicos también es inmediato; cualquier otro cambio sustantivo vuelve a revisión administrativa.

- **Escort:** una por cuenta. Puede tener categorías, atributos, servicios, historias, agenda de viajes y una biblioteca de contenido exclusivo vinculada.
- **Agencia:** una cuenta puede crear varias. Puede invitar anuncios Escort existentes mediante un flujo de aceptación.
- **Arriendo:** una cuenta puede crear varios. No utiliza categorías reservadas a Escort.

Cambiar el tipo de un anuncio ya creado no está permitido. Si se necesita otro tipo, se crea un anuncio nuevo: así se conservan sus reglas, revisión y datos específicos de forma coherente.

### Moderación

Los anuncios no se muestran públicamente hasta que queden aprobados. La administración revisa el anuncio antes de aprobar sus medios. Los documentos de identidad y exámenes médicos, cuando se entregan, son privados y solo se muestran al equipo autorizado.

Una fotografía principal se modera por separado de la galería. Las nuevas fotos de la galería pública pueden recibir una marca Chile3X sutil según el ajuste del portal. Quien publica puede pedir difuminado de rostros por imagen; el procesamiento ocurre en su navegador antes de cargar el archivo. Foto principal, videos, historias y contenido exclusivo no se transforman. Los videos se validan por formato, peso y duración antes de quedar pendientes de revisión.

### Contenido exclusivo

Cada cuenta tiene una sola biblioteca privada. La persona anunciante puede:

1. Vincularla a uno de sus anuncios Escort o dejarla sin enlace público.
2. Subir fotos y videos privados que pasan por revisión.
3. Autorizar o retirar personas por `@nombre-de-usuario` o correo.
4. Ver únicamente el nombre de usuario de las personas autorizadas luego de otorgar acceso.

Las personas autorizadas encuentran ese material en `Mi cuenta > Mi contenido`. El acceso no depende del estado del anuncio vinculado: pausar o eliminar el anuncio no borra la biblioteca ni elimina el acceso otorgado. El anunciante puede retirarlo cuando corresponda.

Los archivos heredados de la antigua galería privada se migran a este modelo sin copiar ni duplicar los objetos de R2.

## Seguridad y privacidad

- Sesiones protegidas por cookies seguras y contraseñas derivadas con PBKDF2.
- Cada inicio guarda únicamente los datos necesarios para reconocer la sesión: método, agente del navegador, IP y ubicación aproximada entregada por Cloudflare. No se guardan coordenadas, GPS ni una ubicación precisa; los registros se eliminan al cerrar o invalidar la sesión y dejan de ser válidos al vencer.
- Cerrar dispositivos exige una sesión autenticada, origen válido y coincidencia de propietario en el servidor. Una cuenta nunca puede cerrar ni consultar sesiones ajenas desde la interfaz pública.
- GitHub OAuth solo para administración del sitio.
- Google Identity Services se utiliza solo para cuentas públicas. El servidor valida la firma RS256, emisor, audiencia, vigencia, nonce, correo verificado e identificador estable `sub` antes de crear una sesión; no acepta el correo enviado directamente por el navegador como prueba de identidad.
- Sign in with Apple está preparado solo para cuentas públicas. Usa estado y nonce de un solo uso guardados en D1, valida el `id_token` RS256 con las claves públicas de Apple, crea el secreto de cliente ES256 por solicitud y cifra con AES-GCM cualquier autorización de revocación; los secretos permanecen exclusivamente en Cloudflare.
- Solo la identidad propietaria protegida —GitHub `gprecabarren` con `genaropiedra@hotmail.com` verificado por GitHub— puede abrir **Administradores**, agregar o eliminar accesos y cambiar sus niveles. Ser colaborador del repositorio no concede acceso al panel.
- Cada GitHub autorizado queda vinculado a una cuenta administrativa independiente; nunca se reutiliza la identidad de otro administrador. El historial conserva una copia del nombre, correo y usuario de GitHub usados en el momento de cada acción, incluso si más adelante cambia la cuenta.
- Un correo verificado solo puede pertenecer al panel administrativo o a una cuenta pública de anunciante/tester, nunca a ambos. Tampoco puede dividirse entre Google y Apple: los conflictos se rechazan al registrar, al crear cuentas desde administración, al vincular un proveedor y al primer ingreso administrativo con GitHub.
- Los niveles disponibles son Administrador (todo salvo gestionar administradores), Moderación, Noticias y Soporte. La autorización se consulta en D1 en cada petición; revocar un acceso invalida sus sesiones inmediatamente. La identidad propietaria no puede revocarse, degradarse ni modificarse desde la web.
- Contraseñas, hashes, tokens, secretos y claves de R2 se eliminan automáticamente de las capturas del historial administrativo.
- Autorización comprobada en servidor en todas las rutas privadas de cuentas, archivos, moderación y contenido exclusivo.
- R2 no expone un bucket público: cada archivo se entrega mediante una ruta que comprueba propietario, administrador, estado de moderación y permiso de acceso.
- Documentos privados, evidencias de reportes y contenido exclusivo no se incluyen en respuestas públicas ni en sitemap.
- Turnstile protege registro, acceso y flujos sensibles contra automatización.
- Las claves y servicios externos se guardan como secretos de Cloudflare, nunca en el navegador, D1 ni Git.
- Telegram valida cada webhook con `TELEGRAM_WEBHOOK_SECRET`; `TELEGRAM_BOT_TOKEN` se usa solo en solicitudes HTTPS salientes a la Bot API. Ninguno se guarda en D1, respuestas, HTML o registros del repositorio.
- Las identidades públicas de Telegram y las identidades administrativas permanecen en tablas separadas. Una acción administrativa iniciada en Telegram exige un acceso GitHub vigente, una vinculación activa, la capacidad granular del sitio y permisos reales de administrador en el chat.
- Se controla una cuota interna de medios antes del margen gratuito de R2 para evitar exceder almacenamiento de forma accidental.

## SEO, redes e indexación

- Títulos y descripciones orientados de forma natural a búsquedas como «escorts», «damas de compañía» y sus variantes locales, sin repetir términos de manera artificial.
- Canonical, Open Graph, X Cards y favicon oficial con versiones para navegador, Apple y manifiesto web.
- Un H1 por página y jerarquía semántica de encabezados para páginas públicas.
- URLs de ciudad orientadas a intención de búsqueda, enlazado interno, textos de cobertura y sitemap XML dinámico en `/sitemap.xml`. La portada expone cada ciudad mediante un `ItemList` con enlaces válidos a su página local; una página HTML normal nunca debe enviarse a Search Console como sitemap.
- `/patrocinadores` usa contenido semántico y datos estructurados de colección. Cuando administración la oculta, desaparece del footer, del menú móvil y del sitemap; visitantes reciben `404` y los metadatos de la vista administrativa indican `noindex` y `noarchive`.
- `robots.txt`, `sitemap.xml`, `llms.txt`, imágenes con texto alternativo y rutas 404 propias.
- Metadatos sociales específicos para páginas públicas y anuncios compartibles.
- Google Tag Manager y Google Analytics se cargan únicamente tras el consentimiento de medición.
- El antiguo enlace de fuente preferida de Google permanece desactivado y no se muestra en el encabezado ni en el pie de página.

## Infraestructura

- **Aplicación:** React y Vinext sobre Cloudflare Workers.
- **Base de datos:** Cloudflare D1 con Drizzle ORM y migraciones versionadas en `drizzle/`.
- **Archivos:** Cloudflare R2, con metadatos y permisos en D1.
- **Correo transaccional:** relay de Google Apps Script configurado como secreto de Cloudflare para verificación, restablecimiento de contraseña y avisos operativos.
- **Analítica:** Google Tag Manager, Google Analytics y Search Console, sujetos al consentimiento correspondiente.
- **Observabilidad interna:** eventos operativos agregados en D1 para entregas de correo, autenticación, errores controlados y revisiones de almacenamiento. No se guardan destinatarios, tokens, IP de visitantes ni claves de objetos en este historial.
- **Autenticación pública opcional:** Google Identity Services con un cliente web configurado por ID público en `Administración > Configuración > Google`; el secreto de cliente no se usa ni se almacena en Chile3X. Apple está preparado en `Administración > Configuración > Inicio con Apple`, pero permanece deshabilitado hasta configurar una membresía, los identificadores y dos secretos del Worker.
- **Telegram:** webhook y Bot API ejecutados por el mismo Worker, tablas D1 versionadas, cola principal `chile3x-telegram`, cola de mensajes no procesables `chile3x-telegram-dlq` y cron cada cinco minutos para recuperar trabajos interrumpidos y limpiar datos temporales.
- **Sitios asociados:** grupos, orden, visibilidad y textos en D1; imágenes principales y logos en el bucket R2 existente bajo el prefijo protegido `sponsors/`. La auditoría operativa cuenta estos archivos sin exponer sus claves.

Las uniones de infraestructura están definidas en [`.openai/hosting.json`](.openai/hosting.json): `DB` para D1 y `MEDIA` para R2. Los secretos nunca deben añadirse al repositorio.

## Procesos principales

### Crear y publicar un anuncio

1. La persona crea o inicia sesión en una cuenta.
2. Completa el formulario del anuncio y puede guardarlo como borrador.
3. Al enviar a revisión, el anuncio queda pendiente y puede completar documentos privados, foto principal y galería.
4. La administración revisa los datos, documentos y medios desde el panel.
5. Tras aprobarlo, el anuncio se incorpora a su ciudad, filtros y rutas públicas.

### Revisar una cuenta desde administración

1. Abrir `Administración > Cuentas`.
2. Buscar por nombre, correo, teléfono, ciudad, documento o usar filtros avanzados.
3. Abrir el detalle para revisar datos protegidos, anuncios asociados, deshabilitación voluntaria, bloqueo administrativo, registros anteriores del mismo correo y recuperación de acceso.
4. Desde la ficha se puede crear un anuncio en nombre de la cuenta, abrir sus anuncios pendientes, contactar por WhatsApp o llamada, aplicar o retirar únicamente el bloqueo administrativo y eliminar permanentemente la cuenta con confirmación.

### Moderar medios

1. Abrir `Administración > Medios`.
2. Elegir galerías por anuncio, contenido exclusivo por cuenta o **Medios por cuenta**. Esta última vista muestra primero las cuentas con pendientes y permite buscar por correo, usuario o nombre, además de filtrar estado y fotos/videos.
3. Aprobar, cancelar aprobación o eliminar. La cancelación devuelve el archivo a revisión sin borrarlo.
4. Verificar primero el anuncio y después sus documentos y medios relacionados.

### Revisar el historial administrativo

1. Abrir `Administración > Actividad`.
2. Buscar por administrador, cuenta, anuncio, correo o identificador, o combinar filtros de área, acción, objeto, resultado y fechas.
3. Abrir el detalle de un evento para comparar los valores anteriores y posteriores. Los eventos de eliminación conservan solo metadatos seguros, nunca el archivo ni sus claves privadas.
4. Seguir el enlace del objeto afectado para volver a la cuenta, anuncio, reporte, noticia, medio o ajuste relacionado.

### Administrar sesiones y dispositivos

1. Una cuenta abre `Mi cuenta > Mis anuncios`; una identidad administrativa abre el resumen de `Administración`.
2. En **Sesiones y dispositivos**, comprueba la sesión actual, IP y ubicación aproximada.
3. Abre **Ver otros dispositivos** para revisar accesos adicionales.
4. Cierra una sesión concreta o todas las demás. La sesión actual también puede cerrarse con el control habitual del encabezado.

### Revisar la salud operativa

1. Propietario o Administrador abre el resumen de `Administración`.
2. Consulta errores, correos fallidos, duración interna y la última fotografía de D1/R2.
3. Abre **Ver más** para filtrar eventos por período, área y resultado.
4. Usa **Actualizar revisión D1/R2** para comparar objetos reales con referencias de la base. La revisión es de solo lectura: informa archivos huérfanos o faltantes, pero nunca los elimina automáticamente.

El registro comienza desde la migración que habilita esta función; no inventa ni reconstruye acciones históricas anteriores. Se registran inicios y cierres de sesión administrativa, cambios de cuentas y contraseñas, creación y estados de anuncios, moderación y eliminación de medios, reseñas, reportes, noticias, configuración, respuestas a testers y aperturas explícitas de documentos o evidencias privadas. Las visitas normales entre páginas del panel no generan eventos para evitar ruido y escrituras innecesarias.

### Gestionar administradores

1. La persona propietaria abre `Administración > Administradores`.
2. Ingresa el usuario exacto de GitHub, sin `@`, y asigna Administrador, Moderación, Noticias o Soporte.
3. En el primer ingreso con GitHub se exige un correo verificado, se comprueba que no pertenezca a un anunciante/tester y se crea una identidad administrativa independiente vinculada permanentemente al identificador numérico entregado por GitHub.
4. Desde la misma pantalla puede cambiar el nivel, cerrar todas las sesiones, revocar o reactivar el acceso. Todos estos cambios quedan en el historial administrativo.
5. Si GitHub cambia el nombre de usuario, el identificador numérico conserva la vinculación. La cuenta propietaria además debe demostrar en cada nuevo inicio que GitHub mantiene verificado `genaropiedra@hotmail.com`.

### Registrarse o ingresar con Google

1. En `Registro` o `Ingresar`, la persona pulsa el botón oficial de Google. Google autentica en una ventana propia y Chile3X recibe únicamente un comprobante de identidad de corta duración.
2. Si el identificador de Google ya está vinculado, o el correo verificado coincide con una cuenta pública todavía no vinculada, Chile3X crea la sesión y abre el destino solicitado.
3. Si no existe la cuenta, se abre el registro normal con correo bloqueado y nombres sugeridos por Google; nombre visible y nombre completo siguen siendo editables, y los demás campos y consentimientos continúan siendo obligatorios según sus reglas.
4. Al completar el registro se crea la cuenta, se elimina el intento temporal y se inicia sesión. Si se abandona, el intento vence a los diez minutos y se elimina en la siguiente limpieza.
5. Si el correo pertenece a una identidad administrativa, la vinculación se rechaza. Las personas administradoras continúan ingresando exclusivamente mediante GitHub.

### Usar mensajes, presencia y ubicación

1. Una persona con cuenta abre un anuncio público real y pulsa **Chat interno**. Si no inició sesión, vuelve primero al ingreso y luego al anuncio; las fichas de demostración y el anuncio propio no generan conversaciones.
2. `Mi cuenta > Mensajes` separa cada conversación por anuncio, conserva el historial y muestra los mensajes pendientes también en la navegación del panel. El bloqueo impide nuevos envíos sin borrar lo anterior; el silencio solo desactiva avisos. Una cuenta deshabilitada o eliminada se anonimiza como “Usuario de Chile3X” y pierde la posibilidad de seguir recibiendo mensajes.
3. Los mensajes son texto plano de hasta 1.200 caracteres. El servidor vuelve a comprobar que la cuenta participe en la conversación, que el anuncio siga público, que nadie haya bloqueado el chat y que se respeten los límites de frecuencia.
4. **Activar avisos** solicita el permiso propio del navegador. El aviso se muestra mientras Chile3X y la bandeja estén abiertos; no existe todavía un servicio de notificaciones push en segundo plano.
5. Una cuenta propietaria aparece `Online` mientras el sitio está visible y hubo interacción reciente, también dentro de «Mi cuenta». Al quedar inactiva, cerrar la pestaña o perder sesión, la base deja de considerarla activa a los tres minutos; las páginas públicas anónimas ya cacheadas pueden tardar hasta diez minutos en reflejar el cambio.
6. En un directorio, abre la barra **Cambiar ciudad** y busca Linares u otra ciudad o comuna de cobertura. La selección prioriza la ciudad en el inicio y abre su directorio. En móvil, la barra queda visible al desplazarse. **Todo Chile** y **Ver todo Chile** borran la preferencia. No se solicita permiso de ubicación ni se guardan coordenadas.
7. `Administración > Actividad` muestra los últimos clics únicos de WhatsApp. Los datos adicionales solo aparecen si la persona aceptó la medición; sin consentimiento se mantiene únicamente el conteo diario opaco.

### Activar el acceso con Apple cuando existan credenciales

La integración está terminada en código y permanece en estado `Deshabilitado`. No inicia solicitudes hacia Apple ni genera costos mientras siga así.

1. Contratar Apple Developer Program y crear un App ID principal con la capacidad **Sign in with Apple**.
2. Crear un Services ID para la web, asociarlo al App ID principal y registrar el dominio `chile3x.cl` y la URL de retorno exacta `https://chile3x.cl/api/auth/apple/callback`.
3. Crear una clave de Sign in with Apple y conservar una sola vez el archivo privado `.p8`, además del Team ID y Key ID. Si se utilizará el correo privado de retransmisión de Apple, registrar también los remitentes del correo transaccional de Chile3X.
4. Guardar Services ID, Team ID, Key ID y App ID principal en `Administración > Configuración > Inicio con Apple`, todavía con estado `Deshabilitado`.
5. Cargar la clave `.p8` y una clave aleatoria independiente de 32 bytes como secretos del Worker. El panel solo muestra si existen; nunca permite leerlos ni guardarlos en D1.
6. Volver al panel, comprobar los dos indicadores en verde y cambiar el estado a `Activado`. El servidor rechazará la activación si falta cualquier requisito.

Después de activarlo, una identidad Apple ya vinculada inicia sesión. Una identidad nueva continúa en el registro con correo verificado y bloqueado, nombre visible y nombre completo editables y el resto de los campos manuales. Si el correo ya pertenece a Google o a administración, el flujo informa el conflicto y no crea otra identidad. Apple puede entregar un correo privado de retransmisión; Chile3X lo trata como el correo estable de esa cuenta.

### Operar la comunidad de Telegram

1. El propietario configura el bot, la URL pública, las normas y los límites de moderación en `Administración > Telegram`. El mismo panel informa la URL efectiva del webhook, su cola pendiente y el último error comunicado por Telegram.
2. El bot descubre los espacios donde participa. Desde el panel se asigna exactamente uno como Comunidad pública y uno como Miembros privado; ambos se reúnen en la Comunidad nativa de Telegram. El identificador de Miembros nunca se incluye en páginas públicas.
3. Una cuenta activa y verificada inicia la vinculación desde `Mi cuenta > Telegram`, abre el enlace temporal del bot y confirma en la misma sesión web la identidad que Telegram devolvió. La invitación a Miembros es individual, expira y no se reutiliza.
4. Las Novedades pueden publicarse desde el panel o mediante `/novedad` —o el tema configurado— por una identidad administrativa con `telegram.publish`. Las ediciones se sincronizan usando la identidad persistida de la publicación.
5. La moderación automática elimina spam claro, restringe temporalmente señales de estafa y veta únicamente reglas graves o acumulación configurada. Cada acción crea un caso revisable en el panel y el bot intenta avisar por mensaje privado a administradores vinculados con permiso de moderación.
6. `/start` y `/help` explican en privado cómo vincularse; `/rules` puede usarlo cualquier integrante. Los comandos `/status`, `/warn`, `/mute 30m|24h|7d`, `/unmute`, `/ban` y `/unban` se usan respondiendo al mensaje de la persona. Para retirar una publicación sincronizada desde Telegram se responde a ella con `/eliminar_novedad`; borrarla manualmente desde el cliente de Telegram no produce un evento Bot API y por eso no puede sincronizarse automáticamente. El bot vuelve a comprobar la función administrativa del sitio antes de actuar.
7. Deshabilitar, eliminar o desvincular una cuenta la retira de Miembros. Reactivar la cuenta no la reincorpora; la persona debe solicitar una invitación nueva con «Volver a entrar».

La Comunidad nativa de producción se llama `Chile3X` y agrupa `Chile3X | Comunidad` como chat visible, `Chile3X | Miembros` como chat oculto y `@Chile3XBot` como acceso visible. Se muestra como un solo chat y solo sus administradores pueden añadir espacios. `@prgec` y `@chile3x_soporte` administran la Comunidad nativa; el vínculo con el perfil administrativo del sitio se confirma individualmente desde la sesión GitHub de cada persona y su estado aparece en `Administración > Administradores`.

La estructura temática mantiene `Novedades` para publicaciones sincronizadas. El espacio público usa iconos para General, Novedades, Ayuda, Sugerencias, Seguridad, Regiones y Mejoras y próximas funciones. Miembros los usa para General, Novedades, Mi cuenta, Publicaciones, Soporte, Seguridad, Sugerencias y Alertas y estado del sitio. Este último se destina únicamente a fallos graves que afecten a la plataforma. Las alertas internas de infraestructura o moderación no crean un tercer grupo.

Telegram no ofrece un campo de descripción individual para cada tema y ordena los temas de un foro según su actividad reciente. Por eso las orientaciones se mantienen en la descripción del espacio, las normas de General y mensajes introductorios; el orden visual puede cambiar cuando alguien publica y no significa que la estructura esté dañada.

Estado verificado el 14 de septiembre de 2026: `@Chile3XBot` conserva la privacidad de grupos deshabilitada en BotFather, es administrador de los dos foros activos y recibió los once mensajes introductorios acordados —cinco en Comunidad y seis en Miembros—. D1 registró 69 actualizaciones del webhook, todas procesadas, sin trabajos de outbox pendientes o fallidos ni casos de moderación abiertos. La orientación publicada en el tema público `Novedades` apareció en `/novedades`, confirmando el recorrido Telegram → sitio; los antiguos chats separados permanecen inactivos y sin rol en D1.

### Administrar Sitios asociados

1. Abrir `Administración > Sitios asociados`. El interruptor superior publica u oculta la página completa; ocultarla también la retira del sitemap, footer y menú móvil.
2. Crear uno o más grupos y asignar su orden vertical. Un grupo oculto conserva sus tarjetas, pero no se entrega públicamente.
3. Crear la tarjeta con nombre interno, enlace HTTPS, descripción accesible e imagen principal. El título visible y el subtítulo son opcionales; el logo también lo es.
4. Elegir el diseño: texto sobre imagen, imagen protagonista o logo/banner centrado. Seleccionar `Contactar`, `Conocer más` o escribir un texto propio para el botón.
5. Ordenar las tarjetas con números como 10, 20 y 30. Marcar el enlace como pagado o patrocinado cuando exista compensación para añadir `rel="sponsored"`.
6. Previsualizar y probar el enlace antes de dejar la tarjeta activa. Reemplazar una imagen elimina de R2 la versión anterior después de que D1 haya guardado correctamente la nueva referencia.

### Preparar fotos de la galería pública

1. La persona abre su anuncio y elige archivos en **Galería pública**.
2. Para cada foto puede activar **Difuminar rostros** si el administrador tiene la función disponible.
3. El navegador indica preparación, detección de rostros, marca de agua y carga. Si la detección no puede ejecutarse, esa foto no se carga hasta que se desactive esa opción o se intente con otra imagen.
4. La marca de agua y el difuminado se ajustan en `Administración > Configuración > Fotos de galería`; los cambios solo afectan futuras fotos.

### Operar contenido exclusivo

1. La persona anunciante abre `Mi cuenta > Mi contenido`.
2. Elige su único anuncio Escort vinculado si quiere que la sección bloqueada aparezca públicamente.
3. Sube archivos y espera la moderación.
4. Autoriza compradores por usuario o correo. Después de autorizar, solo ve `@usuario` en su lista.
5. El comprador abre `Mi cuenta > Mi contenido` para ver sus bibliotecas desbloqueadas.

### Recibir un aviso de cambio de ciudad

1. La persona inicia sesión y abre un anuncio Escort público que no le pertenece.
2. Al final de la ficha elige una ciudad que ya tenga anuncios publicados y activa el aviso. Puede tener varios avisos y quitarlos desde el mismo recuadro.
3. El anunciante modifica la ciudad de su anuncio; el cambio vuelve a revisión como cualquier edición relevante.
4. Cuando administración aprueba nuevamente el anuncio en la ciudad solicitada, el sistema envía el correo y marca ese aviso como completado para no repetirlo.
5. Un visitante sin sesión, la cuenta propietaria del anuncio o una ciudad inexistente son rechazados también por el servidor, no solo por la interfaz.

## Desarrollo local

Requiere Node.js 22.13 o superior y pnpm.

```bash
pnpm install
pnpm dev
pnpm lint
pnpm db:generate
pnpm build
```

En un entorno local nuevo, aplicar las migraciones al estado de prueba antes de abrir rutas que consultan D1:

```bash
pnpm exec wrangler d1 migrations apply chile3x-db --local --persist-to .wrangler/visual-state
```

Al cambiar [`db/schema.ts`](db/schema.ts), generar la migración, revisar el SQL y mantenerla dentro de `drizzle/` antes de publicar. Las migraciones de datos deben preservar registros y archivos existentes.

Para Telegram, los secretos se cargan directamente en Cloudflare y nunca en archivos locales versionados:

```bash
pnpm exec wrangler secret put TELEGRAM_BOT_TOKEN
pnpm exec wrangler secret put TELEGRAM_WEBHOOK_SECRET
```

Cuando exista la cuenta de Apple Developer, cargar sus secretos sin copiarlos al repositorio. El primer comando lee directamente el archivo descargado; el segundo genera y envía una clave nueva sin guardarla en un archivo:

```powershell
Get-Content -Raw -LiteralPath 'C:\ruta\AuthKey_XXXXXXXXXX.p8' | pnpm exec wrangler secret put APPLE_PRIVATE_KEY --config wrangler.json
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" | pnpm exec wrangler secret put APPLE_TOKEN_ENCRYPTION_KEY --config wrangler.json
```

Las migraciones `0026_slim_white_tiger.sql` y `0027_messy_robbie_robertson.sql` crean la configuración, identidades, espacios, Novedades, moderación, auditoría, webhook, outbox y membresías. `0028_telegram_two_space_architecture.sql` retira el rol heredado de Alertas para conservar únicamente Comunidad y Miembros. `0029_dazzling_blockbuster.sql` agrega de forma aditiva las identidades Apple, los intentos anti-repetición y los registros temporales de alta. `0030_brave_falcon.sql` crea grupos y tarjetas de sitios asociados, `0031_lowly_changeling.sql` añade el título visible opcional y los tres directorios del footer, `0032_black_kulan_gath.sql` incorpora presencia reciente, conversaciones privadas, mensajes, preferencias de silencio/bloqueo y el enriquecimiento consentido de clics de contacto, y `0033_huge_selene.sql` preserva esos mensajes de forma anonimizada al retirar una cuenta y agrega las notificaciones administrativas de registros y anuncios. `0034_one_escort_per_account.sql` bloquea Escort adicionales nuevos sin borrar registros existentes; `0035_creation_provenance.sql` añade y reconstruye prudentemente el origen de cuentas y anuncios; `0036_bronze_tier.sql` establece Bronze como nivel persistido; `0037_loud_captain_america.sql` agrega la papelera y hace que solo un Escort no eliminado ocupe el cupo; `0038_sturdy_slipstream.sql` crea el índice parcial del directorio público. Antes de desplegar Telegram deben existir las colas declaradas en `wrangler.json` y la instalación del webhook debe terminarse desde `Administración > Telegram`.

## Publicación

La rama principal se publica en el Worker configurado para Chile3X. Antes de cada despliegue se debe comprobar como mínimo:

```bash
pnpm deploy
```

Este script fuerza el uso del `wrangler.json` del repositorio y conserva las variables configuradas en Cloudflare. No reutilizar configuraciones ni recursos del proyecto JurisConecta.

**Workers Builds en GitHub:** el comando automático de despliegue de Chile3X está configurado como `npx wrangler deploy --config wrangler.json --keep-vars` desde la raíz. El comando antiguo con `--config dist/server/wrangler.json` duplicaba bindings generados y dejaba algunos checks rojos aun cuando la compilación terminaba bien. No reutilizar esta configuración para JurisConecta.

### Aplicación instalable y notificaciones móviles

Chile3X se puede instalar desde Safari en iPhone/iPad o Chrome en Android. En iOS/iPadOS 16.4 o posterior, los avisos necesitan que la aplicación esté agregada a la pantalla de inicio y abierta desde ese ícono al activarlos. En iOS/iPadOS 18.4 o posterior, el sistema puede mostrar el aviso directamente mediante Web Push declarativo. Las versiones anteriores y Chrome utilizan el service worker. En **Notificaciones móviles** cada dispositivo puede activar, probar o desactivar su suscripción. La prueba se envía al proveedor en el momento y muestra si lo aceptó. La recepción final se comprueba en el dispositivo.

En **Tipos de avisos** se eligen eventos por dispositivo. Administración puede recibir altas y cambios de cuentas, etapas de publicación, fotos y videos públicos o exclusivos, documentos de identidad y exámenes médicos, entre otros. En cuentas normales se pueden elegir mensajes internos, confirmaciones de envío, estados del anuncio y decisiones sobre archivos, verificaciones, comentarios, reportes y vinculaciones. Los avisos de historial indican la acción registrada y, cuando está disponible, el usuario de GitHub. Las preferencias ya guardadas se conservan y la opción anterior de archivos mantiene la selección en ambas galerías. Las instalaciones que aún usan los valores predeterminados también reciben los nuevos avisos esenciales que permite su rol.

La migración `0076` amplía la cola de `0073`–`0075` con identificadores internos y detalles controlados del evento. Cada acción conserva su aviso. Cargas, mensajes y lecturas de auditoría repetidos se agrupan solo cuando coinciden el tipo y el destino y aún no empezó la entrega. El cron de cinco minutos vuelve a comprobar la cuenta, los permisos y la preferencia antes de enviar. El aviso abre el editor, la bandeja o la sección correspondiente. En la pantalla bloqueada se muestra la acción y, en eventos de cuenta o anuncio, el identificador permitido. El texto de los mensajes, los correos y los datos de documentos privados se consultan dentro del panel. La firma VAPID deriva de `X_SETTINGS_ENCRYPTION_KEY`; rotar ese secreto exige reactivar las suscripciones. Los proveedores pueden indicar que un endpoint expiró. El sistema elimina esos endpoints y las suscripciones sin actualizar durante 180 días.

La migración `0077` adjunta la referencia de origen de las alertas que tenían solo un listado general. Al tocar un aviso, `/admin/avisos-moviles/abrir` o `/mi-cuenta/avisos-moviles/abrir` comprueba los permisos actuales y resuelve la ficha o sección. Los avisos de muestras pueden abrir sus controles de compartir, sus medios, su papelera o el anuncio resultante. Los registros que ya se retiraron llevan a su sección. Si hace falta volver a ingresar, se conserva el destino durante el acceso. La prueba abre el menú de avisos de la sesión correspondiente.

La identidad visual se toma del emblema original sobre negro opaco. El manifiesto usa PNG regulares y un icono `maskable` para que los lanzadores de Android recorten dentro de la zona segura. Las vistas previas que muestran la marca comparten la imagen negra versionada en `lib/seo.ts`.

El 30 de septiembre de 2026 se publicó inicialmente un respaldo aproximado por red mediante `/api/location-hint` (versión `5a7308c8-9ff9-49ab-812f-49836c9e9387`). **Ese comportamiento quedó retirado** al comprobarse que podía guardar Santiago Centro o Concepción para una persona situada en Linares. Posteriormente se retiró también la detección GPS: la selección territorial vigente es exclusivamente manual; el antiguo endpoint ya no se ofrece.

La versión histórica `49c52ce7-d886-481a-af3f-3e21f029e09f` corrigió la estimación por IP y verificó que una cookie antigua con Santiago Centro mostrara «Todo Chile». Esa versión aún ofrecía GPS; la selección manual posterior la reemplaza. Ninguna revisión con emulación sustituye una prueba en un iPhone físico.

El despliegue verificado el 23 de septiembre de 2026 corresponde a la versión del Worker `172a77cf-2641-41c7-989d-40f99be4b591`. La unión `CF_VERSION_METADATA` se usa únicamente para aislar la caché pública de cada despliegue. D1 remoto contiene las migraciones hasta `0033_huge_selene.sql` y no informa relaciones inválidas. La comprobación visual en producción confirmó una cabecera de escritorio compacta con los contactos debajo de la sesión, navegación móvil sin desbordamiento horizontal, resumen territorial después del hero, selector completo solo dentro del directorio, textos legibles a 390 px, perfiles sin recortes, Manrope autohospedada, centro de notificaciones, estadísticas de WhatsApp y control de eliminación sincronizada de Novedades en el panel de Telegram. `/patrocinadores` conserva sus 11 tarjetas adaptables, sitemap canónico y ausencia de enlaces a Paradisse.

1. `pnpm lint` sin errores.
2. `pnpm build` sin errores.
3. Migración de D1 generada e inspeccionada si hubo cambios de esquema.
4. Prueba manual de registro, sesión, creación de anuncio, moderación, permisos de contenido exclusivo y una vista móvil.
5. Revisión de `https://chile3x.cl/sitemap.xml`, `https://chile3x.cl/robots.txt` y una URL pública representativa.

Cuando el despliegue incluye Telegram, comprobar además que D1 no tenga migraciones pendientes, que ambas colas existan, que los dos secretos estén configurados, que el bot sea administrador de los chats asignados y que `getWebhookInfo` no informe errores de entrega.

Cuando se active Apple, comprobar además que el Services ID, dominio, retorno y App ID estén registrados en Apple, que ambos secretos existan, que el botón ya no aparezca deshabilitado y que funcionen ingreso, registro nuevo, correo privado de retransmisión, conflicto con Google y eliminación permanente. Antes de disponer de credenciales reales, las pruebas locales verifican la criptografía y los estados, pero no pueden sustituir una autorización real en los servidores de Apple.

## Historial de implementación — septiembre de 2026

- `7532b49` — papelera de anuncios, eliminación definitiva con confirmación, restauración administrativa, trazabilidad, cupo único de Escort activo y migración D1 `0037`; los archivos se conservan mientras un anuncio pueda restaurarse.
- `8fe2897` — selección manual de ciudades/comunas, barra territorial fija en móvil, filtro rápido sin duplicar el formulario avanzado, retiro de GPS, papelera accesible dentro de Anuncios y publicaciones y paginación de Actividad de 20 registros. Verificación previa: escritorio y móvil emulado en Chrome, 89 pruebas, tipado y lint.
- `1d343d6` — retiró el respaldo impreciso por IP, migró las preferencias territoriales a una cookie confiable, añadió la opción de ver todo Chile y espació la navegación con sesión en PC.
- `c699204` — permitió que las acciones de ubicación se acomoden sin desbordarse en teléfonos estrechos.
- `b44e42b` — controles de ciclo de vida de cuentas y anuncios.
- `099212a` — posición móvil segura del acceso flotante a WhatsApp.
- `e17679a` — reserva de correos para identidades administrativas.
- `48c3826` — tipografía Manrope, tamaños de acciones y navegación del resumen.
- `89f23c2` — sesiones, dispositivos y panel operativo.
- `b542633` — comunidad Telegram, Novedades bidireccionales, moderación, D1, Queues y paneles.
- `ab3077c` — estructura Telegram corregida a Comunidad + Miembros, avisos administrativos privados y migración de retiro del chat de Alertas.
- `6b0b875` — guía operativa y verificación de la estructura nativa de Telegram.
- `890eeaa` — identidades de Telegram visibles y vinculables en la administración de accesos.
- `f3bf6e6` — recorrido de Miembros, perfil y ayuda del bot, salud del webhook y filtros de moderación.
- `13faa29` — documentación operativa final de Telegram y estado de los vínculos administrativos.
- `a02ebc1` — acceso compacto a Telegram en el encabezado y llamado amplio dentro de la cuenta.
- `84779a9` — Apple preparado y deshabilitado, migración 0029, documentos legales/FAQ, SEO de Quiénes somos y caché pública aislada por versión.
- `09e97e2` — guía de activación futura de Apple y requisitos de dominio, retorno, retransmisión de correo y secretos.
- `4e80413` — vinculación administrativa de Telegram sin falso timeout, guía escalable, logo retirado del error, botones Apple simplificados e iconos compactos corregidos.
- `fc93569` — documentación final de las correcciones de interfaz y vinculación.
- `2350a51` — registro de la versión de producción verificada del Worker.
- `39d5ca7` — navegación inmediata al inicio de cada ficha para impedir que un toque interrumpa el desplazamiento móvil.
- `2338e14` — fila independiente de contactos en la cabecera de escritorio, sin colisión con sesión ni acciones principales.
- `d17f69f` — cabecera de escritorio nuevamente compacta, con contactos debajo de «Iniciar sesión» sin alterar móvil.
- `d5c50e4` — la vinculación de Telegram entrega una respuesta JSON y abre explícitamente la app, el enlace universal o Telegram Web según el dispositivo, evitando que un redireccionamiento posterior al formulario quede ignorado.
- `644d7a0` — catálogo administrable de Sitios asociados, migraciones 0030/0031, CRUD y orden, imágenes R2, SEO condicional, 11 tarjetas iniciales y pruebas de escritorio/móvil.
- `98f4792` — portada de Sitios asociados simplificada: se retiró el párrafo solicitado y el encabezado del grupo único solo reaparece cuando exista más de una sección.
- `9c95f33` — Quiénes somos ampliado como carta de presentación emergente, gratuita y orientada a SEO, junto con el ajuste de visibilidad solicitado en Novedades.
- `9174e16` — refinamiento responsive y editorial final de Quiénes somos.
- `56cf748` — chat privado y anonimización, presencia Online, preferencias territoriales, analítica consentida de WhatsApp, notificaciones operativas, borrado sincronizado de Novedades, Manrope autohospedada y migraciones 0032/0033.
- `c5bd80e` — cierre responsive del selector territorial: textos móviles completos, una sola acción de geolocalización en el directorio y resumen de portada ubicado después del hero.
- `506619f` — documentación del despliegue de mensajería, presencia, ubicación y notificaciones operativas.
- `6df6052` — optimización PageSpeed de logos, banner e insignia asociada, junto con aislamiento COOP compatible con Google.
- `cf7309d` — recursos WebP versionados bajo `/assets/` con caché inmutable de un año.
- `1b28176` — separación real de estilos privados por ruta para reducir el CSS bloqueante de la portada sin retirar analíticas ni funciones de panel.
- `072b747` — documentación inicial de la separación de CSS; el despliegue verificado quedó en la versión Cloudflare `8c4bbd28-217e-4aea-8fff-e57313ff4cb0`.
- `2771597` — restauración de la cascada responsive de todos los paneles privados y actualización de caché para móviles.
- `b888d56` — geolocalización visible y robusta en portada/directorios, selector territorial bajo el H1 y perfiles destacados antes de la cobertura regional sin alterar la jerarquía SEO.
- `9bd06b2` — respaldo temporal de perfiles destacados de demostración mientras no existan escorts reales aprobadas; las publicaciones reales conservan siempre la prioridad.
- `d1a1262` — carga administrativa directa de fotos y videos, procesamiento opcional de imágenes por foto, origen verificable y filtros para cuentas y anuncios, junto con migraciones 0034/0035 y pruebas de regresión.
- `79215ff` — permiso CSP acotado para WebAssembly del difuminado facial, sin habilitar evaluación dinámica de JavaScript.

## Revisión de medios, filtros e historias — 8 de octubre de 2026

Las fotos de portada y galería se muestran completas, sin ampliar artificialmente el archivo ni estirar su proporción. La preparación conserva el original cuando no hay efectos ni necesidad de reducirlo; el aviso de resolución distingue una fuente pequeña de un problema de presentación. La marca de agua opcional se aplica en el navegador, centrada, grande y monocromática, sin contratar procesamiento de imágenes. Una fuente de 476 × 663 px no recupera detalle perdido: se necesita volver a subir el original para mejorar su nitidez.

Los filtros rápidos y avanzados comparten un solo formulario y una sola construcción de búsqueda. Online y Verificados usan los colores de sus insignias. La disponibilidad permite seleccionar o desmarcar los siete días sin sobrescribir las horas. En moderación, las insignias cuentan pendientes del anuncio/cuenta seleccionados; la cifra de almacenamiento sigue siendo global y está etiquetada como tal.

Las historias se acotan a los anuncios mostrados por la consulta del directorio (ciudad, filtros y página). Las fotografías van en la franja superior; la actividad de texto usa una pestaña móvil y un lateral de escritorio. Dentro de cada anuncio el visor recorre las historias desde la más antigua, comienza por la primera no vista y coloca los grupos completamente vistos después de los pendientes. El visor permite pausar, espera a que cargue la foto y cierra al caducar. El máximo de cinco historias activas por tipo se valida de forma atómica en D1; los archivos privados no se usan como miniaturas públicas.

Las 27 fichas ficticias pueden tener cuentas normales para QA, pero conservan el marcador interno de prueba, aviso público y `noindex`; no representan servicios reales ni verificaciones auténticas. `scripts/prepare-test-accounts.mjs` solo prepara un plan revisable, respaldo, reversión y accesos privados en `tmp/`. Nunca aplicar ese plan sin revisar los 27 IDs de las migraciones iniciales. Los correos `.invalid` no reciben correo y no permiten recuperación por email. Los accesos no deben entrar en Git, el sitemap ni los archivos públicos.

La selección destacada del Home muestra hasta seis escorts reales aprobadas. Prioriza el destacado manual, luego las visitas registradas en los últimos 30 días y, en empate, la actualización más reciente; no es una rotación aleatoria ni una prioridad automática por VIP/Premium/Bronze. Solo si no hay ninguna escort real elegible se utiliza el respaldo de fichas ficticias. La consulta usa un conjunto acotado de candidatos, no todos los anuncios del sitio.

Verificación previa: 131 pruebas automatizadas, compilación, tipado, lint, carga de portada con marca de agua en el formulario local, autorización/bloqueo del chat, concurrencia de historias, filtros combinados y revisión responsive en Chrome. La emulación no reemplaza la comprobación en un teléfono físico. No se alteraron planes ni límites gratuitos de Cloudflare.

## Límites y decisiones pendientes

- Los pagos, cobros, suscripciones automatizadas y venta interna de contenido no están habilitados. La biblioteca exclusiva funciona como control de acceso manual otorgado por el anunciante.
- La verificación de identidad y salud es manual. Los archivos son privados, pero la decisión final corresponde al equipo administrador.
- El orden de anuncios se aleatoriza dentro de la misma categoría para distribuir exposición; los niveles VIP, Premium y Bronze mantienen su prioridad.
- Antes de abrir masivamente el registro, conviene revisar el flujo completo en móvil y escritorio con cuentas de prueba y definir tiempos operativos de aprobación.
- «Iniciar con Apple» no puede habilitarse todavía: la implementación ya existe, pero faltan una membresía pagada de Apple Developer y credenciales reales. El botón permanece visible y no seleccionable, el servidor bloquea cualquier inicio accidental y Chile3X no ha contratado ni cobrado este servicio.
