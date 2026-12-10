// Aba "Lembretes": mensagem automática por WhatsApp.
import { h, dataBR, foneBonito, quando, toast, ocupado } from "./util.js";
import { acao, erroDe } from "./api.js";
import { E } from "./estado.js";
import { vigiar, marcarSalvo } from "./pendente.js";

let raiz, recarregar = () => {};
export function montar(el, aoSalvar) { raiz = el; recarregar = aoSalvar; vigiar("cfg", el, () => E.cfg); desenhar(); }

const EXEMPLO = { nome: "Maria", data: "08/10/2026", hora: "14:30", dia_semana: "quinta-feira" };
const previa = (t) => t.replace(/\{(nome|data|hora|dia_semana)\}/g, (m, k) => EXEMPLO[k]);
const exemploQuando = (q) => q === "mesmo_dia"
  ? "Exemplo: cliente com horário na quinta às 14h30 recebe a mensagem na própria quinta, por volta das 9h."
  : "Exemplo: cliente com horário na quinta às 14h30 recebe a mensagem na quarta, por volta das 9h.";
const avisoQuando = (q) => q === "mesmo_dia" ? " Atenção: horários antes das 9h (como o das 8h de dezembro) não recebem lembrete nesse modo; prefira \"1 dia antes\"." : "";

