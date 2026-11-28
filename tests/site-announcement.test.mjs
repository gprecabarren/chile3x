import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SITE_ANNOUNCEMENT, readSiteAnnouncement, SITE_ANNOUNCEMENT_LIMIT } from "../lib/site-announcement.ts";

function payload(enabled, message) {
  const form = new FormData();
  form.set("site_announcement_enabled", enabled);
  form.set("site_announcement_message", message);
  return form;
}

test("the announcement can be disabled or published with a complete bounded message", () => {
  assert.deepEqual(readSiteAnnouncement(payload("enabled", ` ${DEFAULT_SITE_ANNOUNCEMENT}\n`)), {
    enabled: "enabled", text: DEFAULT_SITE_ANNOUNCEMENT,
  });
  assert.deepEqual(readSiteAnnouncement(payload("enabled", "Un aviso\r\npara   el sitio")), {
    enabled: "enabled", text: "Un aviso para el sitio",
  });
  assert.deepEqual(readSiteAnnouncement(payload("disabled", "")), { enabled: "disabled", text: "" });
  assert.equal(readSiteAnnouncement(payload("enabled", " ")), null);
  assert.equal(readSiteAnnouncement(payload("on", "Aviso")), null);
  assert.equal(readSiteAnnouncement(payload("enabled", "a".repeat(SITE_ANNOUNCEMENT_LIMIT + 1))), null);
  const ambiguous = payload("enabled", "Aviso");
  ambiguous.append("site_announcement_enabled", "disabled");
  assert.equal(readSiteAnnouncement(ambiguous), null);
});
