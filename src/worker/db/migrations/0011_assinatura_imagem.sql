-- Imagem da assinatura (uma por caixa). Fica no próprio banco (até ~200 KB, em base64) e é servida num link público com código
-- impossível de adivinhar, para o e-mail de quem recebe conseguir carregá-la.
CREATE TABLE signature_images (
  mailbox_id INTEGER PRIMARY KEY REFERENCES mailboxes (id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  data_b64 TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT 'below',
  width INTEGER NOT NULL DEFAULT 300,
  alt TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
