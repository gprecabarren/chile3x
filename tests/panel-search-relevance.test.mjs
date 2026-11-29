import test from "node:test";
import assert from "node:assert/strict";
import { helpAnswer, searchHelpTopics, searchPanelSections } from "../lib/help-search.ts";
import { visibleAdminSettingsSections } from "../lib/admin-settings-navigation.ts";

const panel = [
  { href: "/medios", label: "Medios", keywords: ["fotos", "archivos en revisión"] },
  { href: "/galeria", label: "Fotos de galería", keywords: ["marca de agua", "difuminar caras"] },
  { href: "/datos", label: "Mis datos", keywords: ["cambiar contraseña", "verificar correo"] },
  { href: "/avisos", label: "Notificaciones", keywords: ["no llegan avisos", "instalar app", "Chrome"] },
  { href: "/fotos", label: "Fotos", keywords: ["imágenes"] },
];

test("panel search places labels above aliases and related tasks", () => {
  assert.deepEqual(searchPanelSections(panel, "FOTÓS").map(entry => entry.href), ["/fotos", "/galeria", "/medios"]);
  assert.equal(searchPanelSections(panel, "¿Cómo cambio mi password?")[0]?.href, "/datos");
  assert.equal(searchPanelSections(panel, "¿Dónde puedo poner la marca de agua?")[0]?.href, "/galeria");
  assert.equal(searchPanelSections(panel, "¿Por qué no me llegan los avisos?")[0]?.href, "/avisos");
  assert.equal(searchPanelSections(panel, "notificacoines")[0]?.href, "/avisos");
  assert.equal(searchPanelSections(panel, "orbita orbital galactica").length, 0);
  assert.deepEqual(searchPanelSections(panel, " "), panel);
});

test("settings navigation and finder share role and owner restrictions", () => {
  const menu = (accessLevel, isProtectedOwner = false) =>
    visibleAdminSettingsSections({ accessLevel, isProtectedOwner }).map(section => section.slug);
  assert.deepEqual(menu("moderator"), []);
  assert.ok(menu("administrator").includes("operacion"));
  assert.ok(!menu("administrator").includes("aviso-publico"));
  assert.ok(!menu("owner").includes("aviso-publico"));
  assert.ok(menu("owner", true).includes("aviso-publico"));
});

test("help offers a spelling match below a direct match without treating it as a certain answer", () => {
  const guide = (id, title) => ({ id, title, aliases: [], summary: "", steps: [] });
  const real = guide("1", "Notificaciones");
  const typo = guide("2", "Notificacoines");
  assert.deepEqual(searchHelpTopics([typo, real], "notificaciones").map(({ topic }) => topic.id), ["1", "2"]);
  assert.equal(helpAnswer([real], "notificacoines").kind, "choices");
});
