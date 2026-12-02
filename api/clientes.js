const crypto = require("crypto");
const { rd, getClientes, setClientes, scrypt, session, ready } = require("./_lib");
const pub = (l) => l.map(({ n, u, on }) => ({ n, u, on }));
const okU = (u) => /^[a-z0-9._-]{3,24}$/.test(u);
const okP = (p) => typeof p === "string" && p.length >= 6 && p.length <= 64;

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!ready()) return res.status(500).json({ error: "config" });
  try {
    const s = await session(req);
    if (!s || s.r !== "adm") return res.status(401).json({ error: "invalid" });
    const l = await getClientes();
    if (req.method === "GET") return res.status(200).json({ l: pub(l) });
    if (req.method !== "POST") return res.status(405).end();

    let b = req.body || {};
    if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    const u = String(b.u || "").toLowerCase().trim();
    if (!okU(u)) return res.status(400).json({ error: "invalid" });

    if (b.a === "criar") {
      const n = String(b.n || "").trim().slice(0, 40);
      if (n.length < 2 || !okP(b.p) || l.length >= 200) return res.status(400).json({ error: "invalid" });
      if (l.some((x) => x.u === u)) return res.status(409).json({ error: "existe" });
      const salt = crypto.randomBytes(16).toString("hex");
      l.push({ n, u, on: true, s: salt, h: await scrypt(b.p, salt) });
      await rd(["DEL", "ind:dados:" + u]); // começa sem dados
    } else {
      const c = l.find((x) => x.u === u);
      if (!c) return res.status(404).json({ error: "nao_existe" });
      if (b.a === "senha") {
        if (!okP(b.p)) return res.status(400).json({ error: "invalid" });
        c.s = crypto.randomBytes(16).toString("hex");
        c.h = await scrypt(b.p, c.s);
      } else if (b.a === "alternar") c.on = !c.on;
      else if (b.a === "excluir") { l.splice(l.indexOf(c), 1); await rd(["DEL", "ind:dados:" + u]); }
      else return res.status(400).json({ error: "invalid" });
    }
    await setClientes(l);
    return res.status(200).json({ ok: true, l: pub(l) });
  } catch (e) {
    return res.status(500).json({ error: "server" });
  }
};
