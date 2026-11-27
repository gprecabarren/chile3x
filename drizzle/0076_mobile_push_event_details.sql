-- Keep subscriptions and queued legacy deliveries during the rolling release.
-- Whitespace around CASE and END keeps Wrangler's local SQL splitter inside triggers.
DROP TRIGGER mobile_push_dispatch;
DROP TRIGGER mobile_push_remove_deselected;
DROP TRIGGER mobile_push_new_message;
DROP TRIGGER mobile_push_profile_status;
DROP TRIGGER mobile_push_profile_approved_on_insert;
DROP TRIGGER mobile_push_verification;
DROP TRIGGER mobile_push_profile_media;
DROP TRIGGER mobile_push_exclusive_media;
DROP TRIGGER mobile_push_exclusive_access;
DROP TRIGGER mobile_push_admin_notification;
DROP TRIGGER mobile_push_audit;
DROP TRIGGER mobile_push_review_received;
DROP TRIGGER mobile_push_review_decision;
DROP TRIGGER mobile_push_profile_report;
DROP TRIGGER mobile_push_report_decision;
DROP TRIGGER mobile_push_agency_notices;
DROP TRIGGER mobile_push_agency_claim_pending;
DROP TRIGGER mobile_push_bug_status;
DROP TRIGGER mobile_push_bug_message;
DROP TRIGGER mobile_push_account_security;
DROP TRIGGER mobile_push_forum_replies;
DROP TRIGGER mobile_push_forum_media;
DROP TRIGGER mobile_push_telegram_cases;
DROP TRIGGER mobile_push_city_arrival;

ALTER TABLE mobile_push_pending RENAME TO mobile_push_pending_legacy;
CREATE TABLE mobile_push_pending (
  device_id TEXT NOT NULL REFERENCES mobile_push_devices(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 32 AND kind NOT GLOB '*[^a-z_]*'),
  revision TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  requested_at INTEGER NOT NULL DEFAULT (unixepoch()),
  available_at INTEGER NOT NULL DEFAULT (unixepoch()),
  attempts INTEGER NOT NULL DEFAULT 0,
  context TEXT CHECK (context IS NULL OR json_valid(context)),
  group_key TEXT,
  quantity INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (device_id,kind,revision)
);
INSERT INTO mobile_push_pending(device_id,kind,revision,requested_at,available_at,attempts)
SELECT device_id,kind,revision,requested_at,available_at,attempts FROM mobile_push_pending_legacy;
DROP TABLE mobile_push_pending_legacy;
CREATE INDEX mobile_push_pending_due_idx ON mobile_push_pending(available_at);
-- Group only identical unsent events for a single target. In-flight deliveries
-- retain their revision and payload, even when another upload arrives.
CREATE UNIQUE INDEX mobile_push_pending_group_idx ON mobile_push_pending(device_id,kind,group_key)
WHERE group_key IS NOT NULL AND attempts=0;

DROP VIEW mobile_push_events;
CREATE VIEW mobile_push_events AS
SELECT '' AS kind, NULL AS recipient_id, 0 AS admin_event, NULL AS context, NULL AS group_key WHERE 0;

CREATE TRIGGER mobile_push_dispatch INSTEAD OF INSERT ON mobile_push_events
BEGIN
  INSERT INTO mobile_push_pending(device_id,kind,context,group_key)
  SELECT d.id,NEW.kind,NEW.context,NEW.group_key
  FROM mobile_push_devices d
  JOIN users u ON u.id=d.user_id
  LEFT JOIN admin_github_access a ON a.user_id=u.id
  WHERE (NEW.recipient_id=d.user_id OR (NEW.admin_event=1 AND NEW.recipient_id IS NULL))
    AND u.is_active=1
    AND ((NEW.admin_event=0 AND u.role<>'admin') OR (NEW.admin_event=1 AND u.role='admin' AND a.is_active=1))
    AND (NEW.kind<>'account_changes' OR a.access_level IN ('owner','administrator'))
    AND (
      (d.enabled_kinds IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(d.enabled_kinds) WHERE value=NEW.kind))
      OR (d.enabled_kinds IS NULL AND (
        (NEW.admin_event=0 AND NEW.kind IN ('message','approved','listing_rejected','listing_status'))
        OR (NEW.admin_event=1 AND a.access_level IN ('owner','administrator','moderator') AND (
          NEW.kind IN ('registration','account_changes','listing_created','listing_updated','listing_paused',
            'listing_resumed','listing_status_admin','media_pending','exclusive_pending','identity_pending','medical_pending')
          OR (d.audit_enabled=1 AND NEW.kind GLOB 'audit_*')
        ))
      ))
    )
  ON CONFLICT(device_id,kind,group_key) WHERE group_key IS NOT NULL AND attempts=0 DO UPDATE SET
    context=excluded.context,quantity=mobile_push_pending.quantity+1;
