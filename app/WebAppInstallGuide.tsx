import type { ReactNode } from "react";
import { ActionButton } from "@/app/ActionButton";
import { ActionIcon } from "@/app/ActionIcon";
import { NotificationPlatformIcon } from "@/app/NotificationPlatformIcon";
import type { NotificationDevice } from "@/lib/notification-device";

type GuideIcon = "ios" | "android" | "safari" | "chrome" | "edge";

function InstallSteps({ title, icon, open, children, note }: {
  title: string;
  icon: GuideIcon;
  open: boolean;
  children: ReactNode;
  note?: ReactNode;
}) {
  return <details className="web-app-steps" open={open}>
    <summary><NotificationPlatformIcon name={icon} /><span>{title}</span></summary>
    <ol>{children}</ol>
    {note && <p>{note}</p>}
  </details>;
}

export function WebAppInstallGuide({ device, onInstall, feedback }: {
  device?: NotificationDevice;
  onInstall?: () => void;
  feedback?: string;
}) {
  const { platform, browser, installed } = device ?? {};
  const desktop = Boolean(platform && platform !== "ios" && platform !== "android");
  return <section id="app-web" className="profile-form-section web-app-guide" aria-labelledby="web-app-title">
    <h2 id="web-app-title">{installed ? "Instalar en otro dispositivo" : "Instalar la app web"}</h2>
    {onInstall && <div className="mobile-push-actions">
      <ActionButton className="button button-outline" type="button" onClick={onInstall}>
        <ActionIcon name="download" /> Instalar Chile3X
      </ActionButton>
    </div>}
    {feedback && <p role="status">{feedback}</p>}
    <div className="web-app-guides">
      <InstallSteps title="iPhone y iPad" icon="ios" open={!installed && platform === "ios"}
        note={<>Si no ves <strong>Agregar a Inicio</strong>, búscalo en <strong>Editar acciones</strong>. Los avisos requieren iOS o iPadOS 16.4 o posterior.</>}>
        <li>Abre Chile3X en <strong>Safari</strong> y toca <strong>Compartir</strong>.</li>
        <li>Toca <strong>Agregar a Inicio</strong> y activa <strong>Abrir como app web</strong> si aparece.</li>
        <li>Abre Chile3X desde el nuevo ícono, inicia sesión y activa los avisos en <strong>Notificaciones</strong>.</li>
      </InstallSteps>
      <InstallSteps title="Android" icon="android" open={!installed && platform === "android"}>
        <li>Abre Chile3X en <strong>Chrome</strong> y toca el menú de tres puntos.</li>
        <li>Elige <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong> y confirma.</li>
        <li>Abre Chile3X desde su ícono y activa los avisos en <strong>Notificaciones</strong>.</li>
      </InstallSteps>
      {desktop && <>
        <InstallSteps title="Chrome en el computador" icon="chrome" open={!installed && browser === "chrome" && !onInstall}>
          <li>Abre Chile3X en Chrome y busca el ícono de instalación al lado de la dirección.</li>
          <li>También puedes elegir <strong>Instalar página como app</strong> en el menú <strong>Transmitir, guardar y compartir</strong>.</li>
        </InstallSteps>
        <InstallSteps title="Microsoft Edge en el computador" icon="edge" open={!installed && browser === "edge" && !onInstall}>
          <li>Abre Chile3X en Edge y selecciona <strong>Instalar</strong> en la barra de direcciones.</li>
          <li>También puedes hacerlo desde <strong>Más herramientas</strong>, en <strong>Aplicaciones</strong>.</li>
        </InstallSteps>
        {platform === "macos" && <InstallSteps title="Safari en Mac" icon="safari" open={!installed && browser === "safari"}
          note="Disponible desde macOS Sonoma 14.">
          <li>Abre Chile3X en Safari y elige <strong>Archivo</strong> → <strong>Agregar al Dock</strong>.</li>
          <li>Abre Chile3X desde el Dock y activa los avisos en <strong>Notificaciones</strong>.</li>
        </InstallSteps>}
      </>}
    </div>
  </section>;
}
