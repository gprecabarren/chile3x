-- NULL keeps the delivery choices of installations registered before this migration.
ALTER TABLE mobile_push_devices ADD COLUMN enabled_kinds TEXT
  CHECK (enabled_kinds IS NULL OR (json_valid(enabled_kinds) AND json_type(enabled_kinds)='array'));

DROP TRIGGER mobile_push_new_message;
DROP TRIGGER mobile_push_profile_approved;
DROP TRIGGER mobile_push_profile_approved_on_insert;
DROP TRIGGER mobile_push_admin_notification;
DROP TRIGGER mobile_push_audit;

ALTER TABLE mobile_push_pending RENAME TO mobile_push_pending_legacy;
CREATE TABLE mobile_push_pending (
  device_id TEXT NOT NULL REFERENCES mobile_push_devices(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 32 AND kind NOT GLOB '*[^a-z_]*'),
  revision TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  requested_at INTEGER NOT NULL DEFAULT (unixepoch()),
  available_at INTEGER NOT NULL DEFAULT (unixepoch()),
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (device_id, kind)
);
INSERT INTO mobile_push_pending SELECT * FROM mobile_push_pending_legacy;
DROP TABLE mobile_push_pending_legacy;
CREATE INDEX mobile_push_pending_due_idx ON mobile_push_pending(available_at);

-- Writes to this view dispatch events inside the originating transaction.
-- recipient_id may be NULL only for an administrative broadcast.
CREATE VIEW mobile_push_events AS
  SELECT '' AS kind, CAST(NULL AS TEXT) AS recipient_id, 0 AS admin_event WHERE 0;

CREATE TRIGGER mobile_push_dispatch INSTEAD OF INSERT ON mobile_push_events
BEGIN
  INSERT INTO mobile_push_pending(device_id,kind)
  SELECT d.id, CASE
    WHEN d.enabled_kinds IS NULL AND NEW.kind IN ('listing_created','listing_updated','media_pending') THEN 'moderation'
    WHEN d.enabled_kinds IS NULL AND NEW.kind GLOB 'audit_*' THEN 'audit'
    ELSE NEW.kind
  END
  FROM mobile_push_devices d
  JOIN users u ON u.id=d.user_id
  LEFT JOIN admin_github_access a ON a.user_id=u.id
  WHERE (NEW.recipient_id=d.user_id OR (NEW.admin_event=1 AND NEW.recipient_id IS NULL))
    AND u.is_active=1
    AND ((NEW.admin_event=0 AND u.role<>'admin') OR (NEW.admin_event=1 AND u.role='admin' AND a.is_active=1))
    AND (
      (d.enabled_kinds IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(d.enabled_kinds) WHERE value=NEW.kind))
      OR (d.enabled_kinds IS NULL AND (
        (NEW.admin_event=0 AND NEW.kind IN ('message','approved'))
        OR (NEW.admin_event=1 AND a.access_level IN ('owner','administrator','moderator') AND (
          NEW.kind IN ('registration','listing_created','listing_updated','media_pending')
          OR (d.audit_enabled=1 AND NEW.kind GLOB 'audit_*')
        ))
      ))
    )
  ON CONFLICT(device_id,kind) DO UPDATE SET revision=excluded.revision,requested_at=excluded.requested_at,
    available_at=excluded.available_at,attempts=0;
END;

CREATE TRIGGER mobile_push_remove_deselected AFTER UPDATE OF enabled_kinds ON mobile_push_devices
WHEN NEW.enabled_kinds IS NOT NULL AND OLD.enabled_kinds IS NOT NEW.enabled_kinds
BEGIN
  DELETE FROM mobile_push_pending WHERE device_id=NEW.id AND kind<>'test'
    AND kind NOT IN (SELECT value FROM json_each(NEW.enabled_kinds));
END;

CREATE TRIGGER mobile_push_new_message AFTER INSERT ON message_messages
WHEN NEW.sender_user_id IS NOT NULL
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  SELECT 'message', conversation.recipient, 0 FROM (
    SELECT c.id, CASE NEW.sender_role WHEN 'visitor' THEN c.owner_user_id ELSE c.visitor_user_id END AS recipient
    FROM message_conversations c WHERE c.id=NEW.conversation_id
  ) AS conversation
  WHERE conversation.recipient<>NEW.sender_user_id AND NOT EXISTS (
    SELECT 1 FROM message_conversation_preferences p WHERE p.conversation_id=conversation.id AND
    ((p.user_id=conversation.recipient AND p.is_muted=1) OR p.blocked_at IS NOT NULL)
  );