END;

CREATE TRIGGER mobile_push_remove_deselected AFTER UPDATE OF enabled_kinds ON mobile_push_devices
WHEN NEW.enabled_kinds IS NOT NULL AND OLD.enabled_kinds IS NOT NEW.enabled_kinds
BEGIN
  DELETE FROM mobile_push_pending WHERE device_id=NEW.id AND kind<>'test'
    AND kind NOT IN (SELECT value FROM json_each(NEW.enabled_kinds));
END;

-- This option used to include both galleries.
UPDATE mobile_push_devices SET enabled_kinds=json_insert(enabled_kinds,'$[#]','exclusive_pending')
WHERE EXISTS (SELECT 1 FROM json_each(enabled_kinds) WHERE value='media_pending')
  AND NOT EXISTS (SELECT 1 FROM json_each(enabled_kinds) WHERE value='exclusive_pending');

CREATE TRIGGER mobile_push_registration AFTER INSERT ON users
WHEN NEW.role<>'admin' AND NEW.creation_source IN ('self','admin') AND NEW.is_active=1
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('registration',NULL,1,json_object('account',NEW.id,'source',NEW.creation_source));
END;

CREATE TRIGGER mobile_push_account_state AFTER UPDATE OF self_disabled_at,admin_disabled_at ON users
WHEN NEW.role<>'admin' AND (OLD.self_disabled_at IS NOT NEW.self_disabled_at OR OLD.admin_disabled_at IS NOT NEW.admin_disabled_at)
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('account_changes',NULL,1,json_object('account',NEW.id,'state', CASE
    WHEN OLD.admin_disabled_at IS NOT NEW.admin_disabled_at THEN
      CASE WHEN NEW.admin_disabled_at IS NULL THEN
        CASE WHEN NEW.self_disabled_at IS NULL THEN 'unblocked' ELSE 'unblocked_self_disabled' END
      ELSE 'blocked' END
    WHEN NEW.self_disabled_at IS NOT NULL THEN 'self_disabled' ELSE 'self_reactivated' END ));
END;

CREATE TRIGGER mobile_push_email_verified AFTER UPDATE OF email_verified_at ON users
WHEN OLD.email_verified_at IS NULL AND NEW.email_verified_at IS NOT NULL AND NEW.role<>'admin'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('email_verified',NEW.id,0);
END;

CREATE TRIGGER mobile_push_password_change AFTER UPDATE OF password_hash ON users
WHEN NEW.password_hash IS NOT NULL AND OLD.password_hash IS NOT NEW.password_hash AND NEW.role<>'admin'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('account_security',NEW.id,0,json_object('action', CASE WHEN OLD.password_hash IS NULL
    THEN 'password_created' ELSE 'password_changed' END ));
END;

CREATE TRIGGER mobile_push_new_message AFTER INSERT ON message_messages
WHEN NEW.sender_user_id IS NOT NULL
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT 'message',conversation.recipient,0,json_object('conversation',conversation.id,'source',NEW.sender_role),conversation.id
  FROM (
    SELECT c.id, CASE NEW.sender_role WHEN 'visitor' THEN c.owner_user_id ELSE c.visitor_user_id END AS recipient
    FROM message_conversations c WHERE c.id=NEW.conversation_id
  ) AS conversation
  WHERE conversation.recipient<>NEW.sender_user_id AND NOT EXISTS (
    SELECT 1 FROM message_conversation_preferences p WHERE p.conversation_id=conversation.id AND
    ((p.user_id=conversation.recipient AND p.is_muted=1) OR p.blocked_at IS NOT NULL)
  );
