"use strict";
// Testes automáticos com banco falso (sem internet). Rode: npm test
const assert = require("assert");
const fs = require("fs");
const path = require("path");

// ---- banco falso ----
const { FakeRedis, store, listas } = require("./fake-redis");
require.cache[require.resolve("@upstash/redis")] = { exports: { Redis: FakeRedis } };
const { setar, ler } = require("./ambiente-teste");
setar("UPSTASH_REDIS_REST_URL", "https://fake"); setar("UPSTASH_REDIS_REST_TOKEN", "fake");
setar("ADMIN_PASSWORD", "senha-teste-123"); setar("WHATSAPP_TOKEN", "token-falso"); setar("WHATSAPP_PHONE_NUMBER_ID", "111222333444");

const enviadas = [];
global.fetch = async (url, o) => { enviadas.push({ url, o }); return { ok: true, status: 200, text: async () => '{"messages":[{"id":"wamid.t"}]}' }; };

const call = async (mod, { method = "GET", query = {}, body, headers = {} } = {}) => {
  const res = { h: {}, code: 200, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(j) { this.body = j; return this; }, send(s) { this.body = s; return this; }, end() { return this; } };
  await require(mod)({ method, query, body, headers: { host: "x.com", ...headers } }, res);
  return res;
};
const adm = { "x-admin-pass": "senha-teste-123" };
const C = require("../lib/core"), S = require("../lib/site");
let n = 0; const ok = (nome) => console.log("  ✔", nome, ++n && "");

