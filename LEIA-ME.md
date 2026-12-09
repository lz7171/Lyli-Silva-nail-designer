# Lyli Silva Nail Designer — site + painel + lembretes (compatível com o GVP 7)

Nenhuma senha ou token fica nos arquivos. Tudo fica no **cofre do gvp**, que envia para a Vercel.

## Variáveis que o site usa (o gvp detecta sozinho)

| Variável | Para quê | Como preencher |
|---|---|---|
| `ADMIN_PASSWORD` | senha do painel `/admin` (use 10+ caracteres; o /api/health avisa se for menor) | o gvp pergunta (Enter = gera uma forte e mostra uma vez) |
| `WHATSAPP_TOKEN` | enviar mensagens pela API oficial | o gvp pergunta: cole o token da Meta (começa com `EAA`) |
| `CRON_SECRET` | proteger o envio automático das 9h (**obrigatória**: sem ela o envio automático fica bloqueado) | **o gvp gera sozinho** |

O banco (Upstash Redis) é ligado pela própria Vercel em **Storage** — o gvp não precisa dele.

## Atualizar o site pelo gvp

1. `gvp` → **Meus sites** → `Lyli-Silva-nail-designer` → **📦 Atualizar com novo ZIP** → escolha este ZIP → `s`.
2. **Fazer deploy agora?** → `s`.
3. O preflight vai avisar *Variáveis ausentes*. Em **Aplicar as correções automáticas?** responda `s`:
   - **Senha do administrador**: digite uma (mínimo 10 caracteres) ou aperte **Enter** para gerar. **Anote.**
   - **Valor de WHATSAPP_TOKEN**: cole o token da Meta.
   - `CRON_SECRET` é gerado sozinho.
4. O gvp publica e testa o site de verdade (`/`, `/api/db-ping` e `/api/health`). O banco é só o **Upstash Redis**: o projeto não usa MySQL nem PostgreSQL (o `/api/db-ping` agora testa o Redis).

Prefere preencher antes? Dentro da pasta do site: `gvp admin setup` e `gvp env set WHATSAPP_TOKEN`, depois `gvp deploy`.

## Depois de publicar

- `gvp admin test` → confirma que a senha certa entra e a errada é recusada.
- No painel (`seu-site/admin`) → aba **Lembretes** → **Testar o WhatsApp** com o seu número.

## Se aparecer erro

| O gvp mostra | O que fazer |
|---|---|
| `HTTP 503 em /api/health` | O banco não está ligado neste projeto da Vercel. Vercel → projeto → **Storage** → conecte o **Upstash Redis** → rode `gvp deploy` de novo. Abra `seu-site/api/health` para ver o motivo exato. |
| `Variáveis ausentes` | `gvp preflight --fix` (ele pergunta só o que falta). |
| Lembrete: "A Meta recusou o token" | Gere um token permanente (usuário do sistema), rode `gvp env set WHATSAPP_TOKEN` e `gvp deploy`. |
| Lembrete: "modelo não existe ou não foi aprovado" | Confira nome e idioma do modelo no WhatsApp Manager e espere a aprovação. |

## Painel — como usar

- Ao entrar aparece só a **Agenda**. As outras partes ficam no botão **☰ Menu** (Horários e dias, Site, Lembretes, Ver o site, Sair).
- **Horários padrão**: toque no **×** para tirar; para pôr de volta, toque em **+ Adicionar horário** e escolha na lista
  (ou "Outro horário…" para digitar, ex.: 10h40). Depois toque em **Salvar alterações**.
  Enquanto não salvar, aparece *"Você tem alterações não salvas"* e um pontinho vermelho no Menu.
- **Fechar um horário de um dia** (ex.: só a quinta às 14h30): Agenda → *Fechar dias e horários* → *Um horário*.
  Ele aparece na lista como "Horário fechado", com o botão **Reabrir**. Também dá para fechar um dia inteiro ou vários dias.
