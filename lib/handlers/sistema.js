"use strict";
// Aba "Sistema" do painel: confere de verdade cada ligação do site (banco, página pública,
// fotos, WhatsApp, envio automático) e explica em português o que fazer quando algo falha.
const C = require("../core");
const S = require("../site");
const L = require("../lembretes");
const wa = require("../whatsapp");
const { segredoCron, senhaAdmin } = require("../ambiente");
const { dataBR } = require("../datas");

const ID_TESTE = "0123456789abcdef";
const HORAS_36 = 36 * 3600 * 1000;

// Edição "máxima" só para provar que a página original ainda tem todos os pontos que o painel altera
function edicaoDeProva(cfg) {
  const site = S.limparSite({
    titulo: "T", descricao: "D", logo: ID_TESTE, botao: "B", tituloAgenda: "A", dicaAgenda: "x", tituloInfo: "I", mapsLabel: "M", rodape: "R",
    cores: { bg: "#000001", ink: "#000002", mut: "#000003", line: "#000004", soft: "#000005" },
    sobre: { ativo: true, texto: "s" }, servicos: { ativo: true, itens: [{ nome: "n" }] },
    galeria: { ativo: true, posicao: "topo", fotos: [{ id: ID_TESTE }] }, infoExtra: [{ rotulo: "r", texto: "t" }],
  });
  return { site, cfg: { ...cfg, online: false, lead: "x", wa: "5511999999999", maps: "https://exemplo.com/m", syncCalendario: true, aviso: "a" } };
}