END;

CREATE TRIGGER mobile_push_profile_created_or_approved AFTER INSERT ON profiles
WHEN NEW.status IN ('pending','approved') AND NEW.trashed_at IS NULL AND NEW.is_demo=0
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  SELECT 'listing_created',NULL,1,json_object('profile',NEW.id,'state','pending') WHERE NEW.status='pending';
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ( CASE NEW.status WHEN 'approved' THEN 'approved' ELSE 'listing_submitted' END ,NEW.owner_id,0,
    json_object('profile',NEW.id,'state',NEW.status));
END;

CREATE TRIGGER mobile_push_profile_status AFTER UPDATE OF status ON profiles
WHEN OLD.status IS NOT NEW.status AND OLD.trashed_at IS NULL AND NEW.trashed_at IS NULL AND NEW.is_demo=0
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ( CASE
    WHEN NEW.status='paused' THEN 'listing_paused'
    WHEN OLD.status='paused' AND NEW.status IN ('approved','pending') THEN 'listing_resumed'
    WHEN NEW.status='pending' THEN 'listing_updated' ELSE 'listing_status_admin' END ,NULL,1,
    json_object('profile',NEW.id,'state',NEW.status,'previous',OLD.status,'hidden',NEW.owner_hidden_at IS NOT NULL));

  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ( CASE
    WHEN NEW.status='approved' AND OLD.status<>'paused' THEN 'approved'
    WHEN NEW.status='rejected' THEN 'listing_rejected'
    WHEN NEW.status='pending' AND OLD.status<>'paused' THEN 'listing_submitted' ELSE 'listing_status' END ,NEW.owner_id,0,
    json_object('profile',NEW.id,'state',NEW.status,'previous',OLD.status,'hidden',NEW.owner_hidden_at IS NOT NULL));
END;

CREATE TRIGGER mobile_push_profile_visibility AFTER UPDATE OF owner_hidden_at ON profiles
WHEN OLD.status=NEW.status AND NEW.trashed_at IS NULL AND NEW.is_demo=0
  AND (OLD.owner_hidden_at IS NULL)<>(NEW.owner_hidden_at IS NULL)
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ( CASE WHEN NEW.owner_hidden_at IS NULL THEN 'listing_resumed' ELSE 'listing_paused' END ,NULL,1,
    json_object('profile',NEW.id,'previous',NEW.status,'state', CASE WHEN NEW.owner_hidden_at IS NULL THEN 'shown' ELSE 'hidden' END ));
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('listing_status',NEW.owner_id,0,
    json_object('profile',NEW.id,'previous',NEW.status,'state', CASE WHEN NEW.owner_hidden_at IS NULL THEN 'shown' ELSE 'hidden' END ));
END;

CREATE TRIGGER mobile_push_profile_trash_state AFTER UPDATE OF trashed_at ON profiles
WHEN NEW.is_demo=0 AND (OLD.trashed_at IS NULL)<>(NEW.trashed_at IS NULL)
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('listing_status_admin',NULL,1,json_object('profile',NEW.id,'source',NEW.status,'state',
    CASE WHEN NEW.trashed_at IS NULL THEN 'restored' ELSE 'trashed' END ));
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('listing_status',NEW.owner_id,0,json_object('profile',NEW.id,'source',NEW.status,'state',
    CASE WHEN NEW.trashed_at IS NULL THEN 'restored' ELSE 'trashed' END ));
END;

CREATE TRIGGER mobile_push_verification AFTER UPDATE OF verification_status,health_review_status ON profiles
WHEN NEW.trashed_at IS NULL AND NEW.is_demo=0
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  SELECT audience.kind,audience.recipient,audience.admin_event,
    json_object('profile',NEW.id,'document',changes.document,'state',changes.state)
  FROM (SELECT 'verification' AS kind,NEW.owner_id AS recipient,0 AS admin_event
    UNION ALL SELECT 'verification_admin',NULL,1) AS audience
  CROSS JOIN (
    SELECT 'identity' AS document,NEW.verification_status AS state
      WHERE OLD.verification_status IS NOT NEW.verification_status AND NEW.verification_status<>'in_review'
        AND (NEW.verification_status='reviewed' OR OLD.status=NEW.status)
    UNION ALL
    SELECT 'medical',NEW.health_review_status
      WHERE OLD.health_review_status IS NOT NEW.health_review_status AND NEW.health_review_status<>'in_review'
  ) AS changes;
