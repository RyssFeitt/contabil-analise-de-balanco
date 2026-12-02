const crypto = require("crypto");
const sign = (d, k) => crypto.createHmac("sha256", k).update(d).digest("base64url");
const h = (v) => crypto.createHash("sha256").update(String(v)).digest();
const eq = (a, b) => crypto.timingSafeEqual(h(a), h(b));

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = "ind:dados";
const M = ["R", "CMV", "OP", "FIN", "CX", "AR", "EST", "FOR"];
const X = ["dep", "oac", "rlp", "imo", "elp", "pl0"];

async function rd(cmd) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: "Bearer " + TOK, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  if (!r.ok) throw new Error("redis " + r.status);
  return (await r.json()).result;
}

const num = (v) => (typeof v === "number" && isFinite(v) && Math.abs(v) < 1e9 ? v : null);

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const { SESSION_SECRET } = process.env;
  if (!URL_ || !TOK || !SESSION_SECRET) return res.status(500).json({ error: "config" });
  try {
    if (req.method === "GET") {
      const v = await rd(["GET", KEY]);
      let d = null;
      try { d = v ? JSON.parse(v) : null; } catch (e) {}
      return res.status(200).json({ d });
    }

    if (req.method === "POST") {
      const [p, sig] = String(req.headers.authorization || "").replace("Bearer ", "").split(".");
      if (!p || !sig || !eq(sig, sign(p, SESSION_SECRET))) return res.status(401).json({ error: "invalid" });
      let ok = false;
      try { ok = JSON.parse(Buffer.from(p, "base64url").toString()).exp > Date.now(); } catch (e) {}
      if (!ok) return res.status(401).json({ error: "expired" });

      let b = req.body || {};
      if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      if (!Array.isArray(b.meses) || b.meses.length < 2 || b.meses.length > 60) return res.status(400).json({ error: "invalid" });

      const meses = [];
      for (const r of b.meses) {
        const l = typeof (r && r.l) === "string" ? r.l.trim().slice(0, 12) : "";
        if (!l) return res.status(400).json({ error: "invalid" });
        const o = { l };
        for (const k of M) {
          const v = num(r[k]);
          if (v === null || v < 0) return res.status(400).json({ error: "invalid" });
          o[k] = v;
        }
        if (!(o.R > 0 && o.CMV > 0)) return res.status(400).json({ error: "invalid" });
        meses.push(o);
      }
      const fx = {};
      for (const k of X) {
        const v = num((b.fx || {})[k]);
        if (v === null) return res.status(400).json({ error: "invalid" });
        fx[k] = v;
      }
      await rd(["SET", KEY, JSON.stringify({ meses, fx })]);
      return res.status(200).json({ ok: true });
    }
    res.status(405).end();
  } catch (e) {
    res.status(500).json({ error: "server" });
  }
};