// Mostra se o envio automático das 9h rodou e deu certo (para a Lyli perceber se algo falhou)
function cronBloco(D) {
  if (!D.cronSecret) return h("p", { class: "msg" }, "Atenção: falta a variável CRON_SECRET na Vercel, então o envio automático das 9h está bloqueado. Rode \"gvp preflight --fix\" e publique de novo. Enquanto isso, use o botão \"Enviar agora\" abaixo.");
  const c = D.cronUltimo;
  if (!c) return h("p", { class: "ajuda" }, "Envio automático: ainda não rodou (ele roda todo dia por volta das 9h).");
  if (c.ignorado) return h("p", { class: "ajuda" }, "Envio automático: desligado nas configurações. Última verificação em " + quando(c.em) + ".");
  const r = c.resumo || {};
  const txt = c.erro ? c.erro : r.erro ? r.erro : r.diaFechado ? "dia fechado, nada enviado" : `enviados ${r.enviados || 0}, falhas ${r.falhas || 0}, sem WhatsApp ${r.semTelefone || 0}`;
  return h("p", { class: c.ok ? "ajuda" : "msg" }, `Último envio automático: ${quando(c.em)} (${txt}).` + (c.ok ? "" : " Confira os \"Últimos envios\" abaixo e use \"Enviar agora\" se precisar."));
}
export function desenhar() {
  if (!raiz || !E.cfg) return;
  const l = E.cfg.lembrete, L = E.lembretes, D = E.diag || {};
  const pv = h("div", { class: "previa" }, previa(l.msg));
  const area = h("textarea", { maxlength: "1000", oninput: (e) => { l.msg = e.target.value; pv.textContent = previa(l.msg); } }, l.msg);
  const inserir = (v) => { const a = area, i = a.selectionStart ?? a.value.length; a.setRangeText(v, i, a.selectionEnd ?? i, "end"); a.dispatchEvent(new Event("input")); a.focus(); };

  const exQuando = h("p", { class: "ajuda" }, exemploQuando(l.quando) + avisoQuando(l.quando));
  const msg = h("p", { class: "msg" });
  const salvar = h("button", { type: "button", class: "btn wide" }, "Salvar lembretes");
  salvar.onclick = () => ocupado(salvar, "Salvando...", async () => {
    msg.className = "msg";
    if (!l.msg.trim()) { msg.textContent = "A mensagem não pode ficar vazia."; return; }
    const { r, j } = await acao({ action: "salvarConfig", cfg: E.cfg });
    const erro = erroDe(r, j, "Não foi possível salvar.");
    if (erro) { msg.textContent = erro; return; }
    E.cfg = j.cfg; marcarSalvo("cfg"); toast("Lembretes salvos."); recarregar();
  });

  // enviar agora
  const resultado = h("p", { class: "msg", id: "resEnvio" });
  const enviar = h("button", { type: "button", class: "btn out" }, `Enviar agora os lembretes de ${dataBR(L.proximaData)}`);
  enviar.onclick = () => ocupado(enviar, "Enviando...", async () => {
    resultado.className = "msg";
    const { r, j } = await acao({ action: "enviarLembretes" });
    const erro = erroDe(r, j, "Não foi possível enviar.");
    if (erro) { resultado.textContent = erro; return; }
    const s = j.resumo;
    if (s.erro) { resultado.textContent = s.erro; return; }
    if (s.diaFechado) { resultado.textContent = s.detalhes.join(" "); resultado.className = "msg"; return; }
    const txt = `Enviados: ${s.enviados} · Já enviados antes: ${s.jaEnviados} · Sem WhatsApp: ${s.semTelefone} · Falhas: ${s.falhas}` + (s.detalhes.length ? " — " + s.detalhes.join("; ") : "");
    toast(txt, !!s.falhas);
    await recarregar(); // a tela é redesenhada: o resultado é escrito de novo no lugar certo
    const novo = raiz.querySelector("#resEnvio"); if (novo) { novo.textContent = txt; novo.className = s.falhas ? "msg" : "msg ok"; }
  });

  // teste
  const fone = h("input", { type: "tel", placeholder: "(21) 90000-0000", maxlength: "20" });
  const rt = h("p", { class: "msg" });
  const testar = h("button", { type: "button", class: "btn out small" }, "Enviar teste");
  testar.onclick = () => ocupado(testar, "Enviando...", async () => {
    rt.className = "msg";
    const { r, j } = await acao({ action: "testarWhatsApp", telefone: fone.value });
    const erro = erroDe(r, j, "Não foi possível testar.");
    if (erro) { rt.textContent = erro; return; }
    rt.textContent = j.ok ? "Teste enviado! Confira o WhatsApp." : j.detalhe;
    rt.className = j.ok ? "msg ok" : "msg";
  });

  raiz.replaceChildren(
    h("section", { class: "bloco" }, h("h2", {}, "Lembrete automático para as clientes"),
      h("p", { class: "ajuda" }, "Cada cliente recebe UM lembrete só, pelo WhatsApp, antes do horário dela. Não é uma mensagem por dia: depois que a cliente recebe, ela não recebe de novo. Só recebe quem informou o WhatsApp no agendamento e já mandou mensagem para o número do bot."),
      cronBloco(D),
      h("p", {}, "WhatsApp (ZapBot): ", h("span", { class: "estado " + (L.whatsappConfigurado ? "ok" : "ruim") }, L.whatsappConfigurado ? "conectado" : "não configurado")),
      L.whatsappConfigurado ? null : h("p", { class: "ajuda" }, "Falta cadastrar o token do ZapBot na Vercel (ZAPBOT_TOKEN). Veja o passo a passo no arquivo LEIA-ME."),
      h("label", { class: "marcar" }, h("input", { type: "checkbox", checked: l.ativo, onchange: (e) => (l.ativo = e.target.checked) }), "Enviar lembretes automaticamente (1 por cliente)"),
      h("label", { class: "campo" }, "Quando enviar"),
      h("select", { onchange: (e) => { l.quando = e.target.value; exQuando.textContent = exemploQuando(l.quando) + avisoQuando(l.quando); } },
        h("option", { value: "dia_anterior", selected: l.quando === "dia_anterior" }, "1 dia antes do horário (por volta das 9h)"),
        h("option", { value: "mesmo_dia", selected: l.quando === "mesmo_dia" }, "No próprio dia do horário (por volta das 9h)")),
      exQuando,
      h("label", { class: "campo" }, "Mensagem"), area,
      h("div", { class: "vars" }, [["{data}", "Data"], ["{hora}", "Horário"], ["{nome}", "Nome"], ["{dia_semana}", "Dia da semana"]].map(([v, n]) =>
        h("button", { type: "button", class: "btn out small", onclick: () => inserir(v) }, "+ " + n))),
      h("label", { class: "campo" }, "Como a cliente vai receber (exemplo)"), pv,
      h("div", { class: "rodapeSalvar" }, salvar, h("p", { class: "ajuda", style: "margin:6px 0 0;text-align:center" }, "Salva juntos: lembretes e as alterações pendentes de Horários e dias."), msg)),

    h("section", { class: "bloco" }, h("h2", {}, "Enviar agora"),
      h("p", { class: "ajuda" }, "Não precisa usar no dia a dia: o envio é automático. Este botão manda já os lembretes de quem tem horário em " + dataBR(L.proximaData) + " (quem já recebeu não recebe de novo). Para uma cliente só, use \"Lembrar agora\" na Agenda."),
      enviar, resultado),

    h("section", { class: "bloco" }, h("h2", {}, "Testar o WhatsApp"),
      h("p", { class: "ajuda" }, "Envia uma mensagem de teste. O número digitado precisa ter mandado um \"oi\" para o bot antes."),
      h("div", { class: "linhaForm" }, h("div", {}, fone), testar), rt),

    h("section", { class: "bloco" }, h("h2", {}, "Últimos envios"),
      L.log && L.log.length ? L.log.map((x) => h("div", { class: "item" },
        h("span", {}, `${x.name} · ${dataBR(x.date)} ${x.time}`, h("span", { class: "meta", style: "display:block;color:var(--mut);font-size:12px" }, quando(x.em) + (x.ok ? "" : " — " + x.detalhe))),
        h("span", { class: "estado " + (x.ok ? "ok" : "ruim") }, x.ok ? "enviado" : "falhou")))
        : h("p", { class: "vazio" }, "Nenhum envio ainda.")));
}
