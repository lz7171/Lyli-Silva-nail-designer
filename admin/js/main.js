// Painel: login, menu (☰) e carregamento dos dados.
import { $, toast } from "./util.js";
import { chamar, definirSenha, esquecerSenha, temSenha, quandoExpirar } from "./api.js";
import { E, aplicar } from "./estado.js";
import { marcarSalvo, pendente, algumPendente } from "./pendente.js";
import * as agenda from "./aba-agenda.js";
import * as horarios from "./aba-horarios.js";
import * as site from "./aba-site.js";
import * as lembretes from "./aba-lembretes.js";
import * as sistema from "./aba-sistema.js";

const ABAS = { agenda, horarios, site, lembretes, sistema };
const DADO = { horarios: "cfg", lembretes: "cfg", site: "site" }; // o que cada seção edita
const NOMES = { agenda: "Agenda", horarios: "Horários e dias", site: "Site", lembretes: "Lembretes", sistema: "Sistema e conexões" };
let sujo = false; // true depois que a página foi aberta (evita apagar o que está sendo digitado)

function mostrarLogin(texto) {
  esquecerSenha(); fecharMenu();
  $("painel").hidden = true; $("login").hidden = false; $("senha").value = ""; $("erroLogin").textContent = texto || "";
}
// redesenha só as seções sem alterações pendentes (não apaga o que a pessoa está editando)
function desenharTudo() { Object.entries(ABAS).forEach(([k, a]) => { if (!DADO[k] || !pendente(DADO[k])) a.desenhar(); }); avisarTopo(); }

// Faixa de alerta no topo: aparece em qualquer seção quando algo importante não está ligado
function avisarTopo() {
  const D = E.diag || {}, c = E.cfg, av = [];
  if (c && c.lembrete && c.lembrete.ativo) {
    if (!E.lembretes.whatsappConfigurado) av.push("WhatsApp da Wapito não configurado (lembretes não saem)");
    if (!D.cronSecret) av.push("falta CRON_SECRET (envio automático bloqueado)");
  }
  if (D.senhaFraca) av.push("senha do painel curta");
  if (c && !c.syncCalendario && (c.janela !== 60 || c.dias.join() !== "2,3,4,5,6")) av.push("a página ainda não segue seus dias e prazo");
  const b = $("alerta");
  b.hidden = !av.length;
  b.textContent = av.length ? `Atenção: ${av.join("; ")}. Toque para ver o que fazer.` : "";
}
$("alerta").onclick = () => irPara("sistema");

// aplica dados novos do servidor, mantendo o que ainda não foi salvo
function aplicarMantendo(j) {
  const cfg = pendente("cfg") ? E.cfg : null, st = pendente("site") ? E.site : null;
  aplicar(j);
  if (cfg) E.cfg = cfg; else marcarSalvo("cfg");
  if (st) E.site = st; else marcarSalvo("site");
}

async function carregar(silencioso) {
  const { r, j } = await chamar({ method: "GET" });
  if (r.status === 401) { mostrarLogin("Sessão expirada. Entre novamente."); return false; }
  if (!r.ok) { if (!silencioso) toast(r.status === 0 ? "Sem conexão. Verifique a internet." : (j.error || "Não foi possível atualizar agora."), true); return false; }
  aplicarMantendo(j);
  if (silencioso && sujo) agenda.desenhar(); else desenharTudo();
  return true;
}
const recarregar = () => carregar(false);

// ----- menu escondido -----
function fecharMenu() { $("menu").hidden = true; $("menuBtn").setAttribute("aria-expanded", "false"); }
function abrirMenu() { $("menu").hidden = false; $("menuBtn").setAttribute("aria-expanded", "true"); }
function irPara(aba) {
  if (!ABAS[aba]) aba = "agenda";
  document.querySelectorAll("#menu [data-aba]").forEach((x) => (x.dataset.aba === aba ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current")));
  Object.keys(ABAS).forEach((k) => ($("aba-" + k).hidden = k !== aba));
  $("abaAtual").textContent = NOMES[aba];
  fecharMenu();
  if (ABAS[aba].aoAbrir) ABAS[aba].aoAbrir();
  window.scrollTo({ top: 0 });
}
$("menuBtn").onclick = (e) => { e.stopPropagation(); $("menu").hidden ? abrirMenu() : fecharMenu(); };
document.querySelectorAll("#menu [data-aba]").forEach((b) => (b.onclick = () => irPara(b.dataset.aba)));
$("menu").querySelector("a").addEventListener("click", fecharMenu);
document.addEventListener("click", (e) => { if (!$("menu").hidden && !$("menu").contains(e.target)) fecharMenu(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharMenu(); });

function abrirPainel() {
  $("login").hidden = true; $("painel").hidden = false;
  ABAS.agenda.montar($("aba-agenda"), recarregar);
  ABAS.horarios.montar($("aba-horarios"), recarregar);
  ABAS.site.montar($("aba-site"), recarregar);
  ABAS.lembretes.montar($("aba-lembretes"), recarregar);
  ABAS.sistema.montar($("aba-sistema"), recarregar, irPara);
  avisarTopo();
  marcarSalvo("cfg"); marcarSalvo("site");
  irPara("agenda"); // ao entrar, aparece só a agenda
  sujo = true;
}

async function entrar() {
  const tentativa = $("senha").value.trim();
  if (!tentativa) return;
  definirSenha(tentativa, false);
  $("entrar").disabled = true; $("entrar").textContent = "Entrando..."; $("erroLogin").textContent = "";
  const { r, j } = await chamar({ method: "GET" });
  $("entrar").disabled = false; $("entrar").textContent = "Entrar";
  if (r.status === 401) { esquecerSenha(); $("erroLogin").textContent = "Senha incorreta."; return; }
  if (r.status === 429) { esquecerSenha(); $("erroLogin").textContent = j.error || "Muitas tentativas. Aguarde alguns minutos."; return; }
  if (r.status === 503) { esquecerSenha(); $("erroLogin").textContent = j.error || "Painel ainda não configurado."; return; }
  if (!r.ok) { esquecerSenha(); $("erroLogin").textContent = r.status === 0 ? "Sem conexão. Verifique a internet." : "Não foi possível conectar. Tente novamente."; return; }
  definirSenha(tentativa, true);
  aplicar(j); abrirPainel();
}

$("entrar").onclick = entrar;
$("senha").addEventListener("keydown", (e) => { if (e.key === "Enter") entrar(); });
$("sair").onclick = () => {
  if (algumPendente() && !confirm("Você tem alterações não salvas. Sair mesmo assim?")) return;
  mostrarLogin("");
};
$("atualizar").onclick = async () => { if (await carregar(false)) toast("Dados atualizados."); };
quandoExpirar(() => mostrarLogin("Sessão expirada. Entre novamente."));

// Ao voltar para a aba do navegador, atualiza só a agenda
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && temSenha() && !$("painel").hidden) carregar(true); });

// Já entrou nesta sessão? Abre direto.
if (temSenha()) {
  chamar({ method: "GET" }).then(({ r, j }) => {
    if (r.ok) { aplicar(j); abrirPainel(); }
    else if (r.status === 503) mostrarLogin(j.error);
    else mostrarLogin(r.status === 401 ? "" : "Não foi possível conectar. Tente novamente.");
  });
}
