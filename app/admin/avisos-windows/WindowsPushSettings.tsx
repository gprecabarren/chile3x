"use client";

import { useEffect, useState } from "react";
import { ActionAnchor, ActionButton } from "@/app/ActionButton";
import { MobilePushPreferenceGroups } from "@/app/MobilePushSettings";
import type { MobilePushSection } from "@/lib/mobile-push-options";

type Device = { id: string; lastActivity: number; preferences: string[] };
type Settings = { devices: Device[]; sections: MobilePushSection[] };
const endpoint = "/api/admin/avisos-windows";
const activityDate = new Intl.DateTimeFormat("es-CL", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santiago" });

async function api<T>(body?: object): Promise<T> {
  const res = await fetch(endpoint, body
    ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
    : { cache: "no-store" });
  const value = await res.json();
  if (!res.ok) throw new Error(value.error ?? "No se pudo completar la solicitud.");
  return value;
}

export function WindowsPushSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [active, setActive] = useState("");
  const [code, setCode] = useState("");
  const [preferences, setPreferences] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const current = settings?.devices.find(device => device.id === active) ?? settings?.devices[0];
  useEffect(() => {
    let cancelled = false;
    api<Settings>().then(result => {
      if (!cancelled) setSettings(result);
    }).catch(() => {
      if (!cancelled) setError("No se pudieron cargar los equipos vinculados.");
    });
    return () => { cancelled = true; };
  }, []);

  function choose(device: Device | undefined) {
    setActive(device?.id ?? "");
    setPreferences(device?.preferences ?? []);
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Inténtalo nuevamente."); }
    finally { setBusy(false); }
  }

  function toggle(kinds: string[], checked: boolean) {
    const chosen = new Set(active && current?.id === active ? preferences : current?.preferences);
    for (const kind of kinds) {
      if (checked) chosen.add(kind);
      else chosen.delete(kind);
    }
    setActive(current?.id ?? "");
    setPreferences([...chosen]);
  }

  const choices = active && current?.id === active ? preferences : current?.preferences ?? [];

  return <div className="mobile-push-settings windows-push-settings">
    <section className="sample-admin-card windows-push-card">
      <h2>Vincular equipo</h2>
      <p className="admin-notice"><strong>Descarga en revisión.</strong> Microsoft Defender detectó el ZIP publicado. Puedes recibir estos avisos desde Chrome mientras se revisa el instalador.</p>
      <p>Para vincular una instalación existente, genera un código y pégalo en la app. Dura cinco minutos y permite vincular un equipo.</p>
      <div className="mobile-push-actions">
        <ActionAnchor className="button button-primary" href="/admin/avisos-moviles">Configurar avisos del navegador</ActionAnchor>
        <ActionButton className="button button-outline" type="button" disabled={busy} onClick={() => void perform(async () => {
          const result = await api<{ code: string }>({ action: "code" });
          setCode(result.code);
          setNotice("Código listo. Pégalo en la app de Windows.");
        })}>Generar código</ActionButton>
      </div>
      {code && <div className="windows-push-code">
        <label>Código de vinculación<input readOnly value={code} onFocus={event => event.currentTarget.select()} /></label>
        <ActionButton className="button button-outline" type="button" onClick={() => void perform(async () => {
          try { await navigator.clipboard.writeText(code); }
          catch { throw new Error("Selecciona el código y cópialo manualmente."); }
          setNotice("Código copiado.");
        })}>Copiar código</ActionButton>
      </div>}
      <p>La app busca avisos cada minuto mientras está en la bandeja. Para consultar el detalle de un aviso se abre el panel en tu navegador.</p>
    </section>
    {error && <p className="admin-notice" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <section className="sample-admin-card windows-push-card">
      <h2>Equipos vinculados</h2>
      <ActionButton className="button button-outline" type="button" disabled={busy} onClick={() => void perform(async () => {
        setSettings(await api<Settings>());
        choose(undefined);
        setCode("");
        setNotice("Lista de equipos actualizada.");
      })}>Actualizar equipos</ActionButton>
      {settings && !current && <p>Aún no tienes equipos vinculados.</p>}
      {settings && current && <>
        <div className="windows-push-device">
          <label htmlFor="windows-push-device-select">Equipo</label>
          <select id="windows-push-device-select" value={current.id} disabled={busy} onChange={event => choose(settings.devices.find(device => device.id === event.currentTarget.value))}>
            {settings.devices.map(device => <option value={device.id} key={device.id}>Windows · {device.id.slice(0, 8)}</option>)}
          </select>
        </div>
        <p>Última actividad registrada el {activityDate.format(current.lastActivity * 1000)}.</p>
        <MobilePushPreferenceGroups sections={settings.sections} preferences={new Set(choices)} onToggle={toggle} disabled={busy} />
        <div className="mobile-push-actions">
          <ActionButton className="button button-primary" type="button" disabled={busy} onClick={() => void perform(async () => {
            await api({ action: "preferences", id: current.id, preferences: choices });
            setSettings({ ...settings, devices: settings.devices.map(device => device.id === current.id ? { ...device, preferences: choices } : device) });
            setNotice("Guardamos los avisos para este equipo.");
          })}>Guardar avisos</ActionButton>
          <ActionButton className="button button-outline" type="button" disabled={busy} onClick={() => void perform(async () => {
            await api({ action: "remove", id: current.id });
            setSettings({ ...settings, devices: settings.devices.filter(device => device.id !== current.id) });
            choose(undefined);
            setNotice("Equipo desvinculado.");
          })}>Desvincular equipo</ActionButton>
        </div>
      </>}
    </section>
  </div>;
}
