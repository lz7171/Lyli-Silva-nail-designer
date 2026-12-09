"use strict";
// Envio de WhatsApp pela API OFICIAL da Meta (WhatsApp Cloud API).
//
// Variáveis (cofre do gvp → Vercel). Nunca em arquivo:
//   WHATSAPP_TOKEN             token de acesso da Meta (começa com EAA) — a única obrigatória
//   WHATSAPP_PHONE_NUMBER_ID   opcional: sem ela o número é descoberto pelo token
//
// A Meta só entrega mensagem iniciada pela empresa se for um MODELO (template)
// aprovado. Os textos abaixo precisam ser cadastrados iguais no WhatsApp Manager.
const { tokenWhatsApp, opcional } = require("./ambiente");

const MODELOS = {
  lembrete: {
    variavel: "WHATSAPP_MODELO_LEMBRETE", nome: "lembrete_horario",
    texto: "Oi, linda! 💕 Passando para lembrar que seu horário está agendado comigo! ✨\n\n📅 Data: {{1}}\n⏰ Horário: {{2}}\n\nTe espero! 🥰",
  },
  cancelamento: {
    variavel: "WHATSAPP_MODELO_CANCELAMENTO", nome: "cancelamento_horario",
    texto: "Oi! Precisei cancelar seu horário de {{1}} às {{2}}. Sinto muito! 💕 Me chame aqui para escolhermos um novo horário.",
  },
};
const nomeModelo = (tipo) => opcional(MODELOS[tipo].variavel) || MODELOS[tipo].nome;
const idioma = () => opcional("WHATSAPP_MODELO_IDIOMA") || "pt_BR";
const textoModelo = (tipo, valores) => MODELOS[tipo].texto.replace(/\{\{(\d)\}\}/g, (m, n) => valores[n - 1]);
const modelos = () => Object.keys(MODELOS).map((tipo) => ({ tipo, nome: nomeModelo(tipo), idioma: idioma(), texto: MODELOS[tipo].texto }));

const configurado = () => !!tokenWhatsApp();
const FALTA = "WhatsApp não configurado (falta a variável WHATSAPP_TOKEN: gvp env set WHATSAPP_TOKEN).";
const comDDI = (d) => { d = String(d || "").replace(/\D/g, ""); return d.startsWith("55") && d.length >= 12 ? d : "55" + d; };

function explicar(codigo, status, tipo) {
  const modelo = `"${nomeModelo(tipo)}" (${idioma()})`;
  if (codigo === 190 || status === 401) return "A Meta recusou o token: está errado ou venceu. Gere um token permanente e rode gvp env set WHATSAPP_TOKEN.";
  if (codigo === 10 || codigo === 200) return "O token não tem permissão para enviar. Ele precisa de whatsapp_business_messaging.";
  if (codigo === 100) return "A Meta não aceitou os dados do envio. Confira o WHATSAPP_PHONE_NUMBER_ID (é a identificação do número, não o telefone nem o ID do app).";
  if (codigo === 132001) return `O modelo ${modelo} não existe ou ainda não foi aprovado na Meta.`;
  if (codigo === 132000 || codigo === 132012) return `O modelo ${modelo} está diferente do esperado: use exatamente o texto mostrado na aba Lembretes.`;
  if (codigo === 132015 || codigo === 132016) return `A Meta pausou ou desativou o modelo ${modelo}.`;
  if (codigo === 131030) return "Número de teste da Meta: este telefone não está na lista de destinatários permitidos.";
  if (codigo === 133010) return "O número de envio ainda não está registrado na Cloud API.";
  if (codigo === 131042) return "Falta resolver a forma de pagamento da conta do WhatsApp na Meta.";
  if (status === 429 || codigo === 130429 || codigo === 131056 || codigo === 80007) return "A Meta pediu para esperar um pouco (muitos envios seguidos).";
  return "A Meta recusou a mensagem.";
}

const versao = () => (/^v\d+\.\d+$/.test(opcional("WHATSAPP_API_VERSION")) ? opcional("WHATSAPP_API_VERSION") : "v26.0");

// Uma chamada à Meta. Nunca lança erro e nunca devolve o token.
async function meta(caminho, corpo) {
  const token = tokenWhatsApp();
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(`https://graph.facebook.com/${versao()}${caminho}`, {
      method: corpo ? "POST" : "GET",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: ctl.signal,
    });
    let j = {}; try { j = JSON.parse(await r.text()) || {}; } catch (e) {}
    const e = j.error || {};
    return { ok: r.ok && !j.error, status: r.status, j, codigo: e.code, resposta: String(e.message || "").split(token).join("***").replace(/\s+/g, " ").slice(0, 200) };
  } catch (e) {
    return { ok: false, status: 0, j: {}, falha: e && e.name === "AbortError" ? "A Meta demorou demais para responder. Tente de novo em alguns minutos." : "Não foi possível falar com a Meta. Tente de novo." };
  } finally { clearTimeout(t); }
}
const motivo = (r, tipo) => r.falha || explicar(r.codigo, r.status, tipo) + (r.codigo ? ` (código ${r.codigo}${r.resposta ? ": " + r.resposta : ""})` : "");

