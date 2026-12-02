const { rd, ok, body, verify, over } = require("../lib/util");

const SYS = "Você é o agente de IA do Indicador+, painel de análise de balanço do Grupo Norte Alimentos S.A. (distribuidora de alimentos, bebidas e limpeza, Lucro Presumido). Fale com o empresário em português do Brasil, em linguagem simples, sem jargão desnecessário, de forma direta e curta (até 180 palavras, salvo se pedirem mais). Use SOMENTE os números do painel abaixo; se a informação não estiver lá, diga que não tem esse dado. Explique o que cada indicador significa, aponte causas prováveis e sugira ações práticas, como cobrar mais rápido, girar estoque e renegociar prazos antes de tomar crédito caro. Não prometa resultados e não dê parecer jurídico ou tributário definitivo: recomende conversar com o contador nas decisões importantes. Texto puro, sem markdown.";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const t = verify(req);
  if (!t) return res.status(401).json({ error: "invalid" });
  if (req.method !== "POST") return res.status(405).end();
  const key = process.env.ANTHROPIC_API_KEY;
  const gk = process.env.GEMINI_API_KEY;
  if (!key && !gk) return res.status(501).json({ error: "sem-chave" });
  try {
    if (ok() && (await over("ind:ia:" + (t.u || "adm"), 40, 3600))) return res.status(429).json({ error: "rate" });
    const b = body(req);
    const q = String(b.q || "").slice(0, 500);
    const ctx = String(b.ctx || "").slice(0, 7000);
    if (!q.trim()) return res.status(400).json({ error: "invalid" });
    const msgs = [];
    for (const m of Array.isArray(b.h) ? b.h.slice(-6) : []) {
      const role = m && m.f === "bot" ? "assistant" : "user";
      const content = String((m && m.t) || "").slice(0, 1500);
      if (!content || (!msgs.length && role !== "user")) continue;
      if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += "\n" + content;
      else msgs.push({ role, content });
    }
    if (msgs.length && msgs[msgs.length - 1].role === "user") msgs[msgs.length - 1].content += "\n" + q;
    else msgs.push({ role: "user", content: q });
    const sys = SYS + "\n\nDADOS ATUAIS DO PAINEL:\n" + ctx;
    let text = "";
    if (key) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens: 700, system: sys, messages: msgs }),
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) return res.status(502).json({ error: "ia" });
      const j = await r.json();
      text = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
    } else {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + (process.env.GEMINI_MODEL || "gemini-flash-latest") + ":generateContent", {
        method: "POST",
        headers: { "x-goog-api-key": gk, "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sys }] },
          contents: msgs.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
          generationConfig: { maxOutputTokens: 1200 },
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) return res.status(502).json({ error: "ia" });
      const j = await r.json();
      const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
      text = parts.map((p) => p.text || "").join("\n").trim();
    }
    if (!text) return res.status(502).json({ error: "ia" });
    return res.status(200).json({ text });
  } catch (e) {
    return res.status(500).json({ error: "server" });
  }
};
