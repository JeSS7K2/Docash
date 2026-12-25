CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  -- Versión de los datos: sube en uno con cada envío confirmado. Empieza en 1
  -- porque WatermelonDB exige una marca mayor que cero.
  seq INTEGER NOT NULL DEFAULT 1,
  last_push TEXT NOT NULL DEFAULT '',
  -- Mayor versión de esquema que ha escrito esta persona.
  schema_version INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE invites (
  code_hash TEXT PRIMARY KEY,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_by TEXT,
  used_at INTEGER
) WITHOUT ROWID;

-- Código de un solo uso con el que la app Android recoge su sesión.
CREATE TABLE auth_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  challenge TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE records (
  user_id TEXT NOT NULL,
  tbl TEXT NOT NULL CHECK (length(tbl) BETWEEN 1 AND 40),
  id TEXT NOT NULL CHECK (length(id) BETWEEN 1 AND 200),
  seq INTEGER NOT NULL,
  deleted INTEGER NOT NULL CHECK (deleted IN (0, 1)),
  -- 4000 bytes × 500 filas por página cabe en el límite de 2 MB de D1.
  data TEXT NOT NULL CHECK (length(CAST(data AS BLOB)) <= 4000 AND json_valid(data)),
  PRIMARY KEY (user_id, tbl, id)
) WITHOUT ROWID;
CREATE INDEX records_changes ON records(user_id, seq, tbl, id);

-- Trozos de un envío a medias. Se aplican todos juntos con el último.
CREATE TABLE push_chunks (
  user_id TEXT NOT NULL,
  push_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, push_id, idx)
) WITHOUT ROWID;
