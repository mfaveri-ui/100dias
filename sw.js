// Funciona offline: guarda o app no celular e usa a cópia guardada sem internet.
// Também recebe os avisos diários e monta o texto com o que ainda falta no dia.
const VERSION = "v12-2026-12-02";
const APP = "app-" + VERSION;
const FONTS = "fonts-v1";
const FILES = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== APP && k !== FONTS).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.open(FONTS).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })));
    return;
  }
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => {
      caches.open(APP).then(c => c.put("index.html", r.clone()));
      return r;
    }).catch(() => caches.match("index.html")));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});

// ---------- avisos ----------
function loadState() {
  return new Promise(res => {
    try {
      const rq = indexedDB.open("cem-dias", 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore("kv");
      rq.onsuccess = () => {
        try {
          const db = rq.result, g = db.transaction("kv").objectStore("kv").get("S");
          g.onsuccess = () => { res(g.result || null); db.close(); };
          g.onerror = () => { res(null); db.close(); };
        } catch (e) { res(null); }
      };
      rq.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
function brNow() {
  // horário de Brasília (UTC-3, sem horário de verão)
  const d = new Date(Date.now() - 3 * 3600e3);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay() };
}
function parseYmd(s) { const p = (s || "").split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
function ctx(S) {
  const t = brNow(), today = Date.UTC(t.y, t.mo, t.d);
  const n = Math.round((today - parseYmd(S.startDate)) / 864e5) + 1;
  const s75 = S.c75 && S.c75.start ? Math.max(1, Math.round((parseYmd(S.c75.start) - parseYmd(S.startDate)) / 864e5) + 1) : 1;
  const d = (S.days || {})[n] || {};
  return { n, dow: t.dow, we: t.dow === 0 || t.dow === 6, s75, d, c: d.c || {}, v: d.v || {} };
}
function allHabits(S) { const H = S.habits || {}; let r = []; Object.keys(H).forEach(k => { r = r.concat(H[k] || []); }); return r; }
function findH(S, id) { return allHabits(S).filter(h => h.id === id)[0]; }
function tgt(h, C) {
  if (h.prevT && C.n <= h.prevT.u) return (C.we && h.prevT.tw) ? +h.prevT.tw : +h.prevT.t;
  if (h.tdow && C.n >= (h.tdowFrom || 1) && h.tdow[C.dow] != null && h.tdow[C.dow] !== "") return +h.tdow[C.dow];
  return (C.we && h.targetWeekend) ? +h.targetWeekend : +h.target;
}
function active(h, C) {
  if (h.from75 && C.n < C.s75) return false;
  if (h.fromN && C.n < h.fromN) return false;
  if (h.untilN != null && C.n > h.untilN) return false;
  if (h.dows && C.n >= (h.dowsFrom || 1) && h.dows.indexOf(C.dow) < 0) return false;
  return true;
}
function pending(h, C) {
  if (!h || !active(h, C) || h.type === "money") return false;
  const v = C.v[h.id];
  if (h.type === "check") return !C.c[h.id];
  if (h.type === "limit") return v === undefined || v === "" || v === null;
  const t = tgt(h, C);
  return (+(v || 0)) < (t || 1);
}
function fail75(h, C) {
  if (!h.h75 || !active(h, C) || h.type === "money") return false;
  if (h.type === "num" && h.min75 != null && h.min75 !== "") {
    const m = (C.we && h.min75w != null && h.min75w !== "") ? +h.min75w : +h.min75;
    const v = C.v[h.id];
    return !(v != null && v !== "" && +v >= m);
  }
  return pending(h, C);
}
function short(label) { return String(label || "").split(":")[0].split("(")[0].trim(); }
const TREINO = { 2: ["🏃 Treino: corrida de qualidade", "40–45 min. Aquecimento de 10 min antes dos tiros. Ainda escuro: colete refletivo e lanterna."],
  4: ["💪 Treino: força + corrida leve", "45–50 min: circuito de força e 10–15 min de corrida leve no fim."],
  0: ["🏃 Treino: longão", "60–75 min em ritmo de conversa. Água antes e depois."] };

// desafio 28 dias: dia do desafio (0 = fora) e banho gelado do dia
const FRIO28 = { 2: "30 s", 9: "1 min", 13: "1 min", 16: "3 min", 18: "3 min", 20: "3 min", 22: "3 min", 23: "3 min", 24: "3 min", 25: "3 min", 26: "3 min", 27: "3 min", 28: "3 min" };
function k28(S) {
  if (!S.d28 || !S.d28.start) return 0;
  const t = brNow(), k = Math.round((Date.UTC(t.y, t.mo, t.d) - parseYmd(S.d28.start)) / 864e5) + 1;
  return k >= 1 && k <= 28 ? k : 0;
}
function frio28(S) { const k = k28(S); return k && FRIO28[k] ? " Desafio 28: termine o banho com " + FRIO28[k] + " de água fria." : ""; }
function agua28(S) { const p = +(S.d28 && S.d28.peso); return p > 0 ? String(Math.round(p * 40 / 100) / 10).replace(".", ",") + " L" : "3,8 L"; }

function compose(slot, S) {
  const app = "Toque para abrir o app.";
  if (!S || !S.startDate) {
    const G = { acordar: ["⏰ Bom dia", "Luz forte, água e 5 min de movimento."], fechar: ["🔥 Fechar o dia", "Registre o que falta no app."] };
    const g = G[slot] || ["100 dias", "Hora de mais uma etapa da rotina."];
    return { title: g[0], body: g[1] + " " + app };
  }
  const C = ctx(S), H = id => findH(S, id), P = id => pending(H(id), C);
  if (C.n < 1) return { title: "O desafio ainda não começou", body: "Ajuste a data de início em Mais → Ajustes." };
  switch (slot) {
    case "acordar":
      return { title: "⏰ Dia " + C.n + ". Ativação" + (k28(S) ? " · desafio 28: dia " + k28(S) : ""), body: "Luz mais forte da casa, copo d'água, Alpha GPC + tirosina + L-teanina e 5 min de movimento. " + (k28(S) >= 4 ? "Dispense este aviso e vire o celular: 30 min sem tela, até 03h00." : "Celular longe.") + " Comece a estudar até 02h45." };
    case "revleve":
      return P("engrenar")
        ? { title: "🧠 Revisão leve: 15 min", body: k28(S) >= 4 ? "Caderno de Erros ou flashcards no papel. Celular só depois das 03h00; marque no app depois." : "Flashcards ou Caderno de Erros. Comece até 02h45 e marque no app." }
        : { title: "✓ Já começou a estudar", body: "Siga para o estudo principal às 02h55." };
    case "estudo":
      return { title: "📚 Estudo principal até 05h30", body: (k28(S) >= 16 ? "Antes de abrir o material: 10 ciclos de respiração (4 · 4 · 6). " : "") + (P("engrenar") ? "Comece pela tarefa que você deixou definida ontem. " : "") + "Pausa de 5 min a cada 50–60 min." };
    case "treino": {
      if (!P("treino")) return { title: "✓ Treino já marcado", body: "Banho, refeição e bom dia de trabalho." };
      const t = TREINO[C.dow] || ["🏃 Treino do dia", "Marque no app ao terminar."];
      return { title: t[0], body: t[1] + " Dia apertado: corte o treino, nunca o sono." };
    }
    case "questoes": {
      const qp = C.d.qp || [], qr = C.d.qr || {}, mats = S.qmat || [];
      const nm = id => { const m = mats.filter(x => x.id === id)[0]; return m ? String(m.name).split(" (")[0].split(" e ")[0] : id; };
      const tot = qp.reduce((a, x) => a + (+x.q || 0), 0) || tgt(H("quest") || {}, C) || 30;
      const feitas = Object.keys(qr).reduce((a, k) => a + (+(qr[k].q || 0)), 0);
      const pre = C.dow === 6 ? "Estudo extra: bateria de questões. " : "Estudo extra: questões, lei seca ou flashcards. ";
      if (feitas >= tot) return { title: "✓ Questões do dia feitas", body: pre + feitas + " questões registradas." };
      const lista = qp.length ? qp.map(x => nm(x.s) + " " + x.q).join(" · ") : "Abra o app para ver o roteiro do dia.";
      return { title: "🎯 " + (feitas ? "Faltam " + (tot - feitas) + " questões" : tot + " questões de hoje"), body: pre + lista };
    }
    case "banho":
      return { title: "🚿 Banho, refeição e deslocamento", body: (S.foodOpt === "B" ? "Lanche: fruta + iogurte natural ou castanhas." : "Primeira refeição: ovos, fruta, pão integral ou tapioca.") + " Leve a garrafa de água." + frio28(S) };
    case "familia":
      return { title: "👨‍👩‍👦 Família e descanso", body: "Banho, refeição e tempo com a família. Água por perto." + frio28(S) };
    case "moinho":
      return { title: "🏭 Moinho", body: "Garrafa de água por perto. Café só até o almoço." + (P("treino") && (C.dow === 2 || C.dow === 4) ? " Treino de hoje ainda não marcado." : "") };
    case "moinho2":
      return { title: "🏭 Volta ao moinho", body: "Sem café a partir de agora. Água por perto." + (P("supl") ? " Tomou ômega-3, creatina, Q10 e vitamina D+K no almoço?" : "") };
    case "jantar":
      return { title: "🍽️ Família e jantar", body: "Jantar até 18h: proteína, fruta e pão integral, leve. Depois, magnésio." };
    case "agua":
      if (!P("agua")) return { title: "✓ Água do dia marcada", body: "Siga firme." };
      return { title: "💧 Água", body: "Meta: " + (k28(S) ? agua28(S) + " no dia (desafio 28)" : "2,5 a 3 L no dia") + ". Garrafa sempre por perto." };
    case "teanina":
      return { title: "💊 L-teanina", body: "Segunda cápsula do dia (12 h depois da primeira). Foco calmo para a tarde." };
    case "tirosina":
      return { title: "💊 Tirosina", body: "Agora, com o estômago vazio, 30 min antes do almoço." };
    case "almoco": {
      const tr = C.dow === 0 || C.dow === 2 || C.dow === 4;
      return { title: "🍽️ Almoço e suplementos", body: "Proteína, arroz, feijão e salada, sem exagero. Ômega-3, creatina, Q10 e vitamina D+K" + (tr ? "" : " + farinha de beterraba") + "." + (C.we ? "" : " Depois, 30 min de questões curtas ou flashcards.") + (k28(S) ? " Desafio 28: 10 min de leitura" + (k28(S) >= 18 ? ", 10 min de meditação" : "") + (tr ? "" : " e 15 min de caminhada") + "." : "") };
    }
    case "tarde":
      return C.dow === 6
        ? { title: "📝 Simulado ou bateria de questões", body: "14h às 17h. Matérias de maior peso, no estilo da banca." }
        : { title: "📚 Estudo da tarde", body: "Caderno de Erros, revisões D+7/D+30 ou discursiva. Depois, tempo livre sem culpa." };
    case "revisao":
      return { title: "📚 Caderno de Erros e véspera", body: "Magnésio. " + (P("erros") ? "30 min de Caderno de Erros, reincidências primeiro. " : "Caderno de Erros já marcado ✓ ") + (P("tarefa") ? "Depois, defina a 1ª tarefa de amanhã." : "") };
    case "semanal":
      return { title: "🗓️ Revisão da semana", body: "Magnésio. 15 min: horas, acertos por matéria e o que ajustar. Deixe a 1ª tarefa de segunda definida." };
    case "fechar": default: {
      const pend = allHabits(S).filter(h => pending(h, C));
      const k = k28(S), m28 = k ? ((S.d28.m || {})[k] || {}) : {}, p28 = k ? ["l", "a", "al", "h"].filter(id => m28[id] == null).length : 0;
      const t28 = p28 ? " · painel 28: " + p28 + (p28 === 1 ? " pilar" : " pilares") + " sem marcar" : "";
      if (pend.length) return { title: "🔥 Faltam " + pend.length + " itens para fechar o dia", body: pend.slice(0, 4).map(h => short(h.label)).join(" · ") + (pend.length > 4 ? "…" : "") + t28 };
      if (p28) return { title: "📋 Painel do desafio 28", body: "Marque ✓ ou ✗ em " + p28 + (p28 === 1 ? " pilar" : " pilares") + " do dia " + k + "." };
      return { title: "✓ Dia " + C.n + " vencido", body: "Tudo registrado. Telas desligadas e cama às 19h30." };
    }
  }
}
function show(slot) {
  return loadState().then(S => {
    const m = compose(slot, S);
    return self.registration.showNotification(m.title, {
      body: m.body, tag: "cem-" + slot, renotify: true,
      vibrate: [400, 150, 400, 150, 800], requireInteraction: slot === "acordar" || slot === "revleve" || slot === "estudo",
      icon: "icon-192.png", badge: "icon-192.png", data: { url: "./" }
    });
  });
}
self.addEventListener("push", e => {
  let slot = "fechar";
  try { const j = e.data ? e.data.json() : {}; if (j && j.s) slot = j.s; } catch (err) {}
  e.waitUntil(show(slot));
});
self.addEventListener("message", e => {
  if (e.data && e.data.type === "teste") e.waitUntil(show(e.data.s || "fechar"));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) { if ("focus" in c) return c.focus(); }
    return self.clients.openWindow("./");
  }));
});
