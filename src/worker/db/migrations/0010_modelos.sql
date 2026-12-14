-- Modelos de texto (respostas prontas) do Sirius E-mail. Cada pessoa tem os seus; o dono e os administradores
-- podem marcar um modelo como compartilhado, e ele aparece para todas as caixas da instância (modelos do escritório).
CREATE TABLE modelos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  assunto TEXT NOT NULL DEFAULT '',
  corpo_html TEXT NOT NULL DEFAULT '',
  compartilhado INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX modelos_user ON modelos (user_id);
CREATE INDEX modelos_compartilhado ON modelos (compartilhado) WHERE compartilhado = 1;
