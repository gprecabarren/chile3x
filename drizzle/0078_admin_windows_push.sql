-- Windows is a pull transport for the existing notification queue. Its
-- reserved endpoint namespace is outside the Web Push provider allowlist.
CREATE TABLE admin_windows_pairings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  consumed_by TEXT
);
CREATE INDEX admin_windows_pairings_expiry_idx ON admin_windows_pairings(expires_at);
CREATE INDEX admin_windows_pairings_session_idx ON admin_windows_pairings(session_id);

CREATE TRIGGER windows_push_pairing_session_rotated AFTER UPDATE OF id, user_id ON auth_sessions
WHEN OLD.id<>NEW.id OR OLD.user_id<>NEW.user_id
BEGIN
  DELETE FROM admin_windows_pairings WHERE session_id=NEW.id;
END;

-- A fresh event can arrive just before the hourly cleanup of an old group.
CREATE TRIGGER windows_push_refresh_expired_group AFTER UPDATE OF quantity ON mobile_push_pending
WHEN NEW.quantity>OLD.quantity AND OLD.requested_at<unixepoch()-86400
  AND EXISTS (SELECT 1 FROM mobile_push_devices WHERE id=NEW.device_id AND endpoint GLOB 'windows:*')
BEGIN
  UPDATE mobile_push_pending SET requested_at=unixepoch(),quantity=1 WHERE rowid=NEW.rowid;
END;

CREATE TRIGGER windows_push_admin_revoked AFTER UPDATE OF is_active, user_id ON admin_github_access
WHEN OLD.user_id IS NOT NULL AND (NEW.is_active=0 OR OLD.user_id IS NOT NEW.user_id)
BEGIN
  DELETE FROM mobile_push_devices WHERE user_id=OLD.user_id AND endpoint GLOB 'windows:*';
  DELETE FROM admin_windows_pairings WHERE user_id=OLD.user_id;
END;

CREATE TRIGGER windows_push_account_disabled AFTER UPDATE OF is_active, role ON users
WHEN OLD.role='admin' AND (NEW.is_active=0 OR NEW.role<>'admin')
BEGIN
  DELETE FROM mobile_push_devices WHERE user_id=OLD.id AND endpoint GLOB 'windows:*';
  DELETE FROM admin_windows_pairings WHERE user_id=OLD.id;
END;
