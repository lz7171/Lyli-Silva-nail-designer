// Aba "Sistema e conexões": confere o banco, a ligação painel → página pública, fotos, WhatsApp e envio automático.
import { h, toast, ocupado, quando } from "./util.js";
import { acao, erroDe } from "./api.js";

let raiz, navegar = () => {}, resultado = null, rodando = false;
const ROTULO = { ok: "ok", aviso: "atenção", erro: "problema" };
const ABAS = { horarios: "Horários e dias", site: "Site", lembretes: "Lembretes" };

export function montar(el, _recarregar, irPara) { raiz = el; navegar = irPara || navegar; desenhar(); }

// chamado quando a aba é aberta: confere sozinho se nunca conferiu (ou se faz mais de 2 minutos)
export function aoAbrir() { if (!rodando && (!resultado || Date.now() - resultado.em > 120000)) verificar(); }

async function verificar(botao) {
  if (rodando) return;
  rodando = true; desenhar();
  const { r, j } = await acao({ action: "diagnostico" });
  rodando = false;
  const erro = erroDe(r, j, "Não foi possível verificar agora.");
  if (erro) { resultado = null; desenhar(); toast(erro, true); return; }
  resultado = j; desenhar();
  if (botao) toast(j.ok ? "Verificação concluída." : "Verificação concluída: há problemas para resolver.", !j.ok);
}

export function desenhar() {
  if (!raiz) return;
  const btn = h("button", { type: "button", class: "btn out small", disabled: rodando, onclick: (e) => verificar(e.currentTarget) }, rodando ? "Verificando..." : "Verificar agora");
  const itens = resultado ? resultado.itens : [];
  const erros = itens.filter((i) => i.estado === "erro").length, avisos = itens.filter((i) => i.estado === "aviso").length;
  const resumo = !resultado
    ? h("p", { class: "vazio" }, rodando ? "Conferindo cada conexão..." : "Toque em Verificar agora.")
    : h("p", { class: "resumoSis " + (erros ? "ruim" : "ok") },
      erros ? `${erros} problema(s) para resolver` + (avisos ? ` e ${avisos} aviso(s).` : ".") : avisos ? `Tudo funcionando, com ${avisos} aviso(s) abaixo.` : "Tudo funcionando.",
      h("span", { class: "meta", style: "display:block;font-size:12px;color:var(--mut)" }, "Verificado em " + quando(resultado.em)));
  raiz.replaceChildren(
    h("section", { class: "bloco" }, h("h2", {}, "Está tudo ligado?"),
      h("p", { class: "ajuda" }, "Testa de verdade o banco de dados, a ligação do painel com a página que as clientes veem, as fotos, o WhatsApp e o envio automático. Não envia mensagens nem altera nada."),
      btn, resumo,
      itens.map((i) => h("div", { class: "diag" },
        h("span", { class: "estado " + (i.estado === "ok" ? "ok" : i.estado === "erro" ? "ruim" : "aviso") }, ROTULO[i.estado]),
        h("div", { class: "corpo" }, h("strong", {}, i.titulo), h("p", {}, i.texto),
          i.aba && ABAS[i.aba] ? h("button", { type: "button", class: "btn out small", onclick: () => navegar(i.aba) }, "Abrir " + ABAS[i.aba]) : null)))),
    h("section", { class: "bloco" }, h("h2", {}, "Endereços de teste"),
      h("p", { class: "ajuda" }, "Abrem numa nova aba e mostram o estado do site sem nenhuma senha ou segredo."),
      h("div", { class: "links" },
        [["/api/health", "Saúde do site"], ["/api/db-ping", "Teste do banco"], ["/api/agenda?status=1", "Agenda conectada"], ["/", "Página das clientes"]].map(([u, n]) =>
          h("a", { href: u, target: "_blank", rel: "noopener" }, n)))));
}
