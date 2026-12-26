-- Acceso a Docash Plus por correo, para poder invitar antes de que exista la cuenta.
CREATE TABLE plus_access (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  source TEXT NOT NULL DEFAULT 'invite' CHECK (source IN ('invite', 'subscription')),
  created_at INTEGER NOT NULL,
  -- NULL: sin caducidad.
  expires_at INTEGER
) WITHOUT ROWID;
