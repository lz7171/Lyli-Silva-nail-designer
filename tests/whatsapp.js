"use strict";
// Configuração automática do WhatsApp oficial só com o token (Meta falsa, sem internet).
const assert = require("assert");
const { setar } = require("./ambiente-teste");
setar("WHATSAPP_TOKEN", "token-falso"); setar("WHATSAPP_PHONE_NUMBER_ID");
const WA = require("../lib/whatsapp");

let chamadas = [], numeros, existentes, escopos;
const resp = (status, j) => ({ ok: status < 300, status, text: async () => JSON.stringify(j) });
global.fetch = async (url, o = {}) => {
  const u = new URL(url), metodo = o.method || "GET", body = o.body ? JSON.parse(o.body) : null;
  chamadas.push({ metodo, caminho: u.pathname.replace(/^\/v\d+\.\d+/, ""), body });
  if (u.pathname.endsWith("/debug_token")) return escopos ? resp(200, { data: { is_valid: true, expires_at: 0, granular_scopes: escopos } }) : resp(401, { error: { code: 190, message: "token-falso expirou" } });
  if (u.pathname.endsWith("/phone_numbers")) return resp(200, { data: numeros });
  if (u.pathname.endsWith("/message_templates")) return metodo === "GET" ? resp(200, { data: existentes }) : resp(200, { id: "1", status: "PENDING" });
  if (u.pathname.endsWith("/messages")) return resp(200, { messages: [{ id: "wamid.1" }] });
  return resp(404, {});
};
const zerar = () => { chamadas = []; WA._esquecer(); numeros = [{ id: "999", display_phone_number: "+55 21 96851-3808", verified_name: "Lyli" }]; existentes = []; escopos = [{ scope: "whatsapp_business_management", target_ids: ["555"] }]; };
const ok = (n) => console.log("  ✔", n);

(async () => {
  zerar(); assert.strictEqual(WA.configurado(), true);
  let r = await WA.enviarModelo("21988887777", "lembrete", ["A", "B"]); assert.ok(r.ok, r.detalhe);
  assert.strictEqual(chamadas[chamadas.length - 1].caminho, "/999/messages"); ok("só com o token: descobre o número e envia");
  chamadas = []; await WA.enviarModelo("21988887777", "lembrete", ["A", "B"]); assert.strictEqual(chamadas.length, 1); ok("não descobre de novo a cada envio");

  zerar(); numeros.push({ id: "888", display_phone_number: "+1 555 000", verified_name: "Test" });
  r = await WA.enviarModelo("21988887777", "lembrete", ["A", "B"]); assert.ok(!r.ok && r.detalhe.includes("999") && r.detalhe.includes("888") && r.detalhe.includes("WHATSAPP_PHONE_NUMBER_ID"));
  assert.ok(!chamadas.some((c) => c.caminho.endsWith("/messages"))); ok("dois números: não escolhe sozinho, mostra as opções");
  setar("WHATSAPP_PHONE_NUMBER_ID", "888"); r = await WA.enviarModelo("21988887777", "lembrete", ["A", "B"]); assert.ok(r.ok); setar("WHATSAPP_PHONE_NUMBER_ID"); ok("a variável, se existir, manda");

  zerar(); existentes = [{ name: "lembrete_horario", language: "pt_BR", status: "APPROVED" }];
  r = await WA.preparar();
  const criados = chamadas.filter((c) => c.metodo === "POST");
  assert.strictEqual(criados.length, 1); assert.strictEqual(criados[0].caminho, "/555/message_templates");
  assert.strictEqual(criados[0].body.name, "cancelamento_horario"); assert.strictEqual(criados[0].body.category, "UTILITY");
  assert.strictEqual(criados[0].body.components[0].example.body_text[0].length, 2);
  assert.ok(r.passos.some((p) => p.ok && p.detalhe.includes("96851-3808")) && r.passos.some((p) => p.ok && /aprovado/i.test(p.detalhe)) && r.passos.some((p) => !p.ok && /análise/i.test(p.detalhe)));
  assert.strictEqual(r.ok, false); ok("preparar: mostra o número, cria só o modelo que falta e informa a aprovação");

  zerar(); existentes = ["lembrete_horario", "cancelamento_horario"].map((name) => ({ name, language: "pt_BR", status: "APPROVED" }));
  r = await WA.preparar(); assert.strictEqual(r.ok, true); ok("preparar: tudo pronto");
  zerar(); escopos = null; r = await WA.preparar(); assert.ok(!r.ok && /venceu/.test(r.passos[0].detalhe) && !JSON.stringify(r).includes("token-falso")); ok("token vencido: avisa sem mostrar o token");
  zerar(); escopos = []; r = await WA.preparar(); assert.ok(!r.ok && /whatsapp_business_management/.test(r.passos[0].detalhe)); ok("token sem permissão: diz qual falta");
  console.log("\nConfiguração do WhatsApp OK.");
})().catch((e) => { console.error("✖ FALHOU:", e); process.exit(1); });
