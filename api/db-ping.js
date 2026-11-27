// Teste do banco: abra /api/db-ping no site (o gvp também abre depois de cada deploy).
// O banco deste site é o Upstash Redis (o mesmo que o painel e a agenda usam).
// Só LÊ (PING): não grava nada e nunca mostra senha, token ou endereço.
const C = require("../lib/core");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "HEAD") { res.setHeader("Allow", "GET, HEAD"); return res.status(405).json({ ok: false }); }
  const redis = C.getRedis();
  if (!redis) {
    return res.status(503).json({
      ok: false, banco: "upstash-redis", code: "REDIS_SEM_VARIAVEIS",
      error: "Banco sem variáveis neste projeto da Vercel. Vercel > Storage > conecte o Upstash Redis a este projeto e publique de novo.",
    });
  }
  const t0 = Date.now();
  try {
    await redis.ping();
    return res.status(200).json({ ok: true, banco: "upstash-redis", ms: Date.now() - t0 });
  } catch (e) {
    console.error("[db-ping] o banco não respondeu");
    return res.status(503).json({ ok: false, banco: "upstash-redis", code: "REDIS_SEM_RESPOSTA", error: "O banco não respondeu. Confira a conexão em Vercel > Storage." });
  }
};
