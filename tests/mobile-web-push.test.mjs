import test from "node:test";
import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { createECDH, randomBytes } from "node:crypto";
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/^\.\.?\/(?:lib\/|worker\/)?(?:mobile-push(?:-[\w-]+)?|admin-windows-push|admin-permissions|admin-audit-(?:actions|categories)|brand-icon-paths)$/.test(specifier)) specifier += ".ts";
    return nextResolve(specifier, context);
  },
});
const { mobilePushPayload, MOBILE_PUSH_MESSAGES, readMobilePushSubscription } = await import("../lib/mobile-push-policy.ts");
const { readMobilePushLink, resolveLegacyMobilePush } = await import("../lib/mobile-push-destination.ts");
const { mobilePushKeys } = await import("../lib/mobile-push-keys.ts");
const { deliverMobilePush } = await import("../worker/mobile-push.ts");
const { confirmWindowsPairing, pollWindowsPush, readWindowsPairing, windowsPushDevice } = await import("../lib/admin-windows-push.ts");
const { canDeliverMobilePush, effectiveMobilePushPreferences, mobilePushSections, readMobilePushPreferences } = await import("../lib/mobile-push-options.ts");
hooks.deregister();

const secret = "A".repeat(43);
const eventDetailsMigration = "0076_mobile_push_event_details.sql";
function subscription(recipient = createECDH("prime256v1")) {
  recipient.generateKeys();
  return {
    endpoint: "https://fcm.googleapis.com/fcm/send/example",
    keys: { p256dh: recipient.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") },
  };
}

function fixture({ beforeEventDetails = false } = {}) {
  const db = new DatabaseSync(":memory:");
  for (const name of readdirSync("drizzle").filter(name => name.endsWith(".sql")).sort()) {
    if (beforeEventDetails && name === eventDetailsMigration) break;
    db.exec(readFileSync(`drizzle/${name}`, "utf8"));
  }
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(`
    INSERT INTO users(id,email,username,role) VALUES
      ('test_owner','owner@example.invalid','push-owner','advertiser'),
      ('test_sender','sender@example.invalid','push-sender','visitor'),
      ('test_moderator','mod@example.invalid','push-moderator','admin'),
      ('test_editor','editor@example.invalid','push-editor','admin');
    INSERT INTO admin_github_access(id,github_login,user_id,access_level) VALUES
      ('test_moderator','push-moderator','test_moderator','moderator'),
      ('test_editor','push-editor','test_editor','editor');
    INSERT INTO profiles(id,owner_id,slug,type,display_name,region,city,status) VALUES
      ('push-profile','test_owner','push-profile','escort','Ficha local','Biobío','Concepción','pending');
    INSERT INTO message_conversations(id,profile_id,visitor_user_id,owner_user_id) VALUES
      ('push-chat','push-profile','test_sender','test_owner');
  `);
  for (const id of ["test_owner", "test_sender", "test_moderator", "test_editor"]) {
    const device = subscription();
    db.prepare("INSERT INTO mobile_push_devices(id,user_id,browser_key_hash,endpoint,public_key,auth_secret) VALUES(?,?,?,?,?,?)")
      .run(id, id, id, device.endpoint + "/" + id, device.keys.p256dh, device.keys.auth);
  }
  return db;
}

function d1Binding(db) {
  return {
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    prepare(query) {
      const statement = db.prepare(query);
      const bind = (...args) => ({
        all: async () => ({ results: statement.all(...args) }),
        first: async () => statement.get(...args),
        run: async () => statement.run(...args),
      });
      return { ...bind(), bind };
    },
  };
}

test("Windows pairing is one-time, keeps Web Push separate and checks access at delivery", async t => {
  const db = fixture();
  const d1 = d1Binding(db);
  const windowId = "window-test-device";
  const digest = "windows:test-device";
  const code = "test-code-hash";
  const canRead = async () => true;
  try {
    db.exec("INSERT INTO auth_sessions(id,user_id,token_hash,browser_key_hash,auth_method,expires_at) VALUES ('pair-session','test_moderator','local','windows-pair-browser','github',datetime('now','+1 hour'))");
    db.prepare("INSERT INTO admin_windows_pairings(user_id,session_id,code_hash,expires_at) VALUES ('test_moderator','pair-session',?,unixepoch()+300)").run(code);
    assert.equal(await windowsPushDevice(d1,digest),null);
    const gate = await readWindowsPairing(d1,code,digest,windowId);
    assert.ok(gate);
    assert.equal(await confirmWindowsPairing(d1,gate),true);
    assert.equal(await confirmWindowsPairing(d1,{ ...gate, deviceId: "retry-with-new-id" }),true);
    assert.equal(await confirmWindowsPairing(d1,{ ...gate, tokenHash: "windows:another-device", deviceId: "another-device" }),false);
    assert.equal((await windowsPushDevice(d1,digest)).id,windowId);
    db.exec("INSERT INTO users(id,email,username,creation_source) VALUES ('windows-registration','windows@example.invalid','windows-signup','self')");
    const deliveries = [];
    t.mock.method(globalThis,"fetch",async url => {
      deliveries.push(new URL(url).host);
      return new Response(null,{ status: 201 });
    });
    await deliverMobilePush({ DB: d1, X_SETTINGS_ENCRYPTION_KEY: secret });
    assert.deepEqual(deliveries,["fcm.googleapis.com"]);
    assert.equal(db.prepare("SELECT attempts FROM mobile_push_pending WHERE device_id=?").get(windowId).attempts,0);
    assert.equal(await pollWindowsPush(d1,windowId,[],async () => false),null);
    const [received] = await pollWindowsPush(d1,windowId,[],canRead);
    assert.match(received.path,/^\/admin\/avisos-moviles\/abrir\?tipo=registration&id=windows-registration$/);
    assert.match(received.body,/@windows-signup/);
    assert.doesNotMatch(received.body,/@example.invalid/);
    assert.deepEqual(await pollWindowsPush(d1,windowId,[],canRead),[received]);
    assert.deepEqual(await pollWindowsPush(d1,windowId,[received.id],canRead),[]);
    db.exec("INSERT INTO mobile_push_pending(device_id,kind) VALUES ('window-test-device','media_pending')");
    db.exec("UPDATE admin_github_access SET access_level='editor' WHERE id='test_moderator'");
    assert.deepEqual(await pollWindowsPush(d1,windowId,[],canRead),[]);
    db.exec("UPDATE admin_github_access SET is_active=0 WHERE id='test_moderator'");
    assert.equal(await windowsPushDevice(d1,digest),null);
    db.exec("UPDATE admin_github_access SET is_active=1 WHERE id='test_moderator'");
    assert.equal(await windowsPushDevice(d1,digest),null);
    assert.equal(await readWindowsPairing(d1,code,digest,windowId),null);
  } finally { db.close(); }
});

test("events queue only for the intended subscribers and cover opted-in audit", () => {
  const db = fixture();
  try {
    db.exec(`
      INSERT INTO message_messages(id,conversation_id,sender_user_id,sender_role,body) VALUES ('push-message','push-chat','test_sender','visitor','Mensaje privado');
      INSERT INTO users(id,email,username,creation_source) VALUES ('push-registration','signup@example.invalid','push-signup','self');
      INSERT INTO profile_media(id,profile_id,media_type,r2_key) VALUES ('push-moderation','push-profile','image','image-key');
      UPDATE profiles SET status='approved' WHERE id='push-profile';
      INSERT INTO admin_audit_logs(id,actor_email,category,action,entity_type,summary) VALUES ('ignored-audit','admin@example.invalid','access','audit','profile','Movimiento');
      UPDATE mobile_push_devices SET audit_enabled=1 WHERE id IN ('test_moderator','test_editor');
      INSERT INTO admin_audit_logs(id,actor_email,category,action,entity_type,summary) VALUES ('push-audit','admin@example.invalid','access','audit','profile','Movimiento');
    `);
    const pending = () => db.prepare("SELECT device_id || ':' || kind AS notice FROM mobile_push_pending ORDER BY notice").all().map(row => row.notice);
    assert.deepEqual(pending(), ["test_moderator:audit_access", "test_moderator:listing_status_admin", "test_moderator:media_pending", "test_moderator:registration", "test_owner:approved", "test_owner:message"]);
    db.exec(`
      DELETE FROM mobile_push_pending;
      INSERT INTO message_conversation_preferences(id,conversation_id,user_id,is_muted) VALUES ('push-muted','push-chat','test_owner',1);
      INSERT INTO message_messages(id,conversation_id,sender_user_id,sender_role,body) VALUES ('push-message-2','push-chat','test_sender','visitor','Silenciado');
      INSERT INTO profiles(id,owner_id,slug,type,display_name,region,city,status) VALUES
        ('push-approved','test_owner','push-approved','rental','Ficha aprobada','Biobío','Concepción','approved');
    `);
    assert.deepEqual(pending(), ["test_owner:approved"]);
    db.exec(`
      INSERT INTO auth_sessions(id,user_id,token_hash,browser_key_hash,expires_at) VALUES ('push-expired','test_owner','expired','test_owner',datetime('now','-1 day'));
      DELETE FROM auth_sessions WHERE id='push-expired';
    `);
    assert.deepEqual(pending(), ["test_owner:approved"]);
    db.exec(`
      INSERT INTO auth_sessions(id,user_id,token_hash,browser_key_hash,expires_at) VALUES ('push-live','test_owner','live','test_owner',datetime('now','+1 day'));
      DELETE FROM auth_sessions WHERE id='push-live';
      INSERT INTO auth_sessions(id,user_id,token_hash,browser_key_hash,expires_at) VALUES ('push-switched','test_owner','new','test_sender',datetime('now','+1 day'));
    `);
    assert.deepEqual(pending(), []);
    assert.equal(db.prepare("SELECT COUNT(*) total FROM mobile_push_devices").get().total, 2);
  } finally { db.close(); }
});

test("delivery encrypts Web Push, rechecks roles and removes expired provider endpoints", async t => {
  const db = fixture();
  try {
    db.exec(`INSERT INTO mobile_push_pending(device_id,kind) VALUES
      ('test_moderator','registration'),('test_editor','moderation'),('test_sender','test'),('test_owner','approved')`);
    const deliveries = [];
    t.mock.method(globalThis, "fetch", async (url, options) => {
      deliveries.push({ url, ...options });
      return new Response(null, { status: url.endsWith("test_owner") ? 410 : 201 });
    });
    await deliverMobilePush({ DB: d1Binding(db), X_SETTINGS_ENCRYPTION_KEY: secret });
    assert.equal(deliveries.length, 3);
    assert.equal(db.prepare("SELECT COUNT(*) total FROM mobile_push_pending").get().total, 0);
    assert.equal(db.prepare("SELECT COUNT(*) total FROM mobile_push_devices WHERE id='test_owner'").get().total, 0);
    for (const delivery of deliveries) {
      assert.equal(delivery.redirect, "manual");
      assert.equal(delivery.headers.get("content-encoding"), "aes128gcm");
      assert.match(delivery.headers.get("authorization"), /^vapid t=/);
      assert.ok(delivery.body.length > 100);
      assert.doesNotMatch(Buffer.from(delivery.body).toString(), /anuncios|registro|dispositivo/);
    }
  } finally { db.close(); }
});

test("event details migration keeps subscriptions, saved choices and previously enqueued jobs", () => {
  const db = fixture({ beforeEventDetails: true });
  try {
    db.exec(`
      UPDATE mobile_push_devices SET enabled_kinds='["media_pending"]' WHERE id='test_moderator';
      UPDATE mobile_push_devices SET enabled_kinds='[]' WHERE id='test_sender';
      INSERT INTO mobile_push_pending(device_id,kind) VALUES ('test_moderator','media_pending');
    `);
    const oldJob = db.prepare("SELECT revision FROM mobile_push_pending").get().revision;
    db.exec(readFileSync(`drizzle/${eventDetailsMigration}`, "utf8"));
    assert.equal(db.prepare("SELECT count(*) AS total FROM mobile_push_devices").get().total, 4);
    const choices = db.prepare("SELECT enabled_kinds FROM mobile_push_devices WHERE id=?");
    assert.deepEqual(JSON.parse(choices.get("test_moderator").enabled_kinds), ["media_pending", "exclusive_pending"]);
    assert.equal(choices.get("test_sender").enabled_kinds, "[]");
    assert.equal(choices.get("test_owner").enabled_kinds, null);
    assert.equal(db.prepare("SELECT revision FROM mobile_push_pending").get().revision, oldJob);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally { db.close(); }
});

test("listing pushes track submitted, hidden, paused, resumed, rejected, expired and trash states", () => {
  const db = fixture();
  try {
    db.exec(`
      UPDATE mobile_push_devices SET enabled_kinds='["approved","listing_rejected","listing_submitted","listing_status"]' WHERE id='test_owner';
      INSERT INTO profiles(id,owner_id,slug,type,display_name,region,city,status,handle) VALUES
        ('draft-push','test_owner','draft-push','rental','Borrador local','Biobío','Concepción','draft','draft-push');
    `);
    assert.equal(db.prepare("SELECT count(*) AS total FROM mobile_push_pending").get().total, 0);
    db.exec(`
      UPDATE profiles SET status='pending' WHERE id='draft-push';
      UPDATE profiles SET status='approved' WHERE id='draft-push';
      UPDATE profiles SET owner_hidden_at=CURRENT_TIMESTAMP WHERE id='draft-push';
      UPDATE profiles SET owner_hidden_at=NULL WHERE id='draft-push';
      UPDATE profiles SET status='paused' WHERE id='draft-push';
      UPDATE profiles SET status='pending' WHERE id='draft-push';
      UPDATE profiles SET status='rejected' WHERE id='draft-push';
      UPDATE profiles SET status='pending' WHERE id='draft-push';
      UPDATE profiles SET status='approved' WHERE id='draft-push';
      UPDATE profiles SET status='expired' WHERE id='draft-push';
      UPDATE profiles SET trashed_at=CURRENT_TIMESTAMP WHERE id='draft-push';
      UPDATE profiles SET trashed_at=NULL,status='draft' WHERE id='draft-push';
    `);
    const states = id => db.prepare("SELECT kind,context->>'state' AS state FROM mobile_push_pending WHERE device_id=? ORDER BY rowid")
      .all(id).map(row => row.kind + ":" + row.state);
    assert.deepEqual(states("test_owner"), ["listing_submitted:pending", "approved:approved", "listing_status:hidden",
      "listing_status:shown", "listing_status:paused", "listing_status:pending", "listing_rejected:rejected",
      "listing_submitted:pending", "approved:approved", "listing_status:expired", "listing_status:trashed", "listing_status:restored"]);
    assert.deepEqual(states("test_moderator"), ["listing_updated:pending", "listing_status_admin:approved", "listing_paused:hidden",
      "listing_resumed:shown", "listing_paused:paused", "listing_resumed:pending", "listing_status_admin:rejected",
      "listing_updated:pending", "listing_status_admin:approved", "listing_status_admin:expired", "listing_status_admin:trashed", "listing_status_admin:restored"]);
    assert.equal(states("test_sender").length,0);
    assert.equal(states("test_editor").length,0);
  } finally { db.close(); }
});

test("real Apple and Chromium payload formats identify audit actions, accounts and files without private data", async t => {
  const db = fixture();
  try {
    const recipients = new Map();
    const require = createRequire(import.meta.url);
    const ece = createRequire(require.resolve("web-push"))("http_ece");
    const kinds = '["registration","account_changes","audit_accounts","media_pending","exclusive_pending","identity_pending","medical_pending"]';
    db.exec("DELETE FROM mobile_push_devices WHERE id<>'test_moderator'; UPDATE admin_github_access SET access_level='administrator' WHERE id='test_moderator'");
    for (const host of ["web.push.apple.com", "fcm.googleapis.com"]) {
      const recipient = createECDH("prime256v1");
      const { keys } = subscription(recipient);
      recipients.set(host, { recipient, keys });
      if (host === "web.push.apple.com") {
        db.prepare("UPDATE mobile_push_devices SET endpoint=?,public_key=?,auth_secret=?,enabled_kinds=? WHERE id='test_moderator'")
          .run("https://" + host + "/test", keys.p256dh, keys.auth, kinds);
      } else {
        db.prepare(`INSERT INTO mobile_push_devices (id,browser_key_hash,user_id,endpoint,public_key,auth_secret,enabled_kinds)
          VALUES ('chrome','chrome','test_moderator',?,?,?,?)`).run("https://" + host + "/test", keys.p256dh, keys.auth, kinds);
      }
    }
    db.exec(`
      UPDATE profiles SET handle='qa-ficha' WHERE id='push-profile';
      INSERT INTO users(id,email,username,creation_source) VALUES ('new-account','private-address@example.invalid','qa-cliente','self');
      UPDATE users SET self_disabled_at=CURRENT_TIMESTAMP,is_active=0 WHERE id='new-account';
      INSERT INTO admin_audit_logs(id,actor_email,actor_github_login,category,action,outcome,entity_type,summary) VALUES
        ('audit-pass','private-admin@example.invalid','qa-admin','accounts','account.password_update','success','account','clave privada'),
        ('audit-reset','private-admin@example.invalid','qa-admin','accounts','account.reset_link','failure','account','enlace privado');
      INSERT INTO profile_media(id,profile_id,media_type,r2_key) VALUES
        ('p-photo-1','push-profile','image','secret-image-1'),('p-photo-2','push-profile','image','secret-image-2'),
        ('p-video','push-profile','video','secret-video');
      INSERT INTO exclusive_content_collections(id,owner_id) VALUES ('private-gallery','test_owner');
      INSERT INTO exclusive_content_media(id,collection_id,media_type,r2_key) VALUES ('extra-video','private-gallery','video','exclusive-file');
      INSERT INTO profile_verification_files(id,profile_id,kind,r2_key,content_type) VALUES
        ('identity-test','push-profile','identity','private-doc-id','application/pdf'),
        ('health-test','push-profile','medical','private-exam','application/pdf');
      UPDATE profile_verification_files SET r2_key='replacement-secret' WHERE id='health-test';
    `);
    const queued = db.prepare("SELECT context FROM mobile_push_pending").all().map(job => job.context).join(" ");
    assert.doesNotMatch(queued, /example\.invalid|clave privada|enlace privado|private-exam|replacement-secret/);
    const deliveries = [];
    t.mock.method(globalThis, "fetch", async (url, options) => {
      const host = new URL(url).hostname;
      const { recipient, keys } = recipients.get(host);
      const text = ece.decrypt(Buffer.from(options.body), {
        version: "aes128gcm", privateKey: recipient, authSecret: keys.auth,
      }).toString();
      deliveries.push({ host, topic: options.headers.get("topic"), payload: JSON.parse(text) });
      assert.doesNotMatch(text, /example\.invalid|clave privada|enlace privado|secret-|private-doc|replacement-secret/);
      return new Response(null, { status: 201 });
    });
    const env = { DB: d1Binding(db), X_SETTINGS_ENCRYPTION_KEY: secret };
    await deliverMobilePush(env);
    await deliverMobilePush(env);
    assert.equal(db.prepare("SELECT count(*) AS total FROM mobile_push_pending").get().total, 0);
    for (const host of recipients.keys()) {
      const received = deliveries.filter(delivery => delivery.host === host);
      assert.equal(received.length, 9);
      assert.equal(new Set(received.map(delivery => delivery.topic)).size, 9);
      const bodies = received.map(({ payload }) => payload.body);
      assert.ok(bodies.includes("@qa-cliente creó su cuenta en Chile3X."));
      assert.ok(bodies.includes("@qa-cliente desactivó su cuenta."));
      assert.ok(bodies.includes("@qa-admin cambió la contraseña de una cuenta."));
      assert.ok(bodies.includes("@qa-admin · Falló la acción «Envió un enlace de recuperación»."));
      assert.ok(bodies.includes("Se recibieron 2 fotos del anuncio @qa-ficha para revisión."));
      assert.ok(bodies.includes("Se recibió un video del anuncio @qa-ficha para revisión."));
      assert.ok(bodies.includes("Se recibió un video de contenido exclusivo para revisión."));
      assert.ok(bodies.includes("Se recibió el documento de identidad para revisión."));
      assert.ok(bodies.includes("Se reemplazó el examen médico y quedó en revisión."));
      for (const { topic, payload } of received) {
        assert.match(topic, /^[a-f0-9]{32}$/);
        assert.equal(topic, payload.notification.tag);
        assert.equal(payload.body, payload.notification.body);
      }
      const notice = kind => received.find(({ payload }) => payload.kind === kind).payload;
      assert.equal(notice("registration").notification.navigate, "https://chile3x.cl/admin/avisos-moviles/abrir?tipo=registration&id=new-account");
      assert.equal(notice("identity_pending").notification.navigate, "https://chile3x.cl/admin/avisos-moviles/abrir?tipo=identity_pending&id=push-profile");
      assert.equal(resolveLegacyMobilePush(new URL(notice("identity_pending").url, "https://chile3x.cl")), notice("identity_pending").destination);
      assert.match(notice("audit_accounts").notification.navigate, /\?tipo=audit_accounts&id=audit-(pass|reset)$/);
    }
  } finally { db.close(); }
});

test("queued account alerts respect ownership changes and a chat muted before delivery", async t => {
  const db = fixture();
  try {
    db.exec(`
      UPDATE mobile_push_devices SET enabled_kinds='["approved","message"]' WHERE id='test_owner';
      UPDATE mobile_push_devices SET enabled_kinds='[]' WHERE id<>'test_owner';
      UPDATE profiles SET status='approved' WHERE id='push-profile';
      INSERT INTO message_messages(id,conversation_id,sender_user_id,sender_role,body) VALUES
        ('late-muted','push-chat','test_sender','visitor','Texto privado');
      INSERT INTO message_conversation_preferences(id,conversation_id,user_id,is_muted) VALUES ('late-mute','push-chat','test_owner',1);
      UPDATE profiles SET owner_id='test_sender' WHERE id='push-profile';
    `);
    assert.equal(db.prepare("SELECT count(*) AS total FROM mobile_push_pending").get().total, 2);
    const fetch = t.mock.method(globalThis, "fetch", async () => assert.fail("private data sent after permission change"));
    await deliverMobilePush({ DB: d1Binding(db), X_SETTINGS_ENCRYPTION_KEY: secret });
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(db.prepare("SELECT count(*) AS total FROM mobile_push_pending").get().total, 0);
  } finally { db.close(); }
});

test("account alerts distinguish decisions, secure access changes and the chat link", () => {
  const db = fixture();
  try {
    db.exec(`
      UPDATE mobile_push_devices SET enabled_kinds='["message","documents_received","verification","media_approved","media_rejected","account_security","agency_change","email_verified"]'
        WHERE id='test_owner';
      INSERT INTO message_messages(id,conversation_id,sender_user_id,sender_role,body) VALUES
        ('specific-message','push-chat','test_sender','visitor','Contenido confidencial');
      INSERT INTO profile_media(id,profile_id,media_type,r2_key,is_profile_photo) VALUES
        ('pending-cover','push-profile','image','cover-key',1),('pending-video','push-profile','video','video-key',0);
      UPDATE profile_media SET moderation_status='approved' WHERE id='pending-cover';
      UPDATE profile_media SET moderation_status='rejected' WHERE id='pending-video';
      INSERT INTO profile_verification_files(id,profile_id,kind,r2_key,content_type) VALUES
        ('identity-test','push-profile','identity','identity-key','application/pdf');
      UPDATE profiles SET verification_status='reviewed',health_review_status='reviewed' WHERE id='push-profile';
      INSERT INTO account_auth_events(id,user_id,provider,action) VALUES ('secure-event','test_owner','apple','unlinked');
      UPDATE users SET password_hash='private-hash',email_verified_at=CURRENT_TIMESTAMP WHERE id='test_owner';
      INSERT INTO agency_email_jobs(id,recipient_id,kind) VALUES ('agency-revoked','test_owner','revoked');
    `);
    const rows = db.prepare("SELECT kind,context,quantity,revision FROM mobile_push_pending WHERE device_id='test_owner' ORDER BY rowid").all();
    const notices = rows.map(row => mobilePushPayload(row.kind, "https://chile3x.cl",
      row.context ? { context: JSON.parse(row.context), quantity: row.quantity, profileHandle: "qa-ficha" } : undefined, row.revision));
    assert.deepEqual(notices.map(notice => notice.body).sort(), [
      "Recibiste una consulta en el chat de tu anuncio.",
      "Se aprobó la foto de perfil del anuncio @qa-ficha.",
      "Se rechazó un video del anuncio @qa-ficha.",
      "Se recibió el documento de identidad para revisión.",
      "Se verificó la identidad de tu anuncio.",
      "Terminó la revisión de tu examen médico.",
      "Se desvinculó Apple de tu cuenta.",
      "Confirmamos el correo de tu cuenta.",
      "Se creó una contraseña para tu cuenta.",
      "Se retiró una vinculación de agencia o su permiso de gestión.",
    ].sort());
    assert.equal(notices[0].notification.navigate, "https://chile3x.cl/mi-cuenta/avisos-moviles/abrir?tipo=message&id=push-chat");
    assert.equal(notices[1].notification.navigate, "https://chile3x.cl/mi-cuenta/avisos-moviles/abrir?tipo=media_approved&id=push-profile");
    assert.doesNotMatch(JSON.stringify(notices), /Contenido confidencial|private-hash|identity-key|example\.invalid/);
  } finally { db.close(); }
});

test("mobile options are independent per installation and unknown or unauthorized kinds are rejected", () => {
  const advertiser = { role: "advertiser" };
  const moderator = { role: "admin", accessLevel: "moderator" };
  const support = { role: "admin", accessLevel: "support" };
  assert.deepEqual(effectiveMobilePushPreferences(advertiser), ["message", "approved", "listing_rejected", "listing_status"]);
  assert.deepEqual(effectiveMobilePushPreferences(moderator), ["registration", "listing_created", "listing_updated", "listing_paused", "listing_resumed",
    "listing_status_admin", "media_pending", "exclusive_pending", "identity_pending", "medical_pending"]);
  assert.equal(effectiveMobilePushPreferences(moderator, { enabled_kinds: null, audit_enabled: 1 }).filter(kind => kind.startsWith("audit_")).length, 13);
  assert.deepEqual(mobilePushSections(support).flatMap(section => section.options.map(option => option.kind)), ["report_pending", "bug_pending", "bug_reply"]);
  assert.deepEqual(readMobilePushPreferences([], advertiser), []);
  assert.equal(readMobilePushPreferences(["registration"], advertiser), null);
  assert.equal(readMobilePushPreferences(["audit_media"], support), null);
  assert.equal(readMobilePushPreferences(["message", "message"], advertiser), null);
  assert.equal(readMobilePushPreferences(["unknown"], advertiser), null);
  assert.equal(canDeliverMobilePush("forum_reply", moderator, { enabled_kinds: '["forum_reply"]', audit_enabled: 0 }), false);
  assert.equal(canDeliverMobilePush("report_pending", support, { enabled_kinds: '["report_pending"]', audit_enabled: 0 }), true);

  const db = fixture();
  try {
    db.exec(`
      INSERT INTO mobile_push_devices (id,browser_key_hash,user_id,endpoint,public_key,auth_secret,enabled_kinds)
      SELECT 'second_device','second_browser',user_id,endpoint || '/other',public_key,auth_secret,'["approved"]'
      FROM mobile_push_devices WHERE id='test_owner';
      UPDATE mobile_push_devices SET enabled_kinds='["message","media_approved"]' WHERE id='test_owner';
      UPDATE mobile_push_devices SET enabled_kinds='["audit_media","media_pending"]' WHERE id='test_moderator';
      INSERT INTO message_messages(id,conversation_id,sender_user_id,sender_role,body) VALUES
        ('granular-message','push-chat','test_sender','visitor','Privado');
      UPDATE profiles SET status='approved' WHERE id='push-profile';
      INSERT INTO profile_media(id,profile_id,media_type,r2_key) VALUES ('test-image','push-profile','image','test/none');
      UPDATE profile_media SET moderation_status='approved' WHERE id='test-image';
      INSERT INTO admin_notifications(id,kind,summary) VALUES
        ('ignored-new','profile_created','Nuevo'),('wanted-media','media_uploaded','Archivo');
      INSERT INTO admin_audit_logs(id,actor_email,category,action,entity_type,summary) VALUES
        ('ignored-login','admin@example.invalid','access','x','account','Acceso'),
        ('wanted-audit-media','admin@example.invalid','media','x','profile','Archivo');
    `);
    const pending = () => db.prepare("SELECT device_id || ':' || kind AS notice FROM mobile_push_pending ORDER BY notice").all().map(row => row.notice);
    assert.deepEqual(pending(), ["second_device:approved", "test_moderator:audit_media", "test_moderator:media_pending", "test_owner:media_approved", "test_owner:message"]);
    db.exec("UPDATE mobile_push_devices SET enabled_kinds='[]' WHERE id='test_owner'");
    assert.deepEqual(pending(), ["second_device:approved", "test_moderator:audit_media", "test_moderator:media_pending"]);
  } finally { db.close(); }
});

test("city arrivals respect each visitor's opt-in and cannot consume the email alert", () => {
  const db = fixture();
  try {
    db.exec(`
      INSERT INTO profile_city_alerts(id,profile_id,user_id,city) VALUES
        ('gps-1','push-profile','test_sender','Santiago');
      UPDATE mobile_push_devices SET enabled_kinds='["city_arrival"]' WHERE id='test_sender';
      UPDATE profiles SET city='Santiago',status='approved' WHERE id='push-profile';
    `);
    assert.equal(db.prepare("SELECT kind FROM mobile_push_pending WHERE device_id='test_sender'").get().kind, "city_arrival");
    const alert = db.prepare("SELECT mobile_notified_at,notified_at FROM profile_city_alerts WHERE id='gps-1'").get();
    assert.ok(alert.mobile_notified_at);
    assert.equal(alert.notified_at, null);
    db.exec(`
      DELETE FROM mobile_push_pending;
      UPDATE profiles SET city='Concepción' WHERE id='push-profile';
      UPDATE profiles SET city='Santiago' WHERE id='push-profile';
    `);
    assert.equal(db.prepare("SELECT kind FROM mobile_push_pending WHERE device_id='test_sender'").get(), undefined);
  } finally { db.close(); }
});

test("subscription providers and service worker destinations stay restricted", async () => {
  const keys = await mobilePushKeys(secret);
  assert.deepEqual(await mobilePushKeys(secret), keys);
  assert.notEqual((await mobilePushKeys("B".repeat(43))).publicKey, keys.publicKey);
  const device = subscription();
  assert.ok(readMobilePushSubscription(device));
  const apple = readMobilePushSubscription({
    endpoint: "https://web.push.apple.com/test",
    keys: { p256dh: device.keys.p256dh + "=", auth: device.keys.auth + "==" },
  });
  assert.deepEqual(apple, { endpoint: "https://web.push.apple.com/test", publicKey: device.keys.p256dh, authSecret: device.keys.auth });
  assert.equal(readMobilePushSubscription({ ...device, endpoint: "https://fcm.googleapis.com.example.invalid/send" }), null);
  const handlers = new Map();
  const notices = [];
  const opened = [];
  runInNewContext(readFileSync("public/mobile-push-worker.js", "utf8"), {
    URL,
    clients: { matchAll: async () => [], openWindow: async url => opened.push(url) },
    self: {
      addEventListener: (type, callback) => handlers.set(type, callback),
      registration: { showNotification: async (_title, options) => notices.push(options) },
      location: { origin: "https://chile3x.cl" },
    },
  });
  assert.equal(handlers.has("fetch"), false);
  for (const kind of Object.keys(MOBILE_PUSH_MESSAGES)) {
    const notice = mobilePushPayload(kind, "https://chile3x.cl");
    assert.equal(notice.web_push, 8030);
    assert.equal(notice.notification.navigate, "https://chile3x.cl" + (notice.destination ?? notice.url));
    assert.equal(resolveLegacyMobilePush(new URL(notice.url, "https://chile3x.cl")), notice.destination);
    assert.match(notice.notification.icon, /chile3x-icon-black-192-\d+\.png$/);
    handlers.get("push")({ data: { json: () => notice }, waitUntil: () => {} });
  }
  handlers.get("push")({ data: { json: () => ({ body: "Prueba", url: "https://example.invalid" }) }, waitUntil: () => assert.fail("forbidden destination") });
  handlers.get("push")({ data: { json: () => ({ body: "Prueba", url: "//example.invalid/admin/actividad" }) }, waitUntil: () => assert.fail("forbidden origin") });
  assert.equal(notices.length, Object.keys(MOBILE_PUSH_MESSAGES).length);
  const details = mobilePushPayload("medical_pending", "https://chile3x.cl", {
    context: { profile: "prf_example", document: "medical", state: "receive" }, quantity: 1,
  }, "b".repeat(32));
  handlers.get("push")({ data: { json: () => details }, waitUntil: () => {} });
  assert.equal(notices.at(-1).tag, "b".repeat(32));
  let opening;
  handlers.get("notificationclick")({
    notification: { ...notices.at(-1), close() {} }, waitUntil: promise => { opening = promise; },
  });
  await opening;
  assert.deepEqual(opened, ["https://chile3x.cl/admin/avisos-moviles/abrir?tipo=medical_pending&id=prf_example"]);
});

test("sample audit notices carry the exact event that referred to the sample", () => {
  const db = fixture();
  try {
    db.exec(`
      UPDATE mobile_push_devices SET audit_enabled=1 WHERE id='test_moderator';
      INSERT INTO admin_audit_logs(id,actor_email,actor_github_login,category,action,entity_type,entity_id,summary,after_data)
      VALUES ('audit-share','qa@example.invalid','qa','profiles','sample.share','sample','sam-0','Enlace guardado','{"token":"private-key"}'),
        ('audit-upload','qa@example.invalid','qa','media','sample.upload','sample','sam-0','Archivo','{"r2Key":"private-file"}');
    `);
    for (const [kind, id] of [["audit_profiles", "audit-share"], ["audit_media", "audit-upload"]]) {
      const queued = db.prepare("SELECT context FROM mobile_push_pending WHERE device_id='test_moderator' AND kind=?").get(kind);
      const push = mobilePushPayload(kind, "https://chile3x.cl", { context: JSON.parse(queued.context), quantity: 1 });
      const target = new URL(push.notification.navigate);
      assert.equal(target.pathname, "/admin/avisos-moviles/abrir");
      assert.deepEqual(readMobilePushLink(target.searchParams, "admin"), { kind, id, action: null, file: null });
      assert.doesNotMatch(JSON.stringify(push), /private-key|private-file|example\.invalid/);
    }
    const invalid = readMobilePushLink(new URLSearchParams({ tipo: "audit_profiles", id: "/admin/muestras", accion: "unknown" }), "admin");
    assert.deepEqual(invalid, { kind: "audit_profiles", id: null, action: null, file: null });
    assert.equal(readMobilePushLink(new URLSearchParams({ tipo: "audit_profiles" }), "account").kind, "test");
  } finally { db.close(); }
});

test("notification click navigates an already-open panel and corrects a cold start at home", async () => {
  const handlers = new Map();
  const calls = [];
  let windows = [];
  const front = { url: "https://chile3x.cl/", navigate: async url => {
    calls.push(["navigate", url]);
    return { focus: async () => calls.push(["focus", url]) };
  } };
  runInNewContext(readFileSync("public/mobile-push-worker.js", "utf8"), {
    URL,
    clients: {
      claim: async () => {},
      matchAll: async () => windows,
      openWindow: async url => { calls.push(["open", url]); return front; },
    },
    self: { location: { origin: "https://chile3x.cl" }, addEventListener: (type, callback) => handlers.set(type, callback) },
  });
  const target = "https://chile3x.cl/admin/avisos-moviles/abrir?tipo=audit_media&id=audit-upload";
  const click = async notification => {
    let result;
    handlers.get("notificationclick")({ notification: { ...notification, close() {} }, waitUntil: promise => { result = promise; } });
    await result;
  };
  await click({ navigate: target });
  assert.deepEqual(calls.splice(0), [["open", target], ["navigate", target], ["focus", target]]);
  windows = [{ ...front, url: "https://chile3x.cl/admin" }];
  await click({ data: { url: new URL(target).pathname + new URL(target).search } });
  assert.deepEqual(calls.splice(0), [["navigate", target], ["focus", target]]);
  await click({ navigate: "https://example.invalid/admin/avisos-moviles/abrir" });
  assert.deepEqual(calls, []);
});

test("Cloudflare runtime delivers an encrypted test to Apple and reports the provider response", async () => {
  const require = createRequire(pathToFileURL(realpathSync("node_modules/wrangler/package.json")));
  const { Miniflare } = await import(pathToFileURL(require.resolve("miniflare")).href);
  const { build } = require("esbuild");
  const bundle = await build({
    stdin: {
      contents: `
        import { sendMobilePush } from "./worker/mobile-push.ts";
        import { mobilePushKeys } from "./lib/mobile-push-keys.ts";
        export default { async fetch(request) {
          const keys = await mobilePushKeys(${JSON.stringify(secret)});
          const { keys: recipient } = ${JSON.stringify(subscription())};
          const device = {
            id: "test-device", endpoint: "https://web.push.apple.com" + new URL(request.url).pathname,
            public_key: recipient.p256dh, auth_secret: recipient.auth
          };
          return Response.json({ result: await sendMobilePush(null, keys, device, "test") });
        } };
      `,
      resolveDir: process.cwd(),
    },
    bundle: true, platform: "node", format: "esm", write: false,
    banner: { js: 'import { createRequire } from "node:module"; const require = createRequire("/worker.mjs");' },
  });
  const worker = new Miniflare({
    modules: true,
    compatibilityDate: "2026-05-22",
    compatibilityFlags: ["nodejs_compat"],
    script: bundle.outputFiles[0].text,
    outboundService: async request => {
      const url = new URL(request.url);
      assert.equal(url.hostname, "web.push.apple.com");
      assert.equal(request.method, "POST");
      assert.equal(request.headers.get("urgency"), "high");
      assert.equal(request.headers.get("content-encoding"), "aes128gcm");
      assert.match(request.headers.get("authorization"), /^vapid t=/);
      assert.ok((await request.arrayBuffer()).byteLength > 100);
      return new Response(null, { status: url.pathname === "/reject" ? 403 : 201 });
    },
  });
  try {
    const response = await worker.dispatchFetch("http://workers.test/accept");
    assert.deepEqual(await response.json(), { result: "accepted" });
    const failure = await worker.dispatchFetch("http://workers.test/reject");
    assert.deepEqual(await failure.json(), { result: "retry" });
  } finally { await worker.dispose(); }
});
