# Histórico de versões do Sirius E-mail

Regra: número novo a cada publicação. Mudança que acrescenta recurso sobe o do meio (1.1.0 → 1.2.0); correção sobe o último (1.1.0 → 1.1.1).
A versão aparece no rodapé da barra lateral do e-mail e na tela de Administração. Ao publicar, atualize `package.json` e este arquivo.

## 1.4.0 — 15/12/2026
- A imagem da assinatura aceita GIF animado (até 200 KB; o GIF não é reduzido, vai como está).

## 1.3.0 — 15/12/2026
- Imagem na assinatura: escolher o arquivo (PNG, JPG ou WebP), posição acima ou abaixo do texto, largura e texto alternativo. O e-mail reduz a imagem sozinho (até 600 px e uns 200 KB).
- A imagem fica no banco do próprio e-mail e é servida num link público com código aleatório; entra sozinha nas mensagens novas e nas respostas.
- Simulação de como a mensagem chega a quem recebe, com a opção "imagens bloqueadas".
- Migração D1 0011 (tabela `signature_images`), aplicada sozinha no deploy.

## 1.2.0 — 15/12/2026
- Aparência com botões Salvar, Descartar e Restaurar o padrão: as escolhas são uma prévia até salvar.
- A cor de destaque agora tinge a interface toda (fundo, cartões, bordas), nos modos claro e noturno.
- Identidade do Sirius: cantos bem arredondados, botões em pílula, títulos fortes, faixa de destaque no topo e nos cartões.
- Sobre a imagem de fundo, o conteúdo fica numa coluna semitransparente (o título não some).

## 1.1.0 — 15/12/2026
- Mensagens de erro do servidor em português (cerca de 130).
- Campo do endereço da caixa aceita o endereço inteiro (`nome@dominio`).
- Imagens de fundo (11 prontas e "Usar minha imagem"), com movimento leve que se desliga, corpo transparente e estilos prontos.
- "Aparência" no menu do perfil; a versão saiu do menu e foi para o rodapé da barra lateral.
- Correção: menus do cabeçalho ficavam cobertos pelos painéis quando havia imagem de fundo.

## 1.0.0 — 14/12/2026
- Base: identidade do Sirius (tema, cores, fontes, logo), interface em português, modelos de texto, conferência de escrita, login único pelo painel.