END;

CREATE TRIGGER mobile_push_profile_status AFTER UPDATE OF status ON profiles
WHEN OLD.status<>NEW.status AND NEW.status IN ('approved','rejected','paused','expired')
  AND NEW.trashed_at IS NULL AND NEW.is_demo=0
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  SELECT CASE NEW.status WHEN 'approved' THEN 'approved' WHEN 'rejected' THEN 'listing_rejected'
    ELSE 'listing_status' END, NEW.owner_id, 0;
END;

CREATE TRIGGER mobile_push_profile_approved_on_insert AFTER INSERT ON profiles
WHEN NEW.status='approved' AND NEW.trashed_at IS NULL AND NEW.is_demo=0
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('approved',NEW.owner_id,0);
END;

CREATE TRIGGER mobile_push_verification AFTER UPDATE OF verification_status,health_review_status ON profiles
WHEN NEW.trashed_at IS NULL AND NEW.is_demo=0
  AND (OLD.verification_status<>NEW.verification_status OR OLD.health_review_status<>NEW.health_review_status)
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('verification',NEW.owner_id,0);
END;

CREATE TRIGGER mobile_push_profile_media AFTER UPDATE OF moderation_status,r2_key ON profile_media
WHEN (OLD.moderation_status<>NEW.moderation_status AND NEW.moderation_status IN ('approved','rejected'))
  OR (OLD.r2_key<>NEW.r2_key AND NEW.moderation_status='approved')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  SELECT CASE NEW.moderation_status WHEN 'approved' THEN 'media_approved' ELSE 'media_rejected' END, owner_id, 0
  FROM profiles WHERE id=NEW.profile_id AND trashed_at IS NULL AND is_demo=0;
END;

CREATE TRIGGER mobile_push_exclusive_media AFTER UPDATE OF moderation_status ON exclusive_content_media
WHEN OLD.moderation_status<>NEW.moderation_status AND NEW.moderation_status IN ('approved','rejected')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  SELECT 'exclusive_media', owner_id, 0 FROM exclusive_content_collections WHERE id=NEW.collection_id;
END;

CREATE TRIGGER mobile_push_exclusive_access AFTER INSERT ON exclusive_content_access
WHEN NEW.user_id<>NEW.granted_by
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('exclusive_access',NEW.user_id,0);
END;

CREATE TRIGGER mobile_push_admin_notification AFTER INSERT ON admin_notifications
WHEN NEW.kind IN ('account_registered','profile_created','profile_updated','media_uploaded')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  SELECT CASE NEW.kind WHEN 'account_registered' THEN 'registration' WHEN 'profile_created' THEN 'listing_created'
    WHEN 'profile_updated' THEN 'listing_updated' ELSE 'media_pending' END, NULL, 1;
END;

CREATE TRIGGER mobile_push_audit AFTER INSERT ON admin_audit_logs
WHEN NEW.category IN ('access','accounts','profiles','media','reviews','reports','quality','news','sponsors','telegram','settings','security','forum')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('audit_' || NEW.category,NULL,1);
END;

CREATE TRIGGER mobile_push_review_received AFTER INSERT ON reviews
WHEN NEW.status IN ('pending','approved')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  SELECT 'review_received', owner_id, 0 FROM profiles
  WHERE id=NEW.profile_id AND owner_id<>NEW.author_id AND trashed_at IS NULL AND is_demo=0
  UNION ALL SELECT 'review_pending', NULL, 1 WHERE NEW.status='pending';
END;

CREATE TRIGGER mobile_push_review_decision AFTER UPDATE OF status ON reviews
WHEN OLD.status<>NEW.status AND NEW.status IN ('approved','rejected','removed')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('review_decision',NEW.author_id,0);
END;

CREATE TRIGGER mobile_push_profile_report AFTER INSERT ON profile_reports
WHEN NEW.status='pending'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('report_pending',NULL,1);
END;

