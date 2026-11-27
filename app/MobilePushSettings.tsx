"use client";

import { useEffect, useState } from "react";
import { ActionButton } from "@/app/ActionButton";
import type { MobilePushSection } from "@/lib/mobile-push-options";

type Settings = { publicKey: string; enabled: boolean; preferences: string[]; sections: MobilePushSection[] };
type InstallPrompt = Event & { prompt: () => Promise<unknown> };
type Feedback = { text: string; section: "device" | "preferences" };
const endpoint = "/api/avisos-moviles";
const serviceWorker = "/mobile-push-worker.js";

function applicationKey(value: string) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/") + "="), char => char.charCodeAt(0));
}

async function legacyPushManager() {
  if (!("serviceWorker" in navigator)) return;
  let timeout = 0;
  try {
    return await Promise.race([
      navigator.serviceWorker.register(serviceWorker, { updateViaCache: "none" })
        .then(() => navigator.serviceWorker.ready).then(worker => worker.pushManager),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(() => reject(new Error("La app no pudo preparar los avisos. Cierra y vuelve a abrir Chile3X desde su ícono.")), 10000);
      }),
    ]);
  } finally {
    window.clearTimeout(timeout);
  }
}

export function MobilePushSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [registered, setRegistered] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(false);
  const [supported, setSupported] = useState<boolean>();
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
    const checkInstallation = () => setInstalled(isInstalled());
    const initialize = async () => {
      checkInstallation();
      const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (appleMobile && !isInstalled()) {
        setSupported(false);
        return;
      }
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        const current = await response.json() as Settings & { error?: string };
        if (!response.ok) throw new Error(current.error);
        if (!Array.isArray(current.preferences) || !Array.isArray(current.sections)) {
          throw new Error("Cierra y vuelve a abrir Chile3X para cargar las preferencias de avisos.");
        }
        const push = (window as Window & { pushManager?: PushManager }).pushManager ?? await legacyPushManager();
        const currentSubscription = await push?.getSubscription() ?? null;
        const options = { userVisibleOnly: true, applicationServerKey: applicationKey(current.publicKey) };
        const state = push?.permissionState
          ? await push.permissionState(options).catch(() => undefined)
          : undefined;
        if (!controller.signal.aborted) {
          setSupported(Boolean(push));
          setManager(push);
          setPermission(state);
          setSubscription(currentSubscription);
          setRegistered(current.enabled);
          setSettings({ ...current, enabled: current.enabled && Boolean(currentSubscription) && state !== "denied" });
          setSelected(current.preferences);
        }
      } catch (error) {
        if (!controller.signal.aborted) setFeedback({
          text: error instanceof Error ? error.message : "No se pudo consultar el estado.", section: "device",
        });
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
  }, []);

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
        if (typeof Notification !== "undefined" && Notification.permission === "denied") {
          throw new Error("Permite las notificaciones de Chile3X en los ajustes del teléfono o del navegador.");
        }
        const applicationServerKey = applicationKey(settings.publicKey);
        let current = subscription;
        if (current?.options?.applicationServerKey) {
          const oldKey = new Uint8Array(current.options.applicationServerKey);
          if (oldKey.length !== applicationServerKey.length || !oldKey.every((byte, index) => byte === applicationServerKey[index])) {
            await current.unsubscribe();
            setSubscription(null);
            throw new Error("Se renovó la clave de avisos. Pulsa nuevamente para activar las notificaciones.");
          }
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
      const result = await response.json();
      if (!response.ok) {
        if (result.reconnect) {
          const current = await manager.getSubscription();
          await current?.unsubscribe();
          setSubscription(null);
          setRegistered(false);
          setSettings({ ...settings, enabled: false });
        }
        throw new Error(result.error || "No se pudo guardar la configuración.");
      }
      if (action === "test") {
        showFeedback("El proveedor aceptó el aviso de prueba. Revisa el Centro de notificaciones del teléfono.");
        return;
      }
      if (action === "disable") {
        await subscription?.unsubscribe().catch(() => {});
        setSubscription(null);
      }
      const preferences = result.preferences ?? settings.preferences;
      setSettings({ ...settings, enabled: result.enabled, preferences });
      setRegistered(result.enabled);
      if (action !== "disable") setSelected(preferences);
      showFeedback(action === "enable" ? "Notificaciones activadas en este dispositivo."
        : action === "preferences" ? "Preferencias guardadas en este dispositivo."
        : "Notificaciones desactivadas en este dispositivo.");
    } catch (error) {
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

  return <div className="mobile-push-settings">
    <section className="profile-form-section">
      <h2>Avisos en este dispositivo</h2>
      <p>Al tocar un aviso se abre su sección en Chile3X. El aviso puede mostrar el tipo de acción y un nombre de usuario. Los mensajes, documentos y datos sensibles se consultan dentro del sitio al iniciar sesión.</p>
      {settings && supported && <p><strong>{permission === "denied" ? "Permiso bloqueado en el dispositivo" : settings.enabled ? "Avisos activados" : "Avisos sin activar"}</strong></p>}
      <div className="mobile-push-actions">
        {manager && settings && !settings.enabled && <ActionButton className="button button-primary" type="button" disabled={busy} onClick={() => void save("enable")}>Activar notificaciones</ActionButton>}
        {supported && settings?.enabled && <ActionButton className="button button-outline" type="button" disabled={busy} onClick={() => void save("test")}>Enviar aviso de prueba</ActionButton>}
        {registered && manager && <ActionButton className="button button-outline" type="button" disabled={busy} onClick={() => void save("disable")}>Desactivar notificaciones</ActionButton>}
      </div>
      {supported === false && <p>Para recibir avisos en iPhone o iPad, abre la app desde la pantalla de inicio con iOS o iPadOS 16.4 o posterior. En Android, usa un navegador compatible como Chrome.</p>}
      {feedback?.section === "device" && <p role="status">{feedback.text}</p>}
    </section>
    {settings && supported && <section className="profile-form-section">
      <h2>Tipos de avisos</h2>
      <p>Elige qué quieres recibir en este dispositivo. Puedes marcar una sección completa o elegir avisos individuales.</p>
      <div className="mobile-push-sections">
        {settings.sections.map(({ id, title, options }, index) => {
          const count = options.filter(option => selected.includes(option.kind)).length;
          return <details className="mobile-push-category" key={id} open={index === 0}>
            <summary id={`mobile-push-section-${id}`}>
              <span>{title}</span><span className="mobile-push-count">{count} de {options.length}</span>
            </summary>
            <div role="group" aria-labelledby={`mobile-push-section-${id}`} className="mobile-push-options">
              {options.length > 1 && <label className="mobile-push-option mobile-push-select-all">
                <input type="checkbox" checked={count === options.length} disabled={busy}
                  ref={input => { if (input) input.indeterminate = count > 0 && count < options.length; }}
                  aria-label={`Marcar todos en ${title}`}
                  onChange={event => selectOptions(options.map(option => option.kind), event.currentTarget.checked)} />
                <span>Marcar todos</span>
              </label>}
              {options.map(option => <label className="mobile-push-option" key={option.kind}>
                <input type="checkbox" checked={selected.includes(option.kind)} disabled={busy}
                  onChange={event => selectOptions([option.kind], event.currentTarget.checked)} />
                <span>{option.label}</span>
              </label>)}
            </div>
          </details>;
        })}
      </div>
      <p className="mobile-push-selection" aria-live="polite">{selected.length === 1 ? "1 tipo seleccionado" : `${selected.length} tipos seleccionados`}{settings.enabled && changed ? " · Cambios pendientes de guardar" : ""}</p>
      {settings.enabled && <ActionButton className="button button-primary" type="button" disabled={busy || !changed} onClick={() => void save("preferences")}>Guardar preferencias</ActionButton>}
      {feedback?.section === "preferences" && <p role="status">{feedback.text}</p>}
    </section>}
    <section className="profile-form-section">
      <h2>Instalación</h2>
      {installed ? <p>Estás usando Chile3X desde la app instalada.</p> : <>
        {installPrompt && <ActionButton className="button button-outline" type="button" onClick={() => {
          void installPrompt.prompt().catch(() => setFeedback({ text: "Usa el menú del navegador para instalar Chile3X.", section: "device" }));
          setInstallPrompt(undefined);
        }}>Instalar Chile3X</ActionButton>}
        <ol>
          <li><strong>iPhone o iPad.</strong> En Safari, toca Compartir y elige <strong>Agregar a pantalla de inicio</strong>. Si aparece <strong>Abrir como app web</strong>, actívalo. Abre Chile3X desde el ícono y activa los avisos allí.</li>
          <li><strong>Android.</strong> En Chrome, abre el menú y elige <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong>. Después, activa los avisos desde Chile3X.</li>
        </ol>
      </>}
    </section>
  </div>;
}