- **Lembretes**: cada cliente recebe **uma** mensagem só (1 dia antes, por volta das 9h, ou no próprio dia).
  Dia **fechado** no painel não recebe lembrete (o painel avisa). Telefone **fixo** não recebe. A aba Lembretes mostra o resultado do último envio automático.
- **Cancelar** uma cliente: o painel pergunta se quer avisá-la pelo WhatsApp.
- **Fechar período/dia** não cancela clientes já marcadas: o painel avisa quantas existem.
- **Salvar horários**: o painel recusa configuração incompleta (sem horário, sem dia, prazo inválido, períodos sobrepostos) e diz o motivo.
- **Sistema e conexões** (menu ☰): botão *Verificar agora* testa o banco, se a página das clientes recebe tudo o que você edita, as fotos, o WhatsApp e o envio automático, e explica o que fazer se algo falhar. Uma faixa de alerta aparece no topo do painel quando algo importante está desligado.
- **WhatsApp e link do Maps** incompletos são recusados ao salvar (antes eram trocados pelo padrão e o painel dizia "Salvo!").
- **Calendário da página = painel**: os dias de atendimento, o prazo e os períodos especiais (ex.: dezembro de 15 a 31 com todos os dias, inclusive domingo e segunda) aparecem exatamente assim para a cliente. Não existe mais botão para ligar isso. Dias que você *fechar* na aba Agenda continuam aparecendo, mas indisponíveis. Quer que um período vire "só pelo WhatsApp"? Preencha a data em *Períodos especiais*: esses dias saem do calendário (use o *Aviso no topo* para explicar).

## WhatsApp oficial (Meta): o que fazer antes

1. **Token permanente.** O token da tela "Configuração da API" vence em 24 horas. Crie um em Configurações do negócio → Usuários do sistema → Gerar token, com `whatsapp_business_messaging` e `whatsapp_business_management`.
2. **Número.** Registrar na Cloud API um número que já usa o app do WhatsApp tira ele do app, a não ser que se use a *coexistência* (por um parceiro da Meta). Sem coexistência, use outro número; respostas das clientes a ele não aparecem em celular nenhum.
3. **Pagamento.** Cadastre a forma de pagamento: a Meta cobra por mensagem de modelo.
4. **Modelos.** No painel → Lembretes → **Configurar e conferir o WhatsApp**: ele mostra o número e cria os dois modelos (se não conseguir, crie no WhatsApp Manager com o texto abaixo):

**`lembrete_horario`** (categoria *Utilidade*, idioma *Português (BR)*)

```
Oi, linda! 💕 Passando para lembrar que seu horário está agendado comigo! ✨

📅 Data: {{1}}
⏰ Horário: {{2}}

Te espero! 🥰
```

**`cancelamento_horario`** (categoria *Utilidade*, idioma *Português (BR)*)

```
Oi! Precisei cancelar seu horário de {{1}} às {{2}}. Sinto muito! 💕 Me chame aqui para escolhermos um novo horário.
```

O painel mostra "enviado" quando a Meta **aceita** a mensagem; confirme a entrega no teste.

## Estrutura

```
site/index.html        Página inicial (intacta)
admin/                 Painel (telas intactas)
api/agenda.js          Agendamento público          api/admin.js        Painel
api/lembretes.js       Envio diário (9h)            api/site.js         Entrega a home + edições
api/media.js           Fotos                        api/health.js       Saúde do site (teste do gvp)
api/admin-login.js     Confere a senha (gvp admin test)
api/db-ping.js         Testa o banco Redis (o gvp abre depois do deploy)
lib/ambiente.js        ★ Único lugar que lê as variáveis (process.env)
lib/                   Regras do sistema          tests/   Testes (npm test) — não vão para a Vercel
vercel.json            Rotas, bloqueios, segurança e agendador diário
```

Testes: `npm install && npm test` (verificações: regras do site + todas as funções do painel + aba Sistema). Tela: `npm i --no-save jsdom esbuild && node tests/ui.js`.