(async () => {
  // 1. Página inicial intacta
  const orig = fs.readFileSync(path.join(__dirname, "../site/index.html"), "utf8");
  let r = await call("../api/site");
  // sem edições, a página é a original; só o calendário já segue o painel (dias, prazo e períodos)
  const semCal = r.body.replace(/const JANELA_DIAS = 60;\nconst DIAS_OK = new Set\(\[[^\]]*\]\);/, "const JANELA_DIAS = 60;").replace("if (!DIAS_OK.has(d.toISOString().slice(0, 10))) continue;", "if (d.getUTCDay() < 2) continue; // domingo e segunda: sem atendimento");
  assert.strictEqual(semCal, orig); ok("home idêntica ao original sem edições (só o calendário segue o painel)");

  // 2. Admin: segurança
  r = await call("../api/admin"); assert.strictEqual(r.code, 401); ok("painel exige senha");
  r = await call("../api/admin", { headers: adm }); assert.strictEqual(r.code, 200); assert.ok(r.body.cfg && r.body.site); ok("painel abre com a senha");
  const sv = ler("ADMIN_PASSWORD"); setar("ADMIN_PASSWORD");
  r = await call("../api/admin", { headers: adm }); assert.strictEqual(r.code, 503); assert.strictEqual(r.body.code, "sem_senha"); ok("sem ADMIN_PASSWORD o painel trava (não existe senha padrão)");
  setar("ADMIN_PASSWORD", "123"); r = await call("../api/admin", { headers: { "x-admin-pass": "123" } }); assert.strictEqual(r.code, 503); ok("senha curta demais não vale");
  setar("ADMIN_PASSWORD", '  "' + sv + '"  '); r = await call("../api/admin", { headers: adm }); assert.strictEqual(r.code, 200); ok("aspas/espaços colados na variável não atrapalham");
  setar("ADMIN_PASSWORD", sv);
  // rota de login usada pelo "gvp admin test"
  r = await call("../api/admin-login", { method: "POST", body: { email: "admin", password: sv } }); assert.strictEqual(r.code, 200); assert.strictEqual(r.body.ok, true);
  r = await call("../api/admin-login", { method: "POST", body: { email: "admin", password: "senha-errada-gvp-teste" } }); assert.strictEqual(r.code, 401);
  r = await call("../api/admin-login", { method: "POST", body: JSON.stringify({ password: sv }) }); assert.strictEqual(r.code, 200);
  r = await call("../api/admin-login"); assert.strictEqual(r.code, 405); ok("/api/admin-login aceita a senha certa e recusa a errada (gvp admin test)");

  // 3. Agendamento público continua igual
  const hoje = C.agoraSP().date; let dia = C.somarDias(hoje, 2); while (![2, 3, 4, 5, 6].includes(C.meioDia(dia).getUTCDay()) || dia.slice(5, 7) === "12") dia = C.somarDias(dia, 1);
  r = await call("../api/agenda", { query: { date: dia } }); assert.deepStrictEqual(r.body.times, ["09:30", "14:30", "17:00"]); const tk = r.body.tk;
  ok("horários públicos");
  { // dias indisponíveis: horários vêm todos ocupados (nunca lista vazia, que a página mostraria como livre)
    let dz = C.somarDias(hoje, 0); while (!(dz.slice(5) >= "12-11" && dz.slice(5) <= "12-31")) dz = C.somarDias(dz, 1);
    if (C.diasEntre(hoje, dz) <= 60) {
      r = await call("../api/agenda", { query: { date: dz } }); assert.ok(r.body.restrito && r.body.times.length === 4 && r.body.taken.length === 4 && r.body.bloqueado);
    }
    let seg = C.somarDias(hoje, 1); while (C.meioDia(seg).getUTCDay() !== 1 || seg.slice(5, 7) === "12") seg = C.somarDias(seg, 1);
    r = await call("../api/agenda", { query: { date: seg } }); assert.strictEqual(r.code, 200); assert.ok(r.body.times.length && r.body.taken.length === r.body.times.length);
    r = await call("../api/agenda", { query: { date: "2026-02-30" } }); assert.strictEqual(r.code, 400);
    ok("dia restrito/sem atendimento mostra horários ocupados (não livres)");
  }
  r = await call("../api/agenda", { method: "POST", body: { date: dia, time: "14:30", name: "Maria Silva", phone: "21987654321", tk } });
  assert.strictEqual(r.code, 400); ok("token novo demais é recusado (anti-robô)");
  const ts5 = String(Date.now() - 5000); // calculado uma vez só (antes eram duas e podia dar diferença de 1 ms)
  const antigo = ts5 + "." + require("crypto").createHmac("sha256", "lyli|fake|" + ler("ADMIN_PASSWORD")).update(ts5).digest("hex").slice(0, 24);
  r = await call("../api/agenda", { method: "POST", body: { date: dia, time: "14:30", name: "Maria Silva", phone: "21987654321", tk: antigo } });
  assert.strictEqual(r.code, 200, JSON.stringify(r.body)); ok("cliente agenda pelo site");
  r = await call("../api/agenda", { method: "POST", body: { date: dia, time: "14:30", name: "Outra Pessoa", phone: "21977776666", tk: antigo } });
  assert.strictEqual(r.code, 409); ok("horário ocupado não duplica");

  // 4. Painel: agenda, bloqueio, período, config
  r = await call("../api/admin", { headers: adm }); assert.strictEqual(r.body.agendamentos.length, 1); assert.strictEqual(r.body.agendamentos[0].phone, "21987654321"); ok("painel lista agendamento com telefone");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "reservar", date: dia, time: "09:30", name: "Ana", phone: "21 91234-5678" } }); assert.strictEqual(r.code, 200); ok("reserva manual com WhatsApp");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "fecharHorario", date: dia, time: "17:00" } }); assert.strictEqual(r.code, 200);
  r = await call("../api/agenda", { query: { date: dia } }); assert.ok(r.body.taken.includes("17:00")); ok("horário fechado aparece ocupado no site");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "fecharHorario", date: dia, time: "14:30" } }); assert.strictEqual(r.code, 409); ok("não fecha horário que já tem cliente");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "fecharHorario", date: dia, time: "11:11" } }); assert.strictEqual(r.code, 400); ok("não fecha horário que não existe no dia");
  r = await call("../api/admin", { headers: adm }); const fz = r.body.agendamentos.find((a) => a.time === "17:00"); assert.ok(fz && fz.fechado === true); ok("painel identifica o horário fechado");
  { const L0 = require("../lib/lembretes"); const lista = await L0.agendamentosDoDia(C.getRedis(), dia); assert.ok(!lista.some((a) => a.time === "17:00")); ok("horário fechado não entra nos lembretes"); }
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "cancelar", date: dia, time: "17:00" } }); assert.strictEqual(r.code, 200);
  r = await call("../api/agenda", { query: { date: dia } }); assert.ok(!r.body.taken.includes("17:00")); ok("reabrir libera o horário no site");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "bloquearPeriodo", de: C.somarDias(hoje, 20), ate: C.somarDias(hoje, 24) } }); assert.strictEqual(r.body.total, 5); ok("bloquear período");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "salvarConfig", cfg: { times: ["10h", "15:00"], dias: [1, 2], janela: 30, wa: "21 99999-1111", lembrete: { quando: "mesmo_dia", msg: "Oi {nome} {data} {hora}" } } } });
  assert.deepStrictEqual(r.body.cfg.times, ["10:00", "15:00"]); assert.strictEqual(r.body.cfg.wa, "5521999991111"); ok("salvar configuração");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "naoExiste" } }); assert.strictEqual(r.code, 400);
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "constructor" } }); assert.strictEqual(r.code, 400); ok("ações desconhecidas são recusadas");
  await call("../api/admin", { method: "POST", headers: adm, body: { action: "salvarConfig", cfg: { online: false } } });
  r = await call("../api/agenda", { query: { date: dia } }); assert.ok(r.body.pausado && r.body.times.length && r.body.taken.length === r.body.times.length);
  r = await call("../api/site"); assert.ok(r.body.includes('class="x-aviso"')); ok("agendamento pausado: horários ocupados + aviso no site");
  await call("../api/admin", { method: "POST", headers: adm, body: { action: "salvarConfig", cfg: {} } }); // volta ao padrão

  // 5. Fotos + site
  const png = "data:image/png;base64," + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(50)]).toString("base64");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "subirFoto", dataUrl: png, nome: "unha 1" } }); assert.strictEqual(r.code, 200); const id = r.body.id;
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "subirFoto", dataUrl: "data:image/png;base64,AAAA" } }); assert.strictEqual(r.code, 400); ok("foto falsa é recusada");
  r = await call("../api/media", { query: { id } }); assert.strictEqual(r.code, 200); assert.ok(Buffer.isBuffer(r.body)); ok("foto é entregue");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "salvarSite", site: {
    titulo: "Lyli <Nails>", rodape: "© Lyli", cores: { bg: "#ffffff", ink: "zzz" }, logo: id,
    sobre: { ativo: true, titulo: "Sobre", texto: "Oi <b>gente</b>" },
    servicos: { ativo: true, itens: [{ nome: "Gel", preco: "R$ 90", desc: "Fica lindo" }] },
    galeria: { ativo: true, posicao: "topo", fotos: [{ id, legenda: "Linda" }] },
    infoExtra: [{ rotulo: "Instagram", texto: "@lyli", link: "https://instagram.com/lyli" }] } } });
  assert.strictEqual(r.code, 200);
  r = await call("../api/site"); const h = r.body;
  assert.ok(h.includes("<title>Lyli &lt;Nails&gt;</title>") && h.includes("<footer>© Lyli</footer>") && h.includes("--bg:#ffffff") && !h.includes("--ink:zzz"));
  assert.ok(h.includes(`/api/media?id=${id}`) && h.includes("Oi &lt;b&gt;gente") && h.includes("R$ 90") && h.includes("@lyli")); ok("edições aparecem na home (e HTML é escapado)");
  assert.ok(h.includes('id="enviar"') && h.includes("async function carregarHorarios")); ok("fluxo de agendamento da home preservado");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "removerFoto", id } });
  assert.deepStrictEqual(r.body.site.galeria.fotos, []); assert.strictEqual(r.body.site.logo, null); ok("apagar foto limpa o site");

  // 6. Calendário sempre segue o painel (mesmo config antiga com syncCalendario:false)
  await call("../api/admin", { method: "POST", headers: adm, body: { action: "salvarConfig", cfg: { syncCalendario: false, dias: [1], janela: 14, wa: "5521968513808" } } });
  r = await call("../api/site"); assert.ok(r.body.includes("const JANELA_DIAS = 14;") && r.body.includes("DIAS_OK.has")); ok("calendário obedece ao painel (sem botão para ligar)");
  await call("../api/admin", { method: "POST", headers: adm, body: { action: "salvarConfig", cfg: {} } });

  // 7. Lembretes
  const L = require("../lib/lembretes"); const cfg = await C.carregarCfg(new FakeRedis());
  const msg = L.montarMensagem({ name: "Maria", date: "2026-10-08", time: "14:30" });
  assert.ok(msg.includes("📅 Data: 08/10/2026") && msg.includes("⏰ Horário: 14:30") && msg.startsWith("Oi, linda! 💕")); ok("mensagem do lembrete");
  const amanha = C.somarDias(hoje, 1); let alvo = amanha; while (![2, 3, 4, 5, 6].includes(C.meioDia(alvo).getUTCDay()) || alvo.slice(5, 7) === "12") alvo = C.somarDias(alvo, 1);
  const red = new FakeRedis(); await red.set(C.K.agenda(amanha, "09:30"), { name: "Bia", phone: "21988887777", at: 1 }); await red.set(C.K.agenda(amanha, "14:30"), { name: "Sem Fone", at: 1 });
  enviadas.length = 0; let res = await L.processarData(red, cfg, amanha, {});
  assert.strictEqual(res.enviados, 1); assert.strictEqual(res.semTelefone, 1); assert.strictEqual(enviadas.length, 1);
  const b0 = JSON.parse(enviadas[0].o.body); assert.strictEqual(b0.to, "5521988887777");
  assert.strictEqual(enviadas[0].url, "https://graph.facebook.com/v26.0/111222333444/messages");
  assert.strictEqual(b0.messaging_product, "whatsapp"); assert.strictEqual(b0.type, "template"); assert.strictEqual(b0.template.name, "lembrete_horario"); assert.strictEqual(b0.template.language.code, "pt_BR");
  assert.deepStrictEqual(b0.template.components[0].parameters.map((p) => p.text), [amanha.split("-").reverse().join("/"), "09:30"]); assert.strictEqual(enviadas[0].o.headers.Authorization, "Bearer token-falso"); ok("envia 1 lembrete e pula quem não tem WhatsApp");
  res = await L.processarData(red, cfg, amanha, {}); assert.strictEqual(res.enviados, 0); assert.strictEqual(res.jaEnviados, 1); assert.strictEqual(enviadas.length, 1); ok("não envia lembrete duplicado");
  global.fetch = async () => ({ ok: false, status: 401, text: async () => "bad token" });
  await red.del(C.K.lembrete(amanha, "09:30")); res = await L.processarData(red, cfg, amanha, {}); assert.strictEqual(res.falhas, 1);
  assert.ok(!(await red.get(C.K.lembrete(amanha, "09:30")))); ok("falha na Meta não marca como enviado (tenta de novo depois)");
  global.fetch = async (u, o) => { enviadas.push({ url: u, o }); return { ok: true, status: 200, text: async () => '{"messages":[{"id":"wamid.t"}]}' }; };
  r = await call("../api/lembretes"); assert.strictEqual(r.code, 401); ok("cron sem autorização é recusado");
  setar("CRON_SECRET", "segredo"); r = await call("../api/lembretes", { headers: { authorization: "Bearer segredo" } }); assert.strictEqual(r.code, 200); ok("cron autorizado roda");
  r = await call("../api/admin", { method: "POST", headers: adm, body: { action: "testarWhatsApp", telefone: "21988887777" } }); assert.ok(r.body.ok); ok("botão de teste do WhatsApp");

  // 8. API oficial do WhatsApp (Cloud API da Meta)
  const WA = require("../lib/whatsapp");
  const chamadas = [];
  const fakeApi = (status, txt) => async (url, o) => { chamadas.push({ url, b: JSON.parse(o.body), h: o.headers }); return { ok: status < 300, status, text: async () => txt }; };
  const aceito = '{"messaging_product":"whatsapp","messages":[{"id":"wamid.abc"}]}';
  const erroMeta = (code, message) => JSON.stringify({ error: { code, message: message || "x" } });
  global.fetch = fakeApi(200, aceito);
  let w = await WA.enviarModelo("(21) 98888-7777", "cancelamento", ["08/10\n/2026", "14:30"]);
  assert.ok(w.ok, w.detalhe); assert.strictEqual(chamadas.length, 1); assert.strictEqual(chamadas[0].b.template.name, "cancelamento_horario");
  assert.strictEqual(chamadas[0].b.template.components[0].parameters[0].text, "08/10 /2026"); assert.strictEqual(chamadas[0].h.Authorization, "Bearer token-falso");
  ok("envia modelo aprovado pela Cloud API (1 chamada, parâmetros sem quebra de linha)");
  for (const [status, code, achar] of [[401, 190, /token/i], [404, 132001, /lembrete_horario/], [400, 131030, /lista/i], [400, 133010, /registrad/i], [403, 131042, /pagamento/i], [429, 130429, /esperar/i], [400, 100, /WHATSAPP_PHONE_NUMBER_ID/]]) {
    chamadas.length = 0; global.fetch = fakeApi(status, erroMeta(code, "falhou token-falso"));
    w = await WA.enviarModelo("21988887777", "lembrete", ["A", "B", "C"]);
    assert.ok(!w.ok && achar.test(w.detalhe) && !w.detalhe.includes("token-falso"), code + ": " + w.detalhe); assert.strictEqual(chamadas.length, 1);
  }
  ok("erros da Meta viram aviso claro em português, sem mostrar o token");
  global.fetch = fakeApi(200, "{}"); w = await WA.enviarModelo("21988887777", "lembrete", ["A", "B", "C"]); assert.ok(!w.ok); ok("resposta sem id de mensagem não conta como enviada");
  global.fetch = async () => { throw new Error("offline"); }; w = await WA.enviarModelo("21988887777", "lembrete", ["A", "B", "C"]); assert.ok(!w.ok && /Não foi possível falar/.test(w.detalhe)); ok("sem internet: avisa sem travar");
  setar("WHATSAPP_MODELO_LEMBRETE", "meu_modelo"); setar("WHATSAPP_API_VERSION", "v99.0"); chamadas.length = 0; global.fetch = fakeApi(200, aceito);
  await WA.enviarModelo("21988887777", "lembrete", ["A", "B", "C"]); assert.ok(chamadas[0].url.includes("/v99.0/") && chamadas[0].b.template.name === "meu_modelo"); ok("nome do modelo e versão podem ser trocados na Vercel");
  setar("WHATSAPP_MODELO_LEMBRETE"); setar("WHATSAPP_API_VERSION");
  const tkWa = ler("WHATSAPP_TOKEN"); setar("WHATSAPP_TOKEN");
  assert.strictEqual(WA.configurado(), false); w = await WA.enviarModelo("21988887777", "lembrete", []); assert.ok(!w.ok && /WHATSAPP_TOKEN/.test(w.detalhe));
  setar("WHATSAPP_TOKEN", tkWa); ok("sem token: avisa o que falta");

  // 9. /api/health (o gvp testa depois do deploy)
  r = await call("../api/health"); assert.strictEqual(r.code, 200); assert.ok(r.body.ok && r.body.banco === "conectado" && r.body.whatsapp === "configurado");
  assert.ok(!JSON.stringify(r.body).includes(tkWa) && !JSON.stringify(r.body).includes("senha-teste-123")); ok("/api/health 200 quando está tudo certo (sem mostrar segredos)");
  setar("WHATSAPP_TOKEN"); r = await call("../api/health"); assert.strictEqual(r.code, 200); assert.ok(r.body.avisos.length); setar("WHATSAPP_TOKEN", tkWa); ok("/api/health avisa sem token do WhatsApp (site continua no ar)");
  { // sem banco: 503 com o motivo
    const getRedisReal = C.getRedis; C.getRedis = () => null;
    r = await call("../api/health"); C.getRedis = getRedisReal;
    assert.strictEqual(r.code, 503); assert.ok(r.body.problemas[0].includes("Storage"));
    assert.ok(!/NOT_FOUND|Internal Server Error|Application error|ENOTFOUND|fetch failed|DATABASE_URL|ENV_MISSING/.test(JSON.stringify(r.body)), "o texto não pode acionar o auto-heal do gvp");
    C.getRedis = () => ({ get: async () => { throw new Error("x"); } }); r = await call("../api/health"); C.getRedis = getRedisReal;
    assert.strictEqual(r.code, 503); assert.strictEqual(r.body.banco, "sem_resposta");
    ok("/api/health 503 sem banco, com o motivo e sem acionar correções erradas do gvp");
  }


  // 10. Arquivos internos bloqueados no site
  const { pathToRegexp } = (() => { try { return require("path-to-regexp"); } catch (e) { return {}; } })();
  if (pathToRegexp) {
    const vj = require("../vercel.json"), bloq = (u) => vj.redirects.some((x) => pathToRegexp(x.source).test(u));
    assert.ok(bloq("/lib/whatsapp.js") && bloq("/tests/run.js") && bloq("/package.json") && !bloq("/") && !bloq("/admin") && !bloq("/api/agenda"));
    ok("arquivos internos (lib/, tests/...) bloqueados no site");
  }
  assert.ok(require("../vercel.json").functions["api/admin.js"].maxDuration >= 30); ok("tempo suficiente para o 1º envio");
  assert.ok(require("../vercel.json").rewrites.some((x) => x.source === "/health" && x.destination === "/api/health")); ok("/health também responde (o gvp testa os dois endereços)");

  console.log(`\n${n} verificações passaram.`);
})().catch((e) => { console.error("\n✖ FALHOU:", e); process.exit(1); });
