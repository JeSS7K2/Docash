-- Web Push: una fila por navegador suscrito. La app Android programa sus avisos en el teléfono.
CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  -- Cerrar esa sesión deja de avisar en ese navegador.
  session_hash TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  reminders TEXT NOT NULL,
  -- "AAAA-MM-DD" local del último gasto registrado.
  last_expense_day TEXT,
  sent TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id);