END;

CREATE TRIGGER mobile_push_document_receive AFTER INSERT ON profile_verification_files
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT CASE NEW.kind WHEN 'identity' THEN 'identity_pending' ELSE 'medical_pending' END ,NULL,1,
    json_object('profile',NEW.profile_id,'document',NEW.kind,'state','receive'),NEW.profile_id
  FROM profiles WHERE id=NEW.profile_id AND type='escort' AND trashed_at IS NULL AND is_demo=0;

  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT 'documents_received',owner_id,0,
    json_object('profile',NEW.profile_id,'document',NEW.kind,'state','receive'),NEW.profile_id || ':' || NEW.kind
  FROM profiles WHERE id=NEW.profile_id AND type='escort' AND trashed_at IS NULL AND is_demo=0;
END;

CREATE TRIGGER mobile_push_document_replace AFTER UPDATE OF r2_key ON profile_verification_files
WHEN OLD.r2_key IS NOT NEW.r2_key
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT CASE NEW.kind WHEN 'identity' THEN 'identity_pending' ELSE 'medical_pending' END ,NULL,1,
    json_object('profile',NEW.profile_id,'document',NEW.kind,'state','replace'),NEW.profile_id
  FROM profiles WHERE id=NEW.profile_id AND type='escort' AND trashed_at IS NULL AND is_demo=0;

  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT 'documents_received',owner_id,0,
    json_object('profile',NEW.profile_id,'document',NEW.kind,'state','replace'),NEW.profile_id || ':' || NEW.kind
  FROM profiles WHERE id=NEW.profile_id AND type='escort' AND trashed_at IS NULL AND is_demo=0;
END;

CREATE TRIGGER mobile_push_profile_media_insert AFTER INSERT ON profile_media
WHEN NEW.moderation_status IN ('pending','approved')
  AND (NEW.visibility='public' OR NEW.is_profile_photo=1)
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT 'media_pending',NULL,1,json_object('profile',NEW.profile_id,'media', CASE WHEN NEW.is_profile_photo=1 THEN 'cover' ELSE NEW.media_type END ),
    NEW.profile_id || ':' || NEW.media_type || ':' || NEW.is_profile_photo
  FROM profiles WHERE id=NEW.profile_id AND trashed_at IS NULL AND is_demo=0 AND NEW.moderation_status='pending';

  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT CASE NEW.moderation_status WHEN 'pending' THEN 'media_submitted'
    WHEN 'approved' THEN 'media_approved' ELSE 'media_rejected' END ,owner_id,0,
    json_object('profile',NEW.profile_id,'media', CASE WHEN NEW.is_profile_photo=1 THEN 'cover' ELSE NEW.media_type END ,'state',NEW.moderation_status),
    NEW.profile_id || ':' || NEW.media_type || ':' || NEW.is_profile_photo || ':' || NEW.moderation_status
  FROM profiles WHERE id=NEW.profile_id AND trashed_at IS NULL AND is_demo=0;
END;

CREATE TRIGGER mobile_push_profile_media_review AFTER UPDATE OF moderation_status,r2_key ON profile_media
WHEN (OLD.moderation_status IS NOT NEW.moderation_status OR OLD.r2_key IS NOT NEW.r2_key)
  AND (NEW.visibility='public' OR NEW.is_profile_photo=1)
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT 'media_pending',NULL,1,json_object('profile',NEW.profile_id,'media', CASE WHEN NEW.is_profile_photo=1 THEN 'cover' ELSE NEW.media_type END ),
    NEW.profile_id || ':' || NEW.media_type || ':' || NEW.is_profile_photo
  FROM profiles WHERE id=NEW.profile_id AND trashed_at IS NULL AND is_demo=0 AND NEW.moderation_status='pending';

  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT CASE NEW.moderation_status WHEN 'pending' THEN 'media_submitted'
    WHEN 'approved' THEN 'media_approved' ELSE 'media_rejected' END ,owner_id,0,
    json_object('profile',NEW.profile_id,'media', CASE WHEN NEW.is_profile_photo=1 THEN 'cover' ELSE NEW.media_type END ,'state',NEW.moderation_status),
    NEW.profile_id || ':' || NEW.media_type || ':' || NEW.is_profile_photo || ':' || NEW.moderation_status
  FROM profiles WHERE id=NEW.profile_id AND trashed_at IS NULL AND is_demo=0;
