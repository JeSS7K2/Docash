-- Teléfonos Android que pueden recibir push (FCM).
CREATE TABLE fcm_devices (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX fcm_devices_user ON fcm_devices (user_id);

-- Mensaje que el agente escribe periódicamente. Uno por persona, con una o varias horas al día.
CREATE TABLE agent_messages (
  user_id TEXT PRIMARY KEY,
  -- JSON ["HH:MM"].
  times TEXT NOT NULL,
  days TEXT NOT NULL,
  topic TEXT NOT NULL,
  persona TEXT NOT NULL,
  locale TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  data_policy TEXT NOT NULL,
  -- "AAAA-MM-DD HH:MM" local del último envío intentado.
  last_slot TEXT,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
