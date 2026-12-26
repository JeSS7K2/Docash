-- Resúmenes periódicos para mejorar las instrucciones del asistente. Sin identificadores de persona.
CREATE TABLE agent_insights (
  created_at INTEGER PRIMARY KEY,
  conversations INTEGER NOT NULL,
  good INTEGER NOT NULL,
  bad INTEGER NOT NULL,
  text TEXT NOT NULL
);