END;

CREATE TRIGGER mobile_push_exclusive_media_insert AFTER INSERT ON exclusive_content_media
WHEN NEW.moderation_status IN ('pending','approved')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT 'exclusive_pending',NULL,1,json_object('account',owner_id,'media',NEW.media_type),
    NEW.collection_id || ':' || NEW.media_type
  FROM exclusive_content_collections WHERE id=NEW.collection_id AND NEW.moderation_status='pending';

  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT 'exclusive_media',owner_id,0,
    json_object('media',NEW.media_type,'state',NEW.moderation_status),
    NEW.collection_id || ':' || NEW.media_type || ':' || NEW.moderation_status
  FROM exclusive_content_collections WHERE id=NEW.collection_id AND NEW.moderation_status IN ('approved','rejected');
END;

CREATE TRIGGER mobile_push_exclusive_media_review AFTER UPDATE OF moderation_status,r2_key ON exclusive_content_media
WHEN (OLD.moderation_status IS NOT NEW.moderation_status OR OLD.r2_key IS NOT NEW.r2_key)
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT 'exclusive_pending',NULL,1,json_object('account',owner_id,'media',NEW.media_type),
    NEW.collection_id || ':' || NEW.media_type
  FROM exclusive_content_collections WHERE id=NEW.collection_id AND NEW.moderation_status='pending';

  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  SELECT 'exclusive_media',owner_id,0,
    json_object('media',NEW.media_type,'state',NEW.moderation_status),
    NEW.collection_id || ':' || NEW.media_type || ':' || NEW.moderation_status
  FROM exclusive_content_collections WHERE id=NEW.collection_id AND NEW.moderation_status IN ('approved','rejected');
END;

CREATE TRIGGER mobile_push_exclusive_access AFTER INSERT ON exclusive_content_access
WHEN NEW.user_id<>NEW.granted_by
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('exclusive_access',NEW.user_id,0);
END;

CREATE TRIGGER mobile_push_exclusive_access_removed AFTER DELETE ON exclusive_content_access
WHEN OLD.user_id<>OLD.granted_by
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('exclusive_access_removed',OLD.user_id,0);
END;

-- The renderer uses only the action from the maintained catalog and the
-- operator's GitHub username. Audit summaries and snapshots stay in D1.
CREATE TRIGGER mobile_push_audit AFTER INSERT ON admin_audit_logs
WHEN NEW.category IN ('access','accounts','profiles','media','reviews','reports','quality','news','sponsors','telegram','settings','security','forum')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  VALUES ('audit_' || NEW.category,NULL,1,json_object('action',NEW.action,'actor',NEW.actor_github_login,'state',NEW.outcome),
    CASE WHEN NEW.action IN ('private.document_view','private.report_evidence_view','private.exclusive_media_view',
      'private.unpublished_media_view','forum.notifications_read')
    THEN NEW.action || ':' || coalesce(NEW.actor_user_id,NEW.actor_github_login) || ':' || NEW.outcome END );
END;

CREATE TRIGGER mobile_push_review_received AFTER INSERT ON reviews
WHEN NEW.status IN ('pending','approved')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  SELECT 'review_received',owner_id,0,json_object('profile',NEW.profile_id,'state',NEW.status) FROM profiles
  WHERE id=NEW.profile_id AND owner_id<>NEW.author_id AND trashed_at IS NULL AND is_demo=0
  UNION ALL SELECT 'review_pending',NULL,1,json_object('profile',NEW.profile_id,'state',NEW.status)
    WHERE NEW.status='pending';
END;

CREATE TRIGGER mobile_push_review_decision AFTER UPDATE OF status ON reviews
WHEN OLD.status IS NOT NEW.status AND NEW.status IN ('approved','rejected','removed')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('review_decision',NEW.author_id,0,json_object('state',NEW.status));
END;

