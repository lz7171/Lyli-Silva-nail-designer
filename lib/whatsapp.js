"use strict";
// Envio de WhatsApp pelo ZapBot (bot próprio na VPS).
//
// Token: variável ZAPBOT_TOKEN (copiado no painel do ZapBot). Nunca em arquivo.
// Endereço: opcional em ZAPBOT_URL.
//
// Regra do próprio ZapBot: só envia para quem JÁ MANDOU MENSAGEM para o número
// conectado. Para os outros ele responde 403 e nada é enviado.
const { tokenZapBot, opcional } = require("./ambiente");

const URL_PADRAO = "https://zapbot.srv2205158.hstgr.cloud";
const FALTA = "WhatsApp não configurado (falta a variável ZAPBOT_TOKEN: gvp env set ZAPBOT_TOKEN).";
const base = () => { const u = opcional("ZAPBOT_URL"); return (/^https:\/\/\S+$/i.test(u) ? u : URL_PADRAO).replace(/\/+$/, ""); };
const configurado = () => !!tokenZapBot();
const comDDI = (d) => { d = String(d || "").replace(/\D/g, ""); return d.startsWith("55") && d.length >= 12 ? d : "55" + d; };

const ERROS = {
  401: "O ZapBot recusou o token. Gere um novo no painel dele e rode gvp env set ZAPBOT_TOKEN.",
  403: "Não enviado: esta pessoa ainda não mandou mensagem para o número do bot.",
  409: "O telefone do bot está desconectado. Conecte de novo no painel do ZapBot.",
  429: "O ZapBot chegou no limite de envios do dia.",
};

// Devolve { ok, status, detalhe }. Nunca lança erro e nunca devolve o token.
async function enviar(telefone, texto) {
  const token = tokenZapBot();
  if (!token) return { ok: false, status: 0, detalhe: FALTA };
  const fone = comDDI(telefone);
  if (fone.length < 12 || fone.length > 13) return { ok: false, status: 0, detalhe: "Telefone inválido." };
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(base() + "/v1/mensagens/texto", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ para: fone, texto: String(texto).slice(0, 4000) }),
      signal: ctl.signal,
    });
    if (r.ok) return { ok: true, status: r.status, detalhe: "Enviado." };
    return { ok: false, status: r.status, detalhe: ERROS[r.status] || `O ZapBot recusou a mensagem (código ${r.status}).` };
  } catch (e) {
    return { ok: false, status: 0, detalhe: e && e.name === "AbortError" ? "O ZapBot demorou demais para responder." : "Não foi possível falar com o ZapBot. Confira se a VPS está ligada." };
  } finally { clearTimeout(t); }
}

module.exports = { configurado, enviar, comDDI, FALTA };
