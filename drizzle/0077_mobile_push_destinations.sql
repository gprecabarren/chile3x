-- Carry the source record for tap navigation. Identifiers never grant access.
-- Keep the shared destination context readable by either Worker during rollout.

DROP TRIGGER mobile_push_audit;
CREATE TRIGGER mobile_push_audit AFTER INSERT ON admin_audit_logs
WHEN NEW.category IN ('access','accounts','profiles','media','reviews','reports','quality','news','sponsors','telegram','settings','security','forum')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context,group_key)
  VALUES ('audit_' || NEW.category,NULL,1,json_object('action',NEW.action,'actor',NEW.actor_github_login,'state',NEW.outcome,'audit',NEW.id),
    CASE WHEN NEW.action IN ('private.document_view','private.report_evidence_view','private.exclusive_media_view',
      'private.unpublished_media_view','forum.notifications_read')
    THEN NEW.action || ':' || coalesce(NEW.actor_user_id,NEW.actor_github_login) || ':' || NEW.outcome END );
END;

DROP TRIGGER mobile_push_review_received;
CREATE TRIGGER mobile_push_review_received AFTER INSERT ON reviews
WHEN NEW.status IN ('pending','approved')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  SELECT 'review_received',owner_id,0,json_object('profile',NEW.profile_id,'state',NEW.status,'reference',NEW.id) FROM profiles
  WHERE id=NEW.profile_id AND owner_id<>NEW.author_id AND trashed_at IS NULL AND is_demo=0
  UNION ALL SELECT 'review_pending',NULL,1,json_object('profile',NEW.profile_id,'state',NEW.status,'reference',NEW.id)
    WHERE NEW.status='pending';
END;

DROP TRIGGER mobile_push_review_decision;
CREATE TRIGGER mobile_push_review_decision AFTER UPDATE OF status ON reviews
WHEN OLD.status IS NOT NEW.status AND NEW.status IN ('approved','rejected','removed')
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('review_decision',NEW.author_id,0,json_object('state',NEW.status,'reference',NEW.id));
END;

DROP TRIGGER mobile_push_profile_report;
CREATE TRIGGER mobile_push_profile_report AFTER INSERT ON profile_reports
WHEN NEW.status='pending'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('report_pending',NULL,1,json_object('reference',NEW.id));
END;

DROP TRIGGER mobile_push_report_decision;
CREATE TRIGGER mobile_push_report_decision AFTER UPDATE OF status ON profile_reports
WHEN OLD.status IS NOT NEW.status AND NEW.reporter_id IS NOT NULL
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('report_decision',NEW.reporter_id,0,json_object('state',NEW.status,'reference',NEW.id));
END;

DROP TRIGGER mobile_push_agency_claim_pending;
CREATE TRIGGER mobile_push_agency_claim_pending AFTER UPDATE OF status ON agency_profile_claims
WHEN OLD.status<>'accepted' AND NEW.status='accepted'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('agency_claim_pending',NULL,1,json_object('reference',NEW.id));
END;

DROP TRIGGER mobile_push_intake;
CREATE TRIGGER mobile_push_intake AFTER INSERT ON private_sample_intakes
WHEN NEW.processed_at IS NULL
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('intake_created',NULL,1,json_object('reference',NEW.id));
END;

DROP TRIGGER mobile_push_bug_open;
CREATE TRIGGER mobile_push_bug_open AFTER INSERT ON bug_reports
WHEN NEW.status='new'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('bug_pending',NULL,1,json_object('reference',NEW.id));
END;

DROP TRIGGER mobile_push_bug_status;
CREATE TRIGGER mobile_push_bug_status AFTER UPDATE OF status ON bug_reports
WHEN OLD.status IS NOT NEW.status
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('testing_update',NEW.reporter_id,0,json_object('state',NEW.status,'reference',NEW.id));
END;

DROP TRIGGER mobile_push_bug_message;
CREATE TRIGGER mobile_push_bug_message AFTER INSERT ON bug_report_messages
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  SELECT 'testing_update',reporter_id,0,json_object('action','reply','reference',NEW.report_id)
  FROM bug_reports WHERE id=NEW.report_id AND reporter_id<>NEW.author_id
  UNION ALL SELECT 'bug_reply',NULL,1,json_object('action','reply','reference',NEW.report_id)
  FROM bug_reports WHERE id=NEW.report_id AND reporter_id=NEW.author_id;
END;

DROP TRIGGER mobile_push_forum_replies;
CREATE TRIGGER mobile_push_forum_replies AFTER INSERT ON forum_notifications
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('forum_reply',NEW.recipient_id,1,json_object('reference',NEW.id));
END;

DROP TRIGGER mobile_push_forum_reports;
CREATE TRIGGER mobile_push_forum_reports AFTER INSERT ON forum_reports
WHEN NEW.status='open'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('forum_report',NULL,1,json_object('reference',NEW.id));
END;

DROP TRIGGER mobile_push_forum_media;
CREATE TRIGGER mobile_push_forum_media AFTER INSERT ON forum_attachments
WHEN NEW.moderation_status='pending'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('forum_report',NULL,1,json_object('action','attachment','media',NEW.media_type,'reference',NEW.id));
END;

DROP TRIGGER mobile_push_telegram_cases;
CREATE TRIGGER mobile_push_telegram_cases AFTER INSERT ON telegram_moderation_cases
WHEN NEW.status='open'
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('telegram_case',NULL,1,json_object('action',NEW.action,'reference',NEW.id));
END;

DROP TRIGGER mobile_push_exclusive_access;
CREATE TRIGGER mobile_push_exclusive_access AFTER INSERT ON exclusive_content_access
WHEN NEW.user_id<>NEW.granted_by
BEGIN
  INSERT INTO mobile_push_events(kind,recipient_id,admin_event,context)
  VALUES ('exclusive_access',NEW.user_id,0,json_object('reference',NEW.collection_id));
END;
