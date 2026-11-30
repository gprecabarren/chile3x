"use client";

import { useEffect, useState } from "react";
import { ActionAnchor, ActionButton } from "@/app/ActionButton";
import { ActionIcon, type ActionIconName } from "@/app/ActionIcon";
import { NotificationPlatformIcon } from "@/app/NotificationPlatformIcon";
import { WebAppInstallGuide } from "@/app/WebAppInstallGuide";
import type { MobilePushSection } from "@/lib/mobile-push-options";
import { describeNotificationDevice, type NotificationDevice } from "@/lib/notification-device";

type Settings = { publicKey: string; enabled: boolean; preferences: string[]; sections: MobilePushSection[] };
type InstallPrompt = Event & { prompt: () => Promise<unknown> };
type Feedback = { text: string; section: "device" | "preferences" | "install" };
const endpoint = "/api/avisos-moviles";
const serviceWorker = "/mobile-push-worker.js";
const sectionIcons: Record<MobilePushSection["id"], ActionIconName> = {
  messages: "chat",
  listings: "text",
  community: "lock",
  agencies: "grid",
  account: "user",
  registrations: "user",
  publication: "text",
  moderation: "flag",
  team: "chat",
  audit: "stats",
};

function applicationKey(value: string) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/") + "="), char => char.charCodeAt(0));
}

function usesCurrentKey(subscription: PushSubscription, publicKey: string) {
  const key = subscription.options?.applicationServerKey;
  if (!key) return true;
  const currentKey = applicationKey(publicKey);
  const storedKey = new Uint8Array(key);
  return storedKey.length === currentKey.length && storedKey.every((byte, index) => byte === currentKey[index]);
}

async function pushPermission(manager: PushManager, publicKey: string): Promise<PermissionState | undefined> {
  const browserPermission = window.Notification?.permission;
  if (browserPermission === "denied") return "denied";
  const permission = await manager.permissionState?.({ userVisibleOnly: true, applicationServerKey: applicationKey(publicKey) }).catch(() => undefined);
  if (permission) return permission;
  return browserPermission === "default" ? "prompt" : browserPermission;
}

async function legacyPushManager() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  let timeout = 0;
  try {
    return await Promise.race([
      navigator.serviceWorker.register(serviceWorker, { updateViaCache: "none" })
        .then(() => navigator.serviceWorker.ready).then(worker => worker.pushManager),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(() => reject(new Error("Chile3X no pudo preparar los avisos en este navegador. Inténtalo nuevamente.")), 10000);
      }),
    ]);
  } finally {
    window.clearTimeout(timeout);
  }
}

export function MobilePushPreferenceGroups({ sections, preferences, onToggle, disabled }: {
  sections: MobilePushSection[];
  preferences: ReadonlySet<string>;
  onToggle: (kinds: string[], checked: boolean) => void;
  disabled?: boolean;
}) {
  return <div className="mobile-push-sections">
    {sections.map(({ id, title, options }, index) => {
      const count = options.filter(option => preferences.has(option.kind)).length;
      return <details className="mobile-push-category" key={id} open={index === 0}>
        <summary id={`mobile-push-section-${id}`}>
          <span className="mobile-push-category-label"><ActionIcon name={sectionIcons[id]} /><span>{title}</span></span>
          <span className="mobile-push-count">{count} de {options.length}</span>
        </summary>
        <div role="group" aria-labelledby={`mobile-push-section-${id}`} className="mobile-push-options">
          {options.length > 1 && <label className="mobile-push-option mobile-push-select-all">
            <input type="checkbox" checked={count === options.length} disabled={disabled}
              ref={input => { if (input) input.indeterminate = count > 0 && count < options.length; }}
              aria-label={`Marcar todos en ${title}`}
              onChange={event => onToggle(options.map(option => option.kind), event.currentTarget.checked)} />
            <span>Marcar todos</span>
          </label>}
          {options.map(option => <label className="mobile-push-option" key={option.kind}>
            <input type="checkbox" checked={preferences.has(option.kind)} disabled={disabled}
              onChange={event => onToggle([option.kind], event.currentTarget.checked)} />
            <span>{option.label}</span>
          </label>)}
        </div>
      </details>;
    })}
  </div>;
}