module.exports = {
  async diagnostico({ redis }) {
    const itens = [];
    const add = (id, titulo, estado, texto, aba) => itens.push({ id, titulo, estado, texto, aba: aba || null });

    // 1. Banco: escreve, lê e apaga uma chave de teste
    let bancoOk = false;
    try {
      const t0 = Date.now();
      await redis.set(C.K.teste, { at: Date.now() }, { ex: 60 });
      const v = await redis.get(C.K.teste);
      await redis.del(C.K.teste);
      if (!v) throw new Error("sem leitura");
      bancoOk = true;
      add("banco", "Banco de dados (Upstash Redis)", "ok", `Conectado: gravar, ler e apagar funcionam (${Date.now() - t0} ms).`);
    } catch (e) {
      add("banco", "Banco de dados (Upstash Redis)", "erro", "O banco não respondeu a um teste de gravação. Na Vercel: Storage > conecte o Upstash Redis a este projeto e publique de novo.");
    }
    if (!bancoOk) return { ok: false, itens, em: Date.now() };

    const [cfg, site, bruto, brutoSite] = await Promise.all([C.carregarCfg(redis), S.carregarSite(redis), redis.get(C.K.config), redis.get(C.K.site)]);

    // 2. Ligação painel -> página pública (todos os pontos editáveis ainda existem na página?)
    try {
      const prova = edicaoDeProva(cfg);
      const { avisos } = S.renderHome(S.lerOriginal(), prova.cfg, prova.site);
      if (avisos.length) add("pagina", "Painel → página pública", "erro", `A página do site foi alterada e ${avisos.length} edição(ões) do painel não aparecem mais nela (${avisos.join(", ")}). Restaure o arquivo site/index.html original.`);
      else add("pagina", "Painel → página pública", "ok", "Todos os textos, cores, logo, fotos, serviços, WhatsApp e mapa editados aqui chegam na página.");
    } catch (e) {
      add("pagina", "Painel → página pública", "erro", "Não consegui ler o arquivo site/index.html no servidor. A página abre a versão salva, mas edições não são aplicadas.");
    }
    add("salvo", "Edições salvas", "ok", brutoSite || bruto ? `Horários e dias: ${bruto ? "salvos" : "padrão"}. Textos e fotos do site: ${brutoSite ? "salvos" : "padrão"}.` : "Ainda nada foi salvo no painel: o site usa os valores originais.");

    // 3. Calendário que a cliente vê
    const dias = C.diasComAtendimento(cfg).filter((d) => !d[1]);
    if (!cfg.online) add("calendario", "Calendário da página", "aviso", "O agendamento online está PAUSADO: todos os horários aparecem ocupados para as clientes.", "horarios");
    else if (!dias.length) add("calendario", "Calendário da página", "erro", "Nenhum dia está aberto para as clientes (confira os dias de atendimento e o prazo).", "horarios");
    else if (!cfg.syncCalendario) add("calendario", "Calendário da página", "aviso",
      "A página ainda mostra terça a sábado por 60 dias, como sempre foi: mudanças em dias e prazo feitas aqui NÃO aparecem no calendário. Em Horários e dias, ligue \"A página inicial segue estes dias e prazo\".", "horarios");
    else add("calendario", "Calendário da página", "ok", `A página segue o painel: ${dias.length} dia(s) abertos, o primeiro é ${dataBR(dias[0][0])}.`);

    // 4. Fotos usadas no site existem mesmo no banco?
    try {
      const usadas = [...new Set([site.logo, ...site.galeria.fotos.map((f) => f.id)].filter(Boolean))];
      const faltando = [];
      await Promise.all(usadas.map(async (id) => { if (!(await redis.exists(C.K.midia(id)))) faltando.push(id); }));
      const indice = await require("./site").lerIndice(redis);
      const semArquivo = [];
      await Promise.all(indice.map(async (m) => { if (!(await redis.exists(C.K.midia(m.id)))) semArquivo.push(m.id); }));
      if (faltando.length) add("fotos", "Fotos", "erro", `${faltando.length} foto(s) usada(s) no site não existem mais no banco (aparecem quebradas). Troque-as na aba Site.`, "site");
      else if (semArquivo.length) add("fotos", "Fotos", "aviso", `${semArquivo.length} foto(s) da biblioteca perderam o arquivo. Apague-as na aba Site e envie de novo.`, "site");
      else add("fotos", "Fotos", "ok", `${indice.length} foto(s) na biblioteca, todas com arquivo; ${usadas.length} em uso no site.`);
    } catch (e) {
      add("fotos", "Fotos", "aviso", "Não consegui conferir as fotos agora. Tente verificar de novo.");
    }

    // 5. WhatsApp e envio automático
    add("wapito", "WhatsApp (Wapito)", wa.configurado() ? "ok" : "aviso",
      wa.configurado() ? "Token cadastrado. Para confirmar que as mensagens chegam, use \"Testar o WhatsApp\" na aba Lembretes." : "Falta o token da Wapito (variável WAPITO_API_TOKEN): os lembretes não são enviados.", "lembretes");
    if (!segredoCron()) add("cron", "Envio automático das 9h", "aviso", "Falta a variável CRON_SECRET: o envio automático está bloqueado. Rode \"gvp preflight --fix\" e publique de novo.", "lembretes");
    else if (!cfg.lembrete.ativo) add("cron", "Envio automático das 9h", "aviso", "Os lembretes automáticos estão desligados na aba Lembretes.", "lembretes");
    else {
      const c = await L.lerCron(redis);
      if (!c) add("cron", "Envio automático das 9h", "ok", "Pronto. Ainda não rodou (roda todo dia por volta das 9h).");
      else if (Date.now() - c.em > HORAS_36) add("cron", "Envio automático das 9h", "aviso", "O envio automático não rodou nas últimas 36 horas. Confira o agendador (Cron) do projeto na Vercel.", "lembretes");
      else if (!c.ok) add("cron", "Envio automático das 9h", "aviso", "A última execução teve falhas. Veja \"Últimos envios\" na aba Lembretes.", "lembretes");
      else add("cron", "Envio automático das 9h", "ok", "A última execução automática foi bem-sucedida.");
    }

    // 6. Senha do painel
    if (senhaAdmin().length < 10) add("senha", "Senha do painel", "aviso", "A senha tem menos de 10 caracteres. Troque por uma mais forte: gvp admin setup e depois gvp deploy.");
    else add("senha", "Senha do painel", "ok", "Configurada e com tamanho seguro.");

    return { ok: !itens.some((i) => i.estado === "erro"), itens, em: Date.now() };
  },
};
