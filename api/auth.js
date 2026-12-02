const { eq, rd, getClientes, scrypt, token, session } = require("./_lib");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async (req, res) => {
  const { ADMIN_USER, ADMIN_PASS, SESSION_SECRET } = process.env;
  res.setHeader("Cache-Control", "no-store");
  if (!ADMIN_USER || !ADMIN_PASS || !SESSION_SECRET) return res.status(500).json({ error: "config" });

  if (req.method === "POST") {
    let b = req.body || {};
    if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    const exp = Date.now() + 8 * 3600 * 1000;

    if (b.r !== "emp") { // contador
      const okU = eq(String(b.u || "").toLowerCase(), ADMIN_USER.toLowerCase());
      const okP = eq(b.p || "", ADMIN_PASS);
      if (!(okU && okP)) { await wait(800); return res.status(401).json({ error: "invalid" }); }
      return res.status(200).json({ token: token({ exp, r: "adm" }, SESSION_SECRET), n: "Contador" });
    }

    // empresário: só entra com acesso criado pelo contador
    const u = String(b.u || "").toLowerCase().trim();
    if (!/^[a-z0-9._-]{3,24}$/.test(u)) { await wait(800); return res.status(401).json({ error: "invalid" }); }
    try {
      const kf = "ind:f:" + u;
      const n = await rd(["INCR", kf]);
      if (n === 1) await rd(["EXPIRE", kf, 900]);
      if (n > 8) return res.status(429).json({ error: "muitas" });
      const c = (await getClientes()).find((x) => x.u === u);
      const ok = c ? eq(await scrypt(b.p || "", c.s), c.h) : false;
      if (!ok) { await wait(800); return res.status(401).json({ error: "invalid" }); }
      if (!c.on) return res.status(403).json({ error: "bloqueado" });
      await rd(["DEL", kf]);
      return res.status(200).json({ token: token({ exp, r: "emp", u }, SESSION_SECRET), n: c.n });
    } catch (e) {
      return res.status(500).json({ error: "server" });
    }
  }

  if (req.method === "GET") {
    try {
      const s = await session(req);
      if (s) return res.status(200).json({ ok: true, r: s.r, n: s.n });
    } catch (e) {}
    return res.status(401).json({ error: "invalid" });
  }
  res.status(405).end();
};
