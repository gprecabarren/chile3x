import { ActionButton } from "@/app/ActionButton";
import { ActionIcon } from "@/app/ActionIcon";

export type WebAppPlatform = "apple-mobile" | "android" | "desktop";

export function WebAppInstallGuide({ installed, platform, onInstall }: {
  installed: boolean;
  platform?: WebAppPlatform;
  onInstall?: () => void;
}) {
  return <section id="app-web" className="profile-form-section web-app-guide" aria-labelledby="web-app-title">
    <h2 id="web-app-title">App web</h2>
    {installed
      ? <p><strong>Estás usando la app instalada.</strong> Desde esta ventana puedes activar o probar tus avisos.</p>
      : <p>Instala Chile3X desde tu navegador para abrirlo con su propio ícono.</p>}
    {onInstall && <div className="mobile-push-actions">
      <ActionButton className="button button-primary" type="button" onClick={onInstall}>
        <ActionIcon name="download" /> Instalar Chile3X
      </ActionButton>
    </div>}
    <div className="web-app-guides">
      <details className="web-app-steps" open={!installed && platform === "apple-mobile"}>
        <summary>iPhone y iPad</summary>
        <ol>
          <li>Abre Chile3X en <strong>Safari</strong> y toca <strong>Compartir</strong>. Según la versión, está dentro del menú de la página.</li>
          <li>Elige <strong>Agregar a pantalla de inicio</strong> o <strong>Agregar a Inicio</strong>. Si aparece <strong>Abrir como app web</strong>, actívalo y toca <strong>Agregar</strong>.</li>
          <li>Abre el nuevo ícono, inicia sesión y en <strong>Notificaciones</strong> toca <strong>Activar notificaciones</strong>.</li>
        </ol>
        <p>Si no aparece <strong>Agregar a Inicio</strong>, busca la opción en <strong>Editar acciones</strong>. Los avisos requieren iOS o iPadOS 16.4 o posterior.</p>
      </details>
      <details className="web-app-steps" open={!installed && platform === "android"}>
        <summary>Android</summary>
        <ol>
          <li>Abre Chile3X en <strong>Chrome</strong> y toca el menú de tres puntos.</li>
          <li>Elige <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong>. Si aparece <strong>Instalar y crear acceso directo</strong>, entra ahí y elige <strong>Instalar</strong>.</li>
          <li>Abre el ícono de Chile3X. En <strong>Notificaciones</strong>, toca <strong>Activar notificaciones</strong>. También puedes activarlas desde Chrome.</li>
        </ol>
      </details>
      {platform !== "apple-mobile" && platform !== "android" && <details className="web-app-steps">
        <summary>Chrome en el computador</summary>
        <ol>
          <li>Abre Chile3X en Chrome. Usa el ícono de instalación al lado de la dirección, si aparece.</li>
          <li>También puedes abrir el menú de Chrome y buscar <strong>Instalar página como aplicación</strong> en <strong>Enviar, guardar y compartir</strong>.</li>
          <li>Abre Chile3X desde su ícono. En <strong>Notificaciones</strong>, activa los avisos y envía una prueba.</li>
        </ol>
      </details>}
    </div>
  </section>;
}
