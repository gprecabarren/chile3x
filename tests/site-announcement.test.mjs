import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SITE_ANNOUNCEMENT, readSiteAnnouncement, readSiteAnnouncementSpeed, SITE_ANNOUNCEMENT_LIMIT } from "../lib/site-announcement.ts";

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

test("the announcement accepts all eight speed multipliers and defaults to 1.0", () => {
  assert.equal(readSiteAnnouncementSpeed(undefined), "1.0");
  assert.equal(readSiteAnnouncementSpeed("unexpected"), "1.0");
  for (const speed of ["0.25", "0.5", "1.0", "1.5", "1.72", "2.0", "2.25", "2.5"]) {
    const form = payload("enabled", "Aviso");
    form.set("site_announcement_speed", speed);
    assert.deepEqual(readSiteAnnouncement(form), { enabled: "enabled", text: "Aviso", speed });
    assert.equal(readSiteAnnouncementSpeed(speed), speed);
  }
  const form = payload("enabled", "Aviso");
  form.set("site_announcement_speed", "1.73");
  assert.equal(readSiteAnnouncement(form), null);
  form.set("site_announcement_speed", "slow");
  form.append("site_announcement_speed", "fast");
  assert.equal(readSiteAnnouncement(form), null);
  const onlySpeed = new FormData();
  onlySpeed.set("site_announcement_speed", "fast");
  assert.equal(readSiteAnnouncement(onlySpeed), null);
});

test("saved settings and open forms with legacy speed names resolve to supported multipliers", () => {
  for (const [old, speed] of [["slow", "0.5"], ["normal", "1.0"], ["fast", "1.5"]]) {
    assert.equal(readSiteAnnouncementSpeed(old), speed);
    const form = payload("enabled", "Aviso");
    form.set("site_announcement_speed", old);
    assert.equal(readSiteAnnouncement(form).speed, speed);
  }
});
