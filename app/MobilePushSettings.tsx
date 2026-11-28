"use client";

import { useEffect, useState } from "react";
import { ActionButton } from "@/app/ActionButton";
import type { MobilePushSection } from "@/lib/mobile-push-options";

type Settings = { publicKey: string; enabled: boolean; preferences: string[]; sections: MobilePushSection[] };
type InstallPrompt = Event & { prompt: () => Promise<unknown> };
type Feedback = { text: string; section: "device" | "preferences" };
type Platform = "apple-mobile" | "android" | "desktop";
const endpoint = "/api/avisos-moviles";
const serviceWorker = "/mobile-push-worker.js";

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
  const permission = await manager.permissionState?.({ userVisibleOnly: true, applicationServerKey: applicationKey(publicKey) }).catch(() => undefined);
  if (permission) return permission;
  const browserPermission = window.Notification?.permission;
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
          <span>{title}</span><span className="mobile-push-count">{count} de {options.length}</span>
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

export function MobilePushSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(false);
  const [platform, setPlatform] = useState<Platform>();
  const [supported, setSupported] = useState<boolean>();
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [manager, setManager] = useState<PushManager>();
  const [permission, setPermission] = useState<PermissionState>();
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const mode = matchMedia("(display-mode: standalone)");
    const installEvent = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    const isInstalled = () => mode.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const checkInstallation = () => {
      const current = isInstalled();
      setInstalled(current);
      if (current) setInstallPrompt(undefined);
    };
    const initialize = async () => {
      checkInstallation();
      const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      setPlatform(appleMobile ? "apple-mobile" : /Android/i.test(navigator.userAgent) ? "android" : "desktop");
      if (appleMobile && !isInstalled()) {
        setSupported(false);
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
    mode.addEventListener("change", checkInstallation);
    return () => {
      controller.abort();
      window.removeEventListener("beforeinstallprompt", installEvent);
      window.removeEventListener("appinstalled", checkInstallation);
      mode.removeEventListener("change", checkInstallation);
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
        showFeedback("El proveedor aceptó el aviso de prueba. Revisa el centro de notificaciones de tu dispositivo.");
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
  const device = installed ? "esta app" : "este navegador";
  const status = blocked ? "Permiso bloqueado" : enabled ? "Avisos activados" : settings?.enabled ? "Suscripción por renovar" : "Avisos sin activar";

  return <div className="mobile-push-settings">
    <section className="profile-form-section">
      <h2>Avisos en {device}</h2>
      <p>Al tocar un aviso se abre su sección en Chile3X. El aviso puede mostrar el tipo de acción y un nombre de usuario. Los mensajes, documentos y datos sensibles se consultan dentro del sitio al iniciar sesión.</p>
      {loading && <p role="status">Consultando los avisos disponibles…</p>}
      {settings && supported && <p className="mobile-push-device-status" aria-live="polite"><strong>{status}</strong></p>}
      {blocked && <p>{installed && platform === "apple-mobile"
        ? "En Ajustes del iPhone o iPad, abre Notificaciones y permite los avisos de Chile3X."
        : "En Chrome, abre la información del sitio junto a la dirección y permite las notificaciones. Comprueba también que el sistema permita los avisos de tu navegador."}</p>}
      {manager && settings && <div className="mobile-push-actions">
        {!enabled && <ActionButton className="button button-primary" type="button" disabled={busy || blocked} onClick={() => void save("enable")}>{settings.enabled ? "Renovar notificaciones" : "Activar notificaciones"}</ActionButton>}
        {enabled && <ActionButton className="button button-outline" type="button" disabled={busy} onClick={() => void save("test")}>Enviar aviso de prueba</ActionButton>}
        {settings.enabled && <ActionButton className="button button-outline" type="button" disabled={busy} onClick={() => void save("disable")}>Desactivar notificaciones</ActionButton>}
      </div>}
      {supported === false && <p>{platform === "apple-mobile"
        ? "Para recibir avisos en iPhone o iPad, abre Chile3X desde su ícono en la pantalla de inicio. Se requiere iOS o iPadOS 16.4 o posterior."
        : "Este navegador no ha habilitado Web Push. Prueba en una ventana normal de Chrome actualizado."}</p>}
      {feedback?.section === "device" && <p role="status">{feedback.text}</p>}
      {!loading && !settings && supported !== false && <ActionButton className="button button-outline" type="button" onClick={() => {
        setLoading(true);
        setFeedback(undefined);
        setLoadAttempt(attempt => attempt + 1);
      }}>Reintentar</ActionButton>}
    </section>
    {settings && supported && <section className="profile-form-section">
      <h2>Tipos de avisos</h2>
      <p>Elige qué quieres recibir en {device}. Puedes marcar una sección completa o elegir avisos individuales.</p>
      <MobilePushPreferenceGroups sections={settings.sections} preferences={new Set(selected)} onToggle={selectOptions} disabled={busy} />
      <p className="mobile-push-selection" aria-live="polite">{selected.length === 1 ? "1 tipo seleccionado" : `${selected.length} tipos seleccionados`}{changed ? " · Cambios pendientes de guardar" : ""}</p>
      {settings.enabled && <ActionButton className="button button-primary" type="button" disabled={busy || !changed} onClick={() => void save("preferences")}>Guardar preferencias</ActionButton>}
      {!settings.enabled && changed && <p>La selección se guardará al activar las notificaciones.</p>}
      {feedback?.section === "preferences" && <p role="status">{feedback.text}</p>}
    </section>}
    <section className="profile-form-section">
      <h2>App web</h2>
      {installed ? <p>Estás usando la app web instalada de Chile3X.</p> : <>
        {platform && platform !== "apple-mobile" && <p>Puedes activar los avisos directamente en Chrome. Instala la app web si prefieres abrir Chile3X desde un ícono propio.</p>}
        {installPrompt && <ActionButton className="button button-outline" type="button" onClick={() => {
          void installPrompt.prompt().catch(() => setFeedback({ text: "Usa el menú del navegador para instalar Chile3X.", section: "device" }));
          setInstallPrompt(undefined);
        }}>Instalar Chile3X</ActionButton>}
        {platform === "apple-mobile" && <p>En Safari, toca Compartir y elige <strong>Agregar a pantalla de inicio</strong>. Si aparece <strong>Abrir como app web</strong>, actívalo. Abre Chile3X desde el nuevo ícono y activa los avisos allí.</p>}
        {platform === "android" && <p>En Chrome, abre el menú y elige <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong>.</p>}
      </>}
    </section>
  </div>;
}