CREATE TRIGGER mobile_push_profile_report AFTER INSERT ON profile_reports
WHEN NEW.status='pending'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('report_pending',NULL,1);
END;

CREATE TRIGGER mobile_push_report_decision AFTER UPDATE OF status ON profile_reports
WHEN OLD.status IS NOT NEW.status AND NEW.reporter_id IS NOT NULL
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('report_decision',NEW.reporter_id,0,json_object('state',NEW.status));
END;

CREATE TRIGGER mobile_push_agency_notices AFTER INSERT ON agency_email_jobs
WHEN NEW.kind IN ('invitation','claim','accepted','declined','completed','revoked')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ( CASE NEW.kind WHEN 'invitation' THEN 'agency_invite' WHEN 'claim' THEN 'agency_claim'
    ELSE 'agency_change' END ,NEW.recipient_id,0,json_object('action',NEW.kind));
END;

CREATE TRIGGER mobile_push_agency_claim_pending AFTER UPDATE OF status ON agency_profile_claims
WHEN OLD.status<>'accepted' AND NEW.status='accepted'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('agency_claim_pending',NULL,1);
END;

CREATE TRIGGER mobile_push_bug_status AFTER UPDATE OF status ON bug_reports
WHEN OLD.status IS NOT NEW.status
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('testing_update',NEW.reporter_id,0,json_object('state',NEW.status));
END;

CREATE TRIGGER mobile_push_bug_message AFTER INSERT ON bug_report_messages
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  SELECT 'testing_update',reporter_id,0,json_object('action','reply')
  FROM bug_reports WHERE id=NEW.report_id AND reporter_id<>NEW.author_id
  UNION ALL SELECT 'bug_reply',NULL,1,json_object('action','reply')
  FROM bug_reports WHERE id=NEW.report_id AND reporter_id=NEW.author_id;
END;

CREATE TRIGGER mobile_push_account_security AFTER INSERT ON account_auth_events
WHEN NEW.action IN ('linked','unlinked')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('account_security',NEW.user_id,0,json_object('action',NEW.action,'source',NEW.provider));
END;

CREATE TRIGGER mobile_push_forum_replies AFTER INSERT ON forum_notifications
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event)
  VALUES ('forum_reply',NEW.recipient_id,1);
END;

CREATE TRIGGER mobile_push_forum_media AFTER INSERT ON forum_attachments
WHEN NEW.moderation_status='pending'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('forum_report',NULL,1,json_object('action','attachment','media',NEW.media_type));
END;

CREATE TRIGGER mobile_push_telegram_cases AFTER INSERT ON telegram_moderation_cases
WHEN NEW.status='open'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('telegram_case',NULL,1,json_object('action',NEW.action));
END;

CREATE TRIGGER mobile_push_city_arrival AFTER UPDATE OF city,status,owner_hidden_at,trashed_at ON profiles
WHEN NEW.status='approved' AND NEW.is_demo=0 AND NEW.trashed_at IS NULL AND NEW.owner_hidden_at IS NULL
  AND (OLD.city<>NEW.city OR OLD.status<>NEW.status OR OLD.owner_hidden_at IS NOT NULL OR OLD.trashed_at IS NOT NULL)
  AND EXISTS (SELECT 1 FROM users WHERE id=NEW.owner_id AND is_active=1)
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  SELECT 'city_arrival',user_id,0,json_object('profile',NEW.id,'city',NEW.city) FROM profile_city_alerts
  WHERE profile_id=NEW.id AND city=NEW.city AND mobile_notified_at IS NULL AND notified_at IS NULL;
  UPDATE profile_city_alerts SET mobile_notified_at=CURRENT_TIMESTAMP
  WHERE profile_id=NEW.id AND city=NEW.city AND mobile_notified_at IS NULL AND notified_at IS NULL
    AND EXISTS (SELECT 1 FROM mobile_push_devices d JOIN users u ON u.id=d.user_id
      WHERE d.user_id=profile_city_alerts.user_id AND u.is_active=1 AND u.role<>'admin'
        AND EXISTS (SELECT 1 FROM json_each(d.enabled_kinds) WHERE value='city_arrival'));
END;
