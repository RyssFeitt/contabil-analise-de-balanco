const crypto = require("crypto");
const sign = (d, k) => crypto.createHmac("sha256", k).update(d).digest("base64url");
const h = (v) => crypto.createHash("sha256").update(String(v)).digest();
const eq = (a, b) => crypto.timingSafeEqual(h(a), h(b));

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function rd(cmd) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: "Bearer " + TOK, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  if (!r.ok) throw new Error("redis " + r.status);
  return (await r.json()).result;
}

async function getClientes() {
  const v = await rd(["GET", "ind:clientes"]);
  try { return v ? JSON.parse(v) : []; } catch (e) { return []; }
}
const setClientes = (l) => rd(["SET", "ind:clientes", JSON.stringify(l)]);

const scrypt = (p, salt) =>
  new Promise((ok, no) => crypto.scrypt(String(p), salt, 32, (e, k) => (e ? no(e) : ok(k.toString("hex")))));

const token = (payload, key) => {
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return p + "." + sign(p, key);
};

// Valida o token. Para empresário, confere no banco se o acesso ainda existe e está liberado.
async function session(req) {
  const key = process.env.SESSION_SECRET;
  const [p, sg] = String(req.headers.authorization || "").replace("Bearer ", "").split(".");
  if (!key || !p || !sg || !eq(sg, sign(p, key))) return null;
  let d;
  try { d = JSON.parse(Buffer.from(p, "base64url").toString()); } catch (e) { return null; }
  if (!(d.exp > Date.now())) return null;
  if (d.r === "adm") return d;
  if (d.r === "emp") {
    const c = (await getClientes()).find((x) => x.u === d.u);
    return c && c.on ? { ...d, n: c.n } : null;
  }
  return null;
}

module.exports = { eq, sign, rd, getClientes, setClientes, scrypt, token, session, ready: () => !!(URL_ && TOK && process.env.SESSION_SECRET) };
