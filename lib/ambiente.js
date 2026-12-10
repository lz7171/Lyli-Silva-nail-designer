"use strict";
// Configurações do sistema. NENHUM valor secreto fica em arquivo: tudo vem das
// variáveis de ambiente, que o gvp guarda no cofre e envia para a Vercel.
//
// OBRIGATÓRIAS (o gvp detecta sozinho e pede/gera na hora do deploy):
//   ADMIN_PASSWORD     senha do painel /admin            → gvp admin setup (Enter = gera uma forte)
//   ZAPBOT_TOKEN       token do número no painel do ZapBot → gvp env set ZAPBOT_TOKEN
//   CRON_SECRET        protege o envio automático das 9h → o gvp GERA sozinho
//
// OPCIONAIS (só se precisar mudar algo; não precisam existir):
//   ZAPBOT_URL         endereço do bot (já vem no código)
//   Banco Upstash: a Vercel cria sozinha ao conectar o Storage (UPSTASH_REDIS_REST_* ou KV_REST_API_*)

// remove espaços e aspas que às vezes vêm junto ao colar o valor
function limpar(v) {
  return String(v == null ? "" : v).trim().replace(/^["']+|["']+$/g, "").trim();
}

// Obrigatórias: lidas pelo nome exato, para o gvp reconhecer (gvp env detect)
const senhaAdmin = () => limpar(process.env.ADMIN_PASSWORD);
const tokenZapBot = () => limpar(process.env.ZAPBOT_TOKEN);
const segredoCron = () => limpar(process.env.CRON_SECRET);

// Opcionais e avançadas: lidas pelo nome (o gvp não precisa cobrá-las)
function opcional(nome) { return limpar(process.env[nome]); }

module.exports = { limpar, senhaAdmin, tokenZapBot, segredoCron, opcional };