// Descobre a conta do WhatsApp e os números a que o token dá acesso.
async function descobrir() {
  let contas = [opcional("WHATSAPP_BUSINESS_ACCOUNT_ID")].filter((x) => /^\d+$/.test(x));
  if (!contas.length) {
    const d = await meta(`/debug_token?input_token=${encodeURIComponent(tokenWhatsApp())}`);
    if (!d.ok) return { ok: false, detalhe: motivo(d, "lembrete") };
    const escopos = (d.j.data && d.j.data.granular_scopes) || [];
    contas = [...new Set(escopos.filter((e) => /^whatsapp_business_/.test(e.scope)).flatMap((e) => e.target_ids || []))];
    if (!contas.length) return { ok: false, detalhe: "O token não mostra nenhuma conta do WhatsApp. Gere um com a permissão whatsapp_business_management e a conta do WhatsApp selecionada." };
  }
  const numeros = [];
  for (const conta of contas) {
    const r = await meta(`/${conta}/phone_numbers`);
    if (!r.ok) return { ok: false, detalhe: motivo(r, "lembrete") };
    (r.j.data || []).forEach((n) => numeros.push({ id: String(n.id), telefone: n.display_phone_number || "", nome: n.verified_name || "", conta }));
  }
  if (!numeros.length) return { ok: false, detalhe: "A conta do WhatsApp não tem número cadastrado." };
  return { ok: true, numeros };
}

let memoria = null; // número já descoberto neste servidor
async function escolherNumero() {
  const fixo = opcional("WHATSAPP_PHONE_NUMBER_ID");
  if (fixo) return /^\d+$/.test(fixo) ? { ok: true, id: fixo } : { ok: false, detalhe: "WHATSAPP_PHONE_NUMBER_ID inválido: são só números." };
  if (memoria && memoria.token === tokenWhatsApp()) return { ok: true, id: memoria.id };
  const d = await descobrir();
  if (!d.ok) return d;
  if (d.numeros.length > 1) {
    const lista = d.numeros.map((n) => `${n.telefone} ${n.nome} → ${n.id}`).join("; ");
    return { ok: false, detalhe: `A conta tem mais de um número: ${lista}. Escolha um com gvp env set WHATSAPP_PHONE_NUMBER_ID.` };
  }
  memoria = { token: tokenWhatsApp(), id: d.numeros[0].id };
  return { ok: true, id: memoria.id };
}

// Confere o token, mostra o número e cria na Meta os modelos que faltam.
async function preparar() {
  const passos = [], add = (titulo, ok, detalhe) => passos.push({ titulo, ok, detalhe });
  const fim = () => ({ ok: passos.every((p) => p.ok), passos });
  if (!configurado()) { add("Token", false, FALTA); return fim(); }
  const d = await descobrir();
  if (!d.ok) { add("Token", false, d.detalhe); return fim(); }
  add("Token", true, "Aceito pela Meta.");
  const fixo = opcional("WHATSAPP_PHONE_NUMBER_ID");
  const num = fixo ? d.numeros.find((n) => n.id === fixo) : d.numeros.length === 1 ? d.numeros[0] : null;
  if (!num) {
    const e = await escolherNumero();
    add("Número de envio", false, fixo ? "WHATSAPP_PHONE_NUMBER_ID não é um número desta conta." : e.detalhe || "Escolha o número.");
    return fim();
  }
  add("Número de envio", true, `${num.telefone} ${num.nome}`.trim());

  const lista = await meta(`/${num.conta}/message_templates?fields=name,status,language&limit=200`);
  if (!lista.ok) { add("Modelos", false, motivo(lista, "lembrete")); return fim(); }
  for (const tipo of Object.keys(MODELOS)) {
    const nome = nomeModelo(tipo), titulo = `Modelo ${nome}`;
    const ja = (lista.j.data || []).find((m) => m.name === nome && m.language === idioma());
    let situacao = ja && ja.status;
    if (!ja) {
      const r = await meta(`/${num.conta}/message_templates`, {
        name: nome, language: idioma(), category: "UTILITY",
        components: [{ type: "BODY", text: MODELOS[tipo].texto, example: { body_text: [["08/10/2026", "14:30"]] } }],
      });
      if (!r.ok) { add(titulo, false, `Não consegui criar. ${motivo(r, tipo)}`); continue; }
      situacao = r.j.status || "PENDING";
    }
    if (situacao === "APPROVED") add(titulo, true, "Aprovado.");
    else if (situacao === "PENDING") add(titulo, false, "Em análise pela Meta. Confira de novo mais tarde.");
    else add(titulo, false, `Situação na Meta: ${situacao}. Veja o WhatsApp Manager.`);
  }
  return fim();
}

// Devolve { ok, status, detalhe }. Nunca lança erro e nunca devolve o token.
// ok = a Meta ACEITOU a mensagem (a entrega no aparelho acontece depois).
async function enviarModelo(telefone, tipo, valores) {
  if (!configurado()) return { ok: false, status: 0, detalhe: FALTA };
  const fone = comDDI(telefone);
  if (fone.length < 12 || fone.length > 13) return { ok: false, status: 0, detalhe: "Telefone inválido." };
  const n = await escolherNumero();
  if (!n.ok) return { ok: false, status: 0, detalhe: n.detalhe };
  const r = await meta(`/${n.id}/messages`, {
    messaging_product: "whatsapp", to: fone, type: "template",
    template: {
      name: nomeModelo(tipo), language: { code: idioma() },
      // a Meta não aceita quebra de linha dentro de uma variável
      components: [{ type: "body", parameters: valores.map((v) => ({ type: "text", text: String(v).replace(/\s+/g, " ").trim() })) }],
    },
  });
  if (r.ok && r.j.messages && r.j.messages[0] && r.j.messages[0].id) return { ok: true, status: r.status, detalhe: "Enviado." };
  return { ok: false, status: r.status, detalhe: motivo(r, tipo) };
}

module.exports = { configurado, enviarModelo, preparar, _esquecer: () => { memoria = null; }, textoModelo, modelos, comDDI, FALTA };