export function MobilePushSettings({ windowsSettingsHref }: { windowsSettingsHref?: string }) {
  const [settings, setSettings] = useState<Settings>();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt>();
  const [device, setDevice] = useState<NotificationDevice>();
  const [supported, setSupported] = useState<boolean>();
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [manager, setManager] = useState<PushManager>();
  const [permission, setPermission] = useState<PermissionState>();
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const appModes = ["standalone", "minimal-ui", "window-controls-overlay"].map(mode => matchMedia(`(display-mode: ${mode})`));
    const currentDevice = describeNotificationDevice(navigator);
    const appleMobile = currentDevice.platform === "ios";
    const installEvent = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    const isInstalled = () => appModes.some(mode => mode.matches)
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const initialInstallation = isInstalled();
    const checkInstallation = () => {
      const current = isInstalled();
      setDevice({ ...currentDevice, installed: current });
      if (current) setInstallPrompt(undefined);
      if (appleMobile && current !== initialInstallation) {
        setLoading(true);
        setLoadAttempt(attempt => attempt + 1);
      }
    };
    const initialize = async () => {
      checkInstallation();
      if (appleMobile && !isInstalled()) {
        setSupported(false);
        setManager(undefined);
        setSettings(undefined);
        setPermission(undefined);
        setSubscription(null);
        setLoading(false);
        return;
      }
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        const current = await response.json().catch(() => null) as (Settings & { error?: string }) | null;
        if (!response.ok || !current) throw new Error(current?.error || "No se pudo consultar el estado de los avisos.");
        if (!Array.isArray(current.preferences) || !Array.isArray(current.sections)) {
          throw new Error("No se pudieron cargar las preferencias de avisos.");
        }
        const push = (window as Window & { pushManager?: PushManager }).pushManager ?? await legacyPushManager();
        const currentSubscription = await push?.getSubscription() ?? null;
        const state = push ? await pushPermission(push, current.publicKey) : undefined;
        if (!controller.signal.aborted) {
          setSupported(Boolean(push));
          setManager(push);
          setPermission(state);
          setSubscription(currentSubscription);
          setSettings(current);
          setSelected(current.preferences);
        }
      } catch (error) {
        if (!controller.signal.aborted) setFeedback({
          text: error instanceof Error ? error.message : "No se pudo consultar el estado.", section: "device",
        });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void initialize();
    window.addEventListener("beforeinstallprompt", installEvent);
    window.addEventListener("appinstalled", checkInstallation);
    appModes.forEach(mode => mode.addEventListener("change", checkInstallation));
    return () => {
      controller.abort();
      window.removeEventListener("beforeinstallprompt", installEvent);
      window.removeEventListener("appinstalled", checkInstallation);
      appModes.forEach(mode => mode.removeEventListener("change", checkInstallation));
    };
  }, [loadAttempt]);

  const publicKey = settings?.publicKey;
  useEffect(() => {
    if (!manager || !publicKey) return;
    let active = true;
    let browserPermission: PermissionStatus | undefined;
    const refreshPermission = () => {
      if (document.visibilityState !== "visible") return;
      void pushPermission(manager, publicKey).then(state => { if (active) setPermission(state); });
    };
    void navigator.permissions?.query({ name: "notifications" }).then(state => {
      if (!active) return;
      browserPermission = state;
      state.addEventListener("change", refreshPermission);
    }).catch(() => {});
    window.addEventListener("focus", refreshPermission);
    document.addEventListener("visibilitychange", refreshPermission);
    return () => {
      active = false;
      browserPermission?.removeEventListener("change", refreshPermission);
      window.removeEventListener("focus", refreshPermission);
      document.removeEventListener("visibilitychange", refreshPermission);
    };
  }, [manager, publicKey]);

  function selectOptions(kinds: string[], checked: boolean) {
    setSelected(current => checked
      ? [...new Set([...current, ...kinds])]
      : current.filter(kind => !kinds.includes(kind)));
  }

  async function save(action: "enable" | "disable" | "test" | "preferences") {
    if (!settings || !manager || busy) return;
    setBusy(true);
    setFeedback(undefined);
    const showFeedback = (text: string) => setFeedback({ text, section: action === "preferences" ? "preferences" : "device" });
    try {
      const payload: Record<string, unknown> = { action };
      if (action === "enable" || action === "preferences") payload.preferences = selected;
      if (action === "enable") {
        const applicationServerKey = applicationKey(settings.publicKey);
        // Ask Chrome from the click itself. On iOS the installed web app asks
        // through PushManager.subscribe(), keeping the original user gesture.
        if (device?.platform !== "ios" && window.Notification?.permission === "default") {
          const requested = await window.Notification.requestPermission();
          if (requested !== "granted") {
            setPermission(requested === "denied" ? "denied" : "prompt");
            showFeedback(requested === "denied"
              ? "El navegador bloqueó las notificaciones para Chile3X."
              : device?.browser === "chrome"
                ? "El permiso sigue pendiente. Si ves una campana junto a la dirección, selecciónala y elige Permitir."
                : "El permiso sigue pendiente. Puedes permitir los avisos desde los ajustes del sitio.");
            return;
          }
        }
        let current = subscription;
        if (current && !usesCurrentKey(current, settings.publicKey)) {
          await current.unsubscribe();
          setSubscription(null);
          throw new Error("Se renovó la clave de avisos. Pulsa nuevamente para activar las notificaciones.");
        }
        current ??= await manager.subscribe({ userVisibleOnly: true, applicationServerKey });
        setSubscription(current);
        setPermission("granted");
        payload.subscription = current.toJSON();
      }
      const request = new AbortController();
      const timeout = window.setTimeout(() => request.abort(), 10000);
      const response = await fetch(endpoint, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: request.signal,
      }).finally(() => window.clearTimeout(timeout));
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) {
        if (result?.reconnect) {
          const current = await manager.getSubscription();
          await current?.unsubscribe();
          setSubscription(null);
          setSettings({ ...settings, enabled: false });
        }
        throw new Error(result?.error || "No se pudo completar la solicitud de notificaciones.");
      }
      if (action === "test") {
        showFeedback("Aviso de prueba enviado. Revisa el centro de notificaciones de este dispositivo.");
        return;
      }
      if (action === "disable") {
        await subscription?.unsubscribe().catch(() => {});
        setSubscription(null);
      }
      const preferences = result.preferences ?? settings.preferences;
      setSettings({ ...settings, enabled: result.enabled, preferences });
      if (action !== "disable") setSelected(preferences);
      showFeedback(action === "enable" ? "Notificaciones activadas en este dispositivo."
        : action === "preferences" ? "Preferencias guardadas en este dispositivo."
        : "Notificaciones desactivadas en este dispositivo.");
    } catch (error) {
      if (action === "enable") setPermission(await pushPermission(manager, settings.publicKey));
      showFeedback(error instanceof DOMException && error.name === "NotAllowedError"
        ? "Permite las notificaciones en los ajustes del navegador o del teléfono."
        : error instanceof DOMException && error.name === "AbortError"
          ? "No hubo respuesta a tiempo. Revisa la conexión e inténtalo de nuevo."
        : error instanceof Error ? error.message : "No se pudo cambiar el estado de las notificaciones.");
    } finally {
      setBusy(false);
    }
  }

  const changed = settings && (selected.length !== settings.preferences.length || selected.some(kind => !settings.preferences.includes(kind)));
  const blocked = permission === "denied";
  const enabled = Boolean(settings?.enabled && subscription && !blocked && permission !== "prompt" && usesCurrentKey(subscription, settings.publicKey));
  const needsApp = device?.platform === "ios" && !device.installed;
  const windowsHref = device?.platform === "windows" ? windowsSettingsHref : undefined;
  const loadFailed = !loading && !settings && supported !== false;
  const status = needsApp ? "Requiere la app" : loading ? "Consultando avisos…" : loadFailed || supported === false ? "Avisos no disponibles"
    : blocked ? "Permiso bloqueado" : enabled ? "Avisos activados" : settings?.enabled ? "Suscripción por renovar"
      : permission === "prompt" ? "Permiso pendiente" : "Avisos sin activar";

  return <div className="mobile-push-settings">
    <section className="profile-form-section" aria-labelledby="mobile-push-device-title">
      <div className="mobile-push-device-header">
        <div>
          <h2 id="mobile-push-device-title">Avisos en este dispositivo</h2>
          {device && <div className="mobile-push-device-platform">
            <span><NotificationPlatformIcon name={device.installed ? "app" : device.browser} />{device.installed ? "App web instalada" : device.browserLabel}</span>
            {device.platformLabel && <span><NotificationPlatformIcon name={device.platform} />{device.platformLabel}</span>}
          </div>}
        </div>
        <span className="mobile-push-device-status" data-state={enabled ? "enabled" : blocked || loadFailed ? "error" : "pending"} role="status">{status}</span>
      </div>
      {blocked && <p>{device?.platform === "ios"
        ? "En Ajustes del iPhone o iPad, abre Notificaciones y permite los avisos de Chile3X."
        : device?.browser === "safari"
          ? "En Safari, abre Ajustes → Sitios web → Notificaciones y permite los avisos de Chile3X."
          : "Abre los permisos del sitio junto a la dirección y permite las notificaciones. Comprueba también los ajustes de avisos del sistema."}</p>}
      {needsApp && <p>Abre Chile3X desde su ícono en la pantalla de inicio para activar los avisos.</p>}
      {permission === "prompt" && device?.browser === "chrome" && !device.installed
        && <p>Chrome puede mostrar una campana junto a la dirección para aceptar el permiso.</p>}
      {enabled && <p>Envía un aviso de prueba para comprobar que llega a este dispositivo.</p>}
      {((manager && settings) || windowsHref) && <div className="mobile-push-actions">
        {manager && settings && <>
          {!enabled && <ActionButton className="button button-primary" type="button" disabled={busy || blocked} onClick={() => void save("enable")}>
            {settings.enabled ? "Renovar notificaciones" : "Activar notificaciones"}
          </ActionButton>}
          {enabled && <ActionButton className="button button-primary" type="button" disabled={busy} onClick={() => void save("test")}>
            <ActionIcon name="send" /> Enviar aviso de prueba
          </ActionButton>}
          {settings.enabled && <ActionButton className="button button-outline" type="button" disabled={busy} onClick={() => void save("disable")}>Desactivar notificaciones</ActionButton>}
        </>}
        {windowsHref && <ActionAnchor className="button button-outline" href={windowsHref}>
          <NotificationPlatformIcon name="windows" /> Gestionar avisos en Windows
        </ActionAnchor>}
      </div>}
      {needsApp
        ? <div className="mobile-push-actions">
          <ActionAnchor className="button button-outline" href="#app-web"><ActionIcon name="download" /> Ver cómo instalar en iPhone o iPad</ActionAnchor>
        </div>
        : supported === false && <p>{device?.platform === "ios"
          ? "Los avisos requieren iOS o iPadOS 16.4 o posterior."
          : "Los avisos web no están disponibles en esta ventana. Prueba en una ventana normal de Chrome o Edge."}</p>}
      {feedback?.section === "device" && <p className="mobile-push-feedback" role="status">{feedback.text}</p>}
      {loadFailed && <div className="mobile-push-actions">
        <ActionButton className="button button-outline" type="button" onClick={() => {
          setLoading(true);
          setFeedback(undefined);
          setLoadAttempt(attempt => attempt + 1);
        }}>Reintentar</ActionButton>
      </div>}
    </section>
    {settings && supported && <section className="profile-form-section" aria-labelledby="mobile-push-preferences-title">
      <h2 id="mobile-push-preferences-title">Tipos de avisos</h2>
      <p>Elige qué quieres recibir {device?.installed ? "en esta app" : "en este navegador"}. El aviso puede mostrar la acción y el nombre de usuario.</p>
      <MobilePushPreferenceGroups sections={settings.sections} preferences={new Set(selected)} onToggle={selectOptions} disabled={busy} />
      <p className="mobile-push-selection" aria-live="polite">{selected.length === 1 ? "1 tipo seleccionado" : `${selected.length} tipos seleccionados`}{changed ? " · Cambios pendientes de guardar" : ""}</p>
      {settings.enabled && <ActionButton className="button button-primary" type="button" disabled={busy || !changed} onClick={() => void save("preferences")}>Guardar preferencias</ActionButton>}
      {!settings.enabled && changed && <p>La selección se guardará al activar las notificaciones.</p>}
      {feedback?.section === "preferences" && <p role="status">{feedback.text}</p>}
    </section>}
    <WebAppInstallGuide device={device} feedback={feedback?.section === "install" ? feedback.text : undefined}
      onInstall={!device?.installed && installPrompt ? () => {
        void installPrompt.prompt().catch(() => setFeedback({ text: "Usa el menú del navegador para instalar Chile3X.", section: "install" }));
        setInstallPrompt(undefined);
      } : undefined} />
  </div>;
}
