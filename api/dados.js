const { rd, session, ready, getClientes } = require("./_lib");
const KEY = "ind:dados:"; // um registro por cliente: ind:dados:<usuario>
const M = ["R", "CMV", "OP", "FIN", "CX", "AR", "EST", "FOR", "IR", "OB", "ECP"];
const X = ["dep", "oac", "rlp", "imo", "elp"];
const num = (v) => (typeof v === "number" && isFinite(v) && Math.abs(v) < 1e9 ? v : null);

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!ready()) return res.status(500).json({ error: "config" });
  try {
    const s = await session(req); // contador ou empresário com acesso liberado
    if (!s) return res.status(401).json({ error: "invalid" });

    // empresário só enxerga os próprios dados; o contador escolhe o cliente com ?c=usuario
    let c;
    if (s.r === "emp") c = s.u;
    else {
      c = String((req.query && req.query.c) || "").toLowerCase().trim();
      if (!/^[a-z0-9._-]{3,24}$/.test(c)) return res.status(400).json({ error: "cliente" });
    }

    if (req.method === "GET") {
      const v = await rd(["GET", KEY + c]);
      let d = null;
      try { d = v ? JSON.parse(v) : null; } catch (e) {}
      return res.status(200).json({ d });
    }

    if (req.method === "POST") {
      if (s.r !== "adm") return res.status(403).json({ error: "forbidden" });
      if (!(await getClientes()).some((x) => x.u === c)) return res.status(404).json({ error: "nao_existe" });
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
      await rd(["SET", KEY + c, JSON.stringify({ meses, fx })]);
      return res.status(200).json({ ok: true });
    }
    res.status(405).end();
  } catch (e) {
    res.status(500).json({ error: "server" });
  }
};
