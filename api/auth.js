const crypto = require("crypto");
const sign = (d, k) => crypto.createHmac("sha256", k).update(d).digest("base64url");
const h = (v) => crypto.createHash("sha256").update(String(v)).digest();
const eq = (a, b) => crypto.timingSafeEqual(h(a), h(b));

module.exports = async (req, res) => {
  const { ADMIN_USER, ADMIN_PASS, SESSION_SECRET } = process.env;
  res.setHeader("Cache-Control", "no-store");
  if (!ADMIN_USER || !ADMIN_PASS || !SESSION_SECRET) return res.status(500).json({ error: "config" });

  if (req.method === "POST") {
    let b = req.body || {};
    if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    const okU = eq(String(b.u || "").toLowerCase(), ADMIN_USER.toLowerCase());
    const okP = eq(b.p || "", ADMIN_PASS);
    if (!(okU && okP)) {
      await new Promise((r) => setTimeout(r, 800));
      return res.status(401).json({ error: "invalid" });
    }
    const payload = Buffer.from(JSON.stringify({ exp: Date.now() + 8 * 3600 * 1000 })).toString("base64url");
    return res.status(200).json({ token: payload + "." + sign(payload, SESSION_SECRET) });
  }

  if (req.method === "GET") {
    const [p, sig] = String(req.headers.authorization || "").replace("Bearer ", "").split(".");
    if (!p || !sig || !eq(sig, sign(p, SESSION_SECRET))) return res.status(401).json({ error: "invalid" });
    try {
      if (JSON.parse(Buffer.from(p, "base64url").toString()).exp > Date.now()) return res.status(200).json({ ok: true });
    } catch (e) {}
    return res.status(401).json({ error: "expired" });
  }
  res.status(405).end();
};