CREATE TRIGGER mobile_push_report_decision AFTER UPDATE OF status ON profile_reports
WHEN OLD.status<>NEW.status AND NEW.reporter_id IS NOT NULL
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('report_decision',NEW.reporter_id,0);
END;

CREATE TRIGGER mobile_push_agency_notices AFTER INSERT ON agency_email_jobs
WHEN NEW.kind IN ('invitation','claim','accepted','declined','completed','revoked')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  SELECT CASE NEW.kind WHEN 'invitation' THEN 'agency_invite' WHEN 'claim' THEN 'agency_claim'
    ELSE 'agency_change' END, NEW.recipient_id, 0;
END;

CREATE TRIGGER mobile_push_agency_claim_pending AFTER UPDATE OF status ON agency_profile_claims
WHEN OLD.status<>'accepted' AND NEW.status='accepted'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('agency_claim_pending',NULL,1);
END;

CREATE TRIGGER mobile_push_intake AFTER INSERT ON private_sample_intakes
WHEN NEW.processed_at IS NULL
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('intake_created',NULL,1);
END;

CREATE TRIGGER mobile_push_bug_open AFTER INSERT ON bug_reports
WHEN NEW.status='new'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('bug_pending',NULL,1);
END;

CREATE TRIGGER mobile_push_bug_status AFTER UPDATE OF status ON bug_reports
WHEN OLD.status<>NEW.status
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('testing_update',NEW.reporter_id,0);
END;

CREATE TRIGGER mobile_push_bug_message AFTER INSERT ON bug_report_messages
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  SELECT 'testing_update', reporter_id, 0 FROM bug_reports WHERE id=NEW.report_id AND reporter_id<>NEW.author_id
  UNION ALL SELECT 'bug_reply', NULL, 1 FROM bug_reports WHERE id=NEW.report_id AND reporter_id=NEW.author_id;
END;

CREATE TRIGGER mobile_push_account_security AFTER INSERT ON account_auth_events
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('account_security',NEW.user_id,0);
END;

CREATE TRIGGER mobile_push_forum_replies AFTER INSERT ON forum_notifications
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('forum_reply',NEW.recipient_id,1);
END;

CREATE TRIGGER mobile_push_forum_reports AFTER INSERT ON forum_reports
WHEN NEW.status='open'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('forum_report',NULL,1);
END;

CREATE TRIGGER mobile_push_forum_media AFTER INSERT ON forum_attachments
WHEN NEW.moderation_status='pending'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('forum_report',NULL,1);
END;

CREATE TRIGGER mobile_push_telegram_cases AFTER INSERT ON telegram_moderation_cases
WHEN NEW.status='open'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('telegram_case',NULL,1);
END;

-- Track mobile delivery independently so it does not consume an email alert.
ALTER TABLE profile_city_alerts ADD COLUMN mobile_notified_at TEXT;
CREATE TRIGGER mobile_push_city_arrival AFTER UPDATE OF city,status,owner_hidden_at,trashed_at ON profiles
WHEN NEW.status='approved' AND NEW.is_demo=0 AND NEW.trashed_at IS NULL AND NEW.owner_hidden_at IS NULL
  AND (OLD.city<>NEW.city OR OLD.status<>NEW.status OR OLD.owner_hidden_at IS NOT NULL OR OLD.trashed_at IS NOT NULL)
  AND EXISTS (SELECT 1 FROM users WHERE id=NEW.owner_id AND is_active=1)
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  SELECT 'city_arrival', user_id, 0 FROM profile_city_alerts
  WHERE profile_id=NEW.id AND city=NEW.city AND mobile_notified_at IS NULL AND notified_at IS NULL;
  UPDATE profile_city_alerts SET mobile_notified_at=CURRENT_TIMESTAMP
  WHERE profile_id=NEW.id AND city=NEW.city AND mobile_notified_at IS NULL AND notified_at IS NULL
    AND EXISTS (SELECT 1 FROM mobile_push_devices d JOIN users u ON u.id=d.user_id
      WHERE d.user_id=profile_city_alerts.user_id AND u.is_active=1 AND u.role<>'admin'
        AND EXISTS (SELECT 1 FROM json_each(d.enabled_kinds) WHERE value='city_arrival'));
END;
