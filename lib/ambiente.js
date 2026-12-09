"use strict";
// Configurações do sistema. NENHUM valor secreto fica em arquivo: tudo vem das
// variáveis de ambiente, que o gvp guarda no cofre e envia para a Vercel.
//
// OBRIGATÓRIAS (o gvp detecta sozinho e pede/gera na hora do deploy):
//   ADMIN_PASSWORD     senha do painel /admin            → gvp admin setup (Enter = gera uma forte)
//   WHATSAPP_TOKEN            token da Meta (começa com EAA) → gvp env set WHATSAPP_TOKEN
//   (o número é descoberto pelo token)
//   CRON_SECRET        protege o envio automático das 9h → o gvp GERA sozinho
//
// OPCIONAIS (só se precisar mudar algo; não precisam existir):
//   WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_BUSINESS_ACCOUNT_ID  (só se a conta tiver mais de um número)
//   WHATSAPP_API_VERSION   padrão: v26.0
//   WHATSAPP_MODELO_LEMBRETE, WHATSAPP_MODELO_CANCELAMENTO, WHATSAPP_MODELO_IDIOMA  (nomes dos modelos aprovados)
//   Banco Upstash: a Vercel cria sozinha ao conectar o Storage (UPSTASH_REDIS_REST_* ou KV_REST_API_*)

// remove espaços e aspas que às vezes vêm junto ao colar o valor
function limpar(v) {
  return String(v == null ? "" : v).trim().replace(/^["']+|["']+$/g, "").trim();
}

// Obrigatórias: lidas pelo nome exato, para o gvp reconhecer (gvp env detect)
const senhaAdmin = () => limpar(process.env.ADMIN_PASSWORD);
const tokenWhatsApp = () => limpar(process.env.WHATSAPP_TOKEN);
const segredoCron = () => limpar(process.env.CRON_SECRET);

// Opcionais e avançadas: lidas pelo nome (o gvp não precisa cobrá-las)
function opcional(nome) { return limpar(process.env[nome]); }

module.exports = { limpar, senhaAdmin, tokenWhatsApp, segredoCron, opcional };
