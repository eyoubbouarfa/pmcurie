// P. et M. Curie · serveur de l'appli des parents d'élèves (Cloudflare Worker + D1)
// Auteur : Eyoub Bouarfa
//
// Accès sur invitation : code d'invitation, puis validation par un délégué.
// Notifications Web Push (RFC 8291 et 8292) à chaque message, vote, document ou date.
// Effacement complet le 31 décembre 2027.
//
// Liaisons : base D1 nommée DB. Déclencheur : cron « 0 * * * * » (chaque heure).

const SUBJECT = "https://eyoubbouarfa.github.io/pmcurie/";
const FIN = Date.parse("2027-12-31T23:00:00Z");
// Les codes d'accès sont dans la base (Groupe > Réglages délégués), jamais dans ce fichier public.
const MORCEAU = 900000;                    // taille max d'un morceau de fichier (D1 : 2 Mo par ligne)
const FICHIER_MAX = 6 * 1024 * 1024;       // 4 Mo de fichier une fois encodé

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const concat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS", "Access-Control-Allow-Headers": "content-type,authorization" };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...CORS } });
const id = () => crypto.randomUUID();
const jeton = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
const maintenant = () => new Date().toISOString();
const txt = (v, n) => String(v ?? "").slice(0, n);
class Erreur extends Error { constructor(m, s = 400) { super(m); this.s = s; } }

/* ------------------------------------------------------------ tables */
let PRET = null;
function init(env) {
  if (!PRET) PRET = env.DB.batch([
    "CREATE TABLE IF NOT EXISTS conf(k TEXT PRIMARY KEY, v TEXT)",
    "CREATE TABLE IF NOT EXISTS membres(id TEXT PRIMARY KEY, jeton TEXT UNIQUE NOT NULL, prenom TEXT NOT NULL, enfants TEXT DEFAULT '[]', statut TEXT DEFAULT 'attente', role TEXT DEFAULT 'membre', cree TEXT, abonnement TEXT)",
    "CREATE TABLE IF NOT EXISTS sujets(id TEXT PRIMARY KEY, titre TEXT NOT NULL, illu TEXT, couleur TEXT, a_retenir TEXT DEFAULT '', ordre INTEGER DEFAULT 0, cree TEXT)",
    "CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, sujet_id TEXT, auteur_id TEXT, auteur_nom TEXT, texte TEXT, cree TEXT)",
    "CREATE TABLE IF NOT EXISTS votes(id TEXT PRIMARY KEY, sujet_id TEXT, question TEXT, options TEXT, multiple INTEGER, comptes_importes TEXT, resultat TEXT, cloture TEXT, auteur_nom TEXT, cree TEXT)",
    "CREATE TABLE IF NOT EXISTS reponses(vote_id TEXT, membre_id TEXT, choix TEXT, PRIMARY KEY(vote_id, membre_id))",
    "CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, sujet_id TEXT, famille TEXT, titre TEXT, version INTEGER, type TEXT, nom_fichier TEXT, mime TEXT, url TEXT, texte TEXT, auteur_nom TEXT, cree TEXT, morceaux INTEGER DEFAULT 0)",
    "CREATE TABLE IF NOT EXISTS morceaux(doc_id TEXT, n INTEGER, data TEXT, PRIMARY KEY(doc_id, n))",
    "CREATE TABLE IF NOT EXISTS evenements(id TEXT PRIMARY KEY, sujet_id TEXT, titre TEXT, debut TEXT, lieu TEXT, statut TEXT, source TEXT, cree TEXT)",
    "CREATE INDEX IF NOT EXISTS msg_sujet ON messages(sujet_id)",
  ].map((q) => env.DB.prepare(q))).then(async () => {
    // Migration : clé unique par message, pour importer plusieurs fois sans doublon
    try { await env.DB.prepare("ALTER TABLE messages ADD COLUMN cle TEXT").run(); } catch (e) {}
    try { await env.DB.prepare("ALTER TABLE votes ADD COLUMN votants_importes TEXT").run(); } catch (e) {}
    try { await env.DB.prepare("ALTER TABLE votes ADD COLUMN relance TEXT").run(); } catch (e) {}
    try { await env.DB.prepare("UPDATE membres SET statut='valide' WHERE statut='attente'").run(); } catch (e) {}
    await env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS msg_cle ON messages(cle)").run();
    try { await dedoublonner(env); } catch (e) {}
    if (env.CODE_PARENTS && env.CODE_DELEGUES) await env.DB.prepare("INSERT OR IGNORE INTO conf(k,v) VALUES('code_parents',?),('code_delegues',?)").bind(env.CODE_PARENTS, env.CODE_DELEGUES).run();
  }).catch((e) => { PRET = null; throw e; });
  return PRET;
}
// Fusionne les doublons (sujets, votes, dates, documents) créés par deux imports simultanés
async function dedoublonner(env) {
  const tous = async (q) => (await env.DB.prepare(q).all()).results;
  const st = [];
  const grouper = (l, cle) => { const g = {}; l.forEach((x) => (g[cle(x)] = g[cle(x)] || []).push(x)); return Object.values(g).filter((x) => x.length > 1); };
  for (const g of grouper(await tous("SELECT id, titre, cree FROM sujets ORDER BY cree"), (x) => x.titre)) {
    const [garde, ...autres] = g;
    for (const a of autres) {
      for (const t of ["messages", "votes", "documents", "evenements"]) st.push(env.DB.prepare(`UPDATE ${t} SET sujet_id=? WHERE sujet_id=?`).bind(garde.id, a.id));
      st.push(env.DB.prepare("DELETE FROM sujets WHERE id=?").bind(a.id));
    }
  }
  if (st.length) await env.DB.batch(st.splice(0));
  const reps = await tous("SELECT vote_id, COUNT(*) n FROM reponses GROUP BY vote_id");
  const nRep = (id) => reps.find((r) => r.vote_id === id)?.n || 0;
  for (const g of grouper(await tous("SELECT id, sujet_id, question, cree FROM votes ORDER BY cree"), (x) => x.sujet_id + "|" + x.question)) {
    g.sort((a, b) => nRep(b.id) - nRep(a.id));
    const [garde, ...autres] = g;
    for (const a of autres) st.push(env.DB.prepare("UPDATE OR IGNORE reponses SET vote_id=? WHERE vote_id=?").bind(garde.id, a.id),
      env.DB.prepare("DELETE FROM reponses WHERE vote_id=?").bind(a.id), env.DB.prepare("DELETE FROM votes WHERE id=?").bind(a.id));
  }
  for (const g of grouper(await tous("SELECT id, titre, debut FROM evenements ORDER BY cree"), (x) => x.titre + "|" + x.debut))
    for (const a of g.slice(1)) st.push(env.DB.prepare("DELETE FROM evenements WHERE id=?").bind(a.id));
  for (const g of grouper(await tous("SELECT id, famille, titre, version FROM documents ORDER BY cree"), (x) => x.famille + "|" + x.titre + "|" + x.version))
    for (const a of g.slice(1)) st.push(env.DB.prepare("DELETE FROM morceaux WHERE doc_id=?").bind(a.id), env.DB.prepare("DELETE FROM documents WHERE id=?").bind(a.id));
  for (let i = 0; i < st.length; i += 80) await env.DB.batch(st.slice(i, i + 80));
}
const conf = async (env, k) => (await env.DB.prepare("SELECT v FROM conf WHERE k=?").bind(k).first())?.v;

/* ------------------------------------------------------------ Web Push (repris de Nahar) */
let CLES = null;
async function cles(env) {
  if (CLES) return CLES;
  let v = await conf(env, "vapid");
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    await env.DB.prepare("INSERT OR IGNORE INTO conf(k,v) VALUES('vapid',?)").bind(JSON.stringify(await crypto.subtle.exportKey("jwk", kp.privateKey))).run();
    v = await conf(env, "vapid");
  }
  const jwk = JSON.parse(v);
  const priv = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return (CLES = { priv, pub: b64u(concat(new Uint8Array([4]), unb64u(jwk.x), unb64u(jwk.y))) });
}
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
async function chiffrer(sub, payload) {
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const ua = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: ua }, as.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(enc.encode(payload), new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asPub.length]), asPub, ct);
}
async function vapid(endpoint, k) {
  const h = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const p = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.priv, enc.encode(h + "." + p));
  return `vapid t=${h}.${p}.${b64u(sig)}, k=${k.pub}`;
}
async function pousser(env, sub, msg) {
  const k = await cles(env);
  return fetch(sub.endpoint, { method: "POST", body: await chiffrer(sub, JSON.stringify(msg)),
    headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: msg.silent ? "low" : "normal", Authorization: await vapid(sub.endpoint, k) } });
}
// Prévient les membres validés (sauf l'auteur), ou seulement les délégués
async function notifier(env, auteurId, msg, seulementDelegues = false) {
  const { results } = await env.DB.prepare(`SELECT id, abonnement FROM membres WHERE statut='valide' AND abonnement IS NOT NULL AND id != ? ${seulementDelegues ? "AND role='admin'" : ""}`).bind(auteurId || "").all();
  await Promise.all(results.map(async (m) => {
    try {
      const r = await pousser(env, JSON.parse(m.abonnement), msg);
      if (r.status === 404 || r.status === 410) await env.DB.prepare("UPDATE membres SET abonnement=NULL WHERE id=?").bind(m.id).run();
    } catch (e) {}
  }));
}
// Relance discrète : une seule fois, 24 h après le lancement ou 12 h avant la clôture, aux parents qui n'ont pas répondu
async function relancerVotes(env) {
  const now = Date.now();
  const { results } = await env.DB.prepare("SELECT * FROM votes WHERE relance IS NULL AND comptes_importes IS NULL").all();
  for (const v of results) {
    const ouvert = !v.cloture || Date.parse(v.cloture) > now;
    const age = now - Date.parse(v.cree), reste = v.cloture ? Date.parse(v.cloture) - now : Infinity;
    if (!ouvert || age > 7 * 864e5) { await env.DB.prepare("UPDATE votes SET relance=? WHERE id=?").bind(maintenant(), v.id).run(); continue; }
    if (age < 864e5 && reste > 432e5) continue;
    await env.DB.prepare("UPDATE votes SET relance=? WHERE id=?").bind(maintenant(), v.id).run();
    const { results: ms } = await env.DB.prepare("SELECT id, abonnement FROM membres WHERE statut='valide' AND abonnement IS NOT NULL AND id NOT IN (SELECT membre_id FROM reponses WHERE vote_id=?)").bind(v.id).all();
    const msg = { title: `Ton vote est attendu · ${await sujetTitre(env, v.sujet_id)}`, body: txt(v.question, 150), tag: "votes", url: "./#votes", silent: true };
    await Promise.all(ms.map(async (m) => { try { const r = await pousser(env, JSON.parse(m.abonnement), msg); if (r.status === 404 || r.status === 410) await env.DB.prepare("UPDATE membres SET abonnement=NULL WHERE id=?").bind(m.id).run(); } catch (e) {} }));
  }
}
const abonnementValide = (s) => s && typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1000 && s.keys && typeof s.keys.p256dh === "string" && typeof s.keys.auth === "string";

/* ------------------------------------------------------------ outils */
async function qui(env, req) {
  const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!t) return null;
  return env.DB.prepare("SELECT * FROM membres WHERE jeton=?").bind(t).first();
}
const public_ = (m) => m && ({ user_id: m.id, prenom: m.prenom, enfants: JSON.parse(m.enfants || "[]"), statut: m.statut, role: m.role, cree: m.cree });
function enfantsPropres(l) {
  if (!Array.isArray(l)) return "[]";
  return JSON.stringify(l.slice(0, 6).map((e) => ({ prenom: txt(e.prenom, 30), niveau: txt(e.niveau, 4), ecole: txt(e.ecole, 12), enseignant: txt(e.enseignant, 40) })));
}
async function sujetTitre(env, sid) { return (await env.DB.prepare("SELECT titre FROM sujets WHERE id=?").bind(sid).first())?.titre || "P. et M. Curie"; }
const lots = async (env, st) => { let n = 0; for (let i = 0; i < st.length; i += 80) for (const r of await env.DB.batch(st.slice(i, i + 80))) n += r?.meta?.changes || 0; return n; };
const empreinte = async (t) => [...new Uint8Array(await crypto.subtle.digest("SHA-1", enc.encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");
function stmtsDocument(env, d, auteurNom) {
  const docId = id(), contenu = d.contenu ? String(d.contenu) : "";
  if (contenu.length > FICHIER_MAX) throw new Erreur("Fichier trop lourd (4 Mo max).");
  const n = Math.ceil(contenu.length / MORCEAU);
  const st = [env.DB.prepare("INSERT INTO documents(id,sujet_id,famille,titre,version,type,nom_fichier,mime,url,texte,auteur_nom,cree,morceaux) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(docId, txt(d.sujet_id, 40), txt(d.famille, 80), txt(d.titre, 120), d.version | 0 || 1, txt(d.type, 12), d.nom_fichier ? txt(d.nom_fichier, 120) : null, d.mime ? txt(d.mime, 120) : null,
      d.url ? txt(d.url, 500) : null, txt(d.texte, 20000), txt(auteurNom, 40), d.cree || maintenant(), n)];
  for (let i = 0; i < n; i++) st.push(env.DB.prepare("INSERT INTO morceaux(doc_id,n,data) VALUES(?,?,?)").bind(docId, i, contenu.slice(i * MORCEAU, (i + 1) * MORCEAU)));
  return { docId, st };
}

/* ------------------------------------------------------------ routes */
async function router(req, env, ctx) {
  const url = new URL(req.url), p = url.pathname.replace(/\/+$/, "") || "/", M = req.method;
  if (Date.now() >= FIN) throw new Erreur("L'appli est fermée depuis le 31 décembre 2027.", 410);
  if (M === "GET" && p === "/") return json({ ok: true, service: "P. et M. Curie" });
  if (M === "GET" && p === "/cle") return json({ key: (await cles(env)).pub });
  const corps = M === "GET" || M === "DELETE" ? {} : await req.json().catch(() => ({}));

  // Demande d'accès
  if (M === "POST" && p === "/acces") {
    const code = txt(corps.code, 40).trim().toUpperCase(), prenom = txt(corps.prenom, 40).trim();
    if (!prenom) throw new Erreur("Prénom manquant.");
    const admin = code === (await conf(env, "code_delegues")), parent = code === (await conf(env, "code_parents"));
    if (!admin && !parent) throw new Erreur("Code d'invitation inconnu.");
    const m = { id: id(), jeton: jeton(), statut: "valide", role: admin ? "admin" : "membre" };
    await env.DB.prepare("INSERT INTO membres(id,jeton,prenom,enfants,statut,role,cree) VALUES(?,?,?,?,?,?,?)")
      .bind(m.id, m.jeton, prenom, enfantsPropres(corps.enfants), m.statut, m.role, maintenant()).run();
    if (!admin) ctx.waitUntil(notifier(env, m.id, { title: "Nouveau parent dans le groupe", body: `${prenom} a rejoint l'appli.`, tag: "acces", url: "./#groupe", silent: true }, true));
    return json({ jeton: m.jeton, moi: public_(await env.DB.prepare("SELECT * FROM membres WHERE id=?").bind(m.id).first()) });
  }

  const moi = await qui(env, req);
  if (!moi) throw new Erreur("Non connecté.", 401);
  if (M === "GET" && p === "/moi") return json({ moi: public_(moi) });
  if (moi.statut !== "valide") throw new Erreur("Accès en attente de validation.", 403);
  const admin = moi.role === "admin";
  const exigerAdmin = () => { if (!admin) throw new Erreur("Réservé aux délégués.", 403); };

  // Tout l'état en une fois (le groupe reste petit)
  if (M === "GET" && p === "/tout") {
    const q = (s) => env.DB.prepare(s).all().then((r) => r.results);
    const [sujets, messages, votes, reponses, documents, evenements, membres] = await Promise.all([
      q("SELECT * FROM sujets ORDER BY ordre"), q("SELECT * FROM messages ORDER BY cree"), q("SELECT * FROM votes ORDER BY cree"), q("SELECT * FROM reponses"),
      q("SELECT id,sujet_id,famille,titre,version,type,nom_fichier,mime,url,texte,auteur_nom,cree FROM documents ORDER BY cree"), q("SELECT * FROM evenements ORDER BY debut"),
      q(`SELECT * FROM membres ${admin ? "WHERE statut != 'refuse'" : "WHERE statut = 'valide'"} ORDER BY cree`)]);
    return json({
      moi: public_(moi), sujets, messages, evenements, documents,
      votes: votes.map((v) => ({ ...v, options: JSON.parse(v.options), multiple: !!v.multiple, comptes_importes: v.comptes_importes ? JSON.parse(v.comptes_importes) : null, votants_importes: v.votants_importes ? JSON.parse(v.votants_importes) : null,
        reponses: reponses.filter((r) => r.vote_id === v.id).map((r) => ({ user_id: r.membre_id, choix: JSON.parse(r.choix) })) })),
      membres: membres.map(public_),
      reglages: admin ? { code_invitation: await conf(env, "code_parents"), code_admin: await conf(env, "code_delegues") } : null,
    });
  }

  if (M === "POST" && p === "/messages") {
    const texte = txt(corps.texte, 4000).trim(); if (!texte) throw new Erreur("Message vide.");
    await env.DB.prepare("INSERT INTO messages(id,sujet_id,auteur_id,auteur_nom,texte,cree) VALUES(?,?,?,?,?,?)").bind(id(), txt(corps.sujet_id, 40), moi.id, moi.prenom, texte, maintenant()).run();
    ctx.waitUntil((async () => notifier(env, moi.id, { title: await sujetTitre(env, corps.sujet_id), body: `${moi.prenom} : ${texte.slice(0, 170)}`, tag: "s-" + corps.sujet_id, url: "./#sujet-" + corps.sujet_id }))());
    return json({ ok: true });
  }
  if (M === "POST" && p === "/sujets") {
    const n = (await env.DB.prepare("SELECT COUNT(*) n FROM sujets").first()).n;
    const sid = id();
    await env.DB.prepare("INSERT INTO sujets(id,titre,illu,couleur,a_retenir,ordre,cree) VALUES(?,?,?,?,?,?,?)").bind(sid, txt(corps.titre, 60), txt(corps.illu, 20), txt(corps.couleur, 20), "", n + 1, maintenant()).run();
    ctx.waitUntil(notifier(env, moi.id, { title: `Nouveau sujet · ${txt(corps.titre, 60)}`, body: `Ouvert par ${moi.prenom}`, tag: "s-" + sid, url: "./#sujet-" + sid }));
    return json({ id: sid });
  }
  let r;
  if (M === "PATCH" && (r = p.match(/^\/sujets\/([\w-]+)$/))) {
    exigerAdmin();
    const champs = ["titre", "illu", "couleur", "a_retenir"].filter((k) => k in corps);
    if (champs.length) await env.DB.prepare(`UPDATE sujets SET ${champs.map((k) => k + "=?").join(",")} WHERE id=?`).bind(...champs.map((k) => txt(corps[k], 2000)), r[1]).run();
    return json({ ok: true });
  }
  if (M === "POST" && p === "/votes") {
    const options = (Array.isArray(corps.options) ? corps.options : []).map((o) => txt(o, 80)).filter(Boolean).slice(0, 10);
    if (options.length < 2) throw new Erreur("Il faut au moins deux choix.");
    await env.DB.prepare("INSERT INTO votes(id,sujet_id,question,options,multiple,cloture,auteur_nom,cree) VALUES(?,?,?,?,?,?,?,?)")
      .bind(id(), txt(corps.sujet_id, 40), txt(corps.question, 160), JSON.stringify(options), corps.multiple ? 1 : 0, txt(corps.cloture, 40), moi.prenom, maintenant()).run();
    ctx.waitUntil(notifier(env, moi.id, { title: `Vote demandé · ${await sujetTitre(env, corps.sujet_id)}`, body: `${txt(corps.question, 140)} (lancé par ${moi.prenom}). Réponds dans l'onglet Votes.`, tag: "votes", url: "./#votes" }));
    return json({ ok: true });
  }
  if (M === "POST" && (r = p.match(/^\/votes\/([\w-]+)\/voter$/))) {
    const v = await env.DB.prepare("SELECT * FROM votes WHERE id=?").bind(r[1]).first();
    if (!v) throw new Erreur("Vote introuvable.", 404);
    if (Date.parse(v.cloture) < Date.now()) throw new Erreur("Ce vote est clos.");
    const n = JSON.parse(v.options).length;
    let choix = (Array.isArray(corps.choix) ? corps.choix : []).map((x) => x | 0).filter((x) => x >= 0 && x < n);
    if (!v.multiple) choix = choix.slice(0, 1);
    await env.DB.prepare("INSERT OR REPLACE INTO reponses(vote_id,membre_id,choix) VALUES(?,?,?)").bind(v.id, moi.id, JSON.stringify([...new Set(choix)])).run();
    return json({ ok: true });
  }
  if (M === "POST" && p === "/documents") {
    const fam = txt(corps.famille, 80);
    const max = (await env.DB.prepare("SELECT MAX(version) v FROM documents WHERE famille=?").bind(fam).first())?.v || 0;
    const { docId, st } = stmtsDocument(env, { ...corps, version: max + 1 }, moi.prenom);
    await lots(env, st);
    if (corps.type !== "a_rapatrier") ctx.waitUntil((async () => notifier(env, moi.id, { title: `Nouveau document · ${await sujetTitre(env, corps.sujet_id)}`, body: `${moi.prenom} a ajouté « ${txt(corps.titre, 100)} »`, tag: "d-" + corps.sujet_id, url: "./#sujet-" + corps.sujet_id }))());
    return json({ id: docId });
  }
  if (M === "GET" && (r = p.match(/^\/documents\/([\w-]+)\/contenu$/))) {
    const { results } = await env.DB.prepare("SELECT data FROM morceaux WHERE doc_id=? ORDER BY n").bind(r[1]).all();
    return json({ contenu: results.map((x) => x.data).join("") || null });
  }
  if (M === "PATCH" && (r = p.match(/^\/documents\/([\w-]+)$/))) {
    const champs = ["texte", "type", "titre"].filter((k) => k in corps);
    if (champs.length) await env.DB.prepare(`UPDATE documents SET ${champs.map((k) => k + "=?").join(",")} WHERE id=?`).bind(...champs.map((k) => txt(corps[k], 20000)), r[1]).run();
    return json({ ok: true });
  }
  if (M === "POST" && p === "/evenements") {
    await env.DB.prepare("INSERT INTO evenements(id,sujet_id,titre,debut,lieu,statut,source,cree) VALUES(?,?,?,?,?,?,?,?)")
      .bind(id(), txt(corps.sujet_id, 40), txt(corps.titre, 100), txt(corps.debut, 40), txt(corps.lieu, 100), corps.statut === "provisoire" ? "provisoire" : "confirme", txt(corps.source, 120), maintenant()).run();
    const quand = new Date(corps.debut).toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    ctx.waitUntil((async () => notifier(env, moi.id, { title: `Nouvelle date · ${await sujetTitre(env, corps.sujet_id)}`, body: `${txt(corps.titre, 100)}, ${quand}`, tag: "agenda", url: "./#agenda" }))());
    return json({ ok: true });
  }
  if (M === "PATCH" && (r = p.match(/^\/evenements\/([\w-]+)$/))) {
    const champs = ["statut", "titre", "debut", "lieu"].filter((k) => k in corps);
    if (champs.length) await env.DB.prepare(`UPDATE evenements SET ${champs.map((k) => k + "=?").join(",")} WHERE id=?`).bind(...champs.map((k) => txt(corps[k], 200)), r[1]).run();
    return json({ ok: true });
  }
  if (M === "DELETE" && (r = p.match(/^\/evenements\/([\w-]+)$/))) { await env.DB.prepare("DELETE FROM evenements WHERE id=?").bind(r[1]).run(); return json({ ok: true }); }

  if (M === "POST" && p === "/moi/enfants") { await env.DB.prepare("UPDATE membres SET enfants=? WHERE id=?").bind(enfantsPropres(corps.enfants), moi.id).run(); return json({ ok: true }); }
  if (M === "POST" && p === "/moi/abonnement") {
    if (corps.abonnement === null) await env.DB.prepare("UPDATE membres SET abonnement=NULL WHERE id=?").bind(moi.id).run();
    else {
      if (!abonnementValide(corps.abonnement)) throw new Erreur("Abonnement invalide.");
      const a = corps.abonnement;
      await env.DB.prepare("UPDATE membres SET abonnement=? WHERE id=?").bind(JSON.stringify({ endpoint: a.endpoint, keys: { p256dh: a.keys.p256dh, auth: a.keys.auth } }), moi.id).run();
      ctx.waitUntil(pousser(env, a, { title: "P. et M. Curie", body: "Les notifications fonctionnent.", tag: "test" }).catch(() => {}));
    }
    return json({ ok: true });
  }
  if (M === "PATCH" && (r = p.match(/^\/membres\/([\w-]+)$/))) {
    exigerAdmin();
    if (!["valide", "refuse"].includes(corps.statut)) throw new Erreur("Statut inconnu.");
    await env.DB.prepare("UPDATE membres SET statut=?, abonnement=CASE WHEN ?='refuse' THEN NULL ELSE abonnement END WHERE id=?").bind(corps.statut, corps.statut, r[1]).run();
    return json({ ok: true });
  }
  if (M === "PATCH" && p === "/reglages") {
    exigerAdmin();
    const st = [];
    if (corps.code_invitation) st.push(env.DB.prepare("UPDATE conf SET v=? WHERE k='code_parents'").bind(txt(corps.code_invitation, 40).toUpperCase()));
    if (corps.code_admin) st.push(env.DB.prepare("UPDATE conf SET v=? WHERE k='code_delegues'").bind(txt(corps.code_admin, 40).toUpperCase()));
    if (st.length) await env.DB.batch(st);
    return json({ ok: true });
  }

  // Import d'historique (vidéos ou export WhatsApp) : répétable, sans doublon
  if (M === "POST" && p === "/import") {
    exigerAdmin();
    if (!corps.suite) {
      // Verrou atomique : un seul chargement à la fois (un verrou de plus de 90 s est considéré comme abandonné)
      const pose = await env.DB.prepare("INSERT OR IGNORE INTO conf(k,v) VALUES('import_en_cours',?)").bind(maintenant()).run();
      if (!pose.meta?.changes) {
        const ancien = await conf(env, "import_en_cours");
        const repris = Date.now() - Date.parse(ancien) > 90000 && (await env.DB.prepare("UPDATE conf SET v=? WHERE k='import_en_cours' AND v=?").bind(maintenant(), ancien).run()).meta?.changes;
        if (!repris) return json({ attendre: true });
      }
    }
    const h = corps, st = [], ids = {}, titres = {};
    const existants = (await env.DB.prepare("SELECT id, titre FROM sujets").all()).results;
    let ordre = existants.length;
    for (const s of h.sujets || []) {
      titres[s.id] = s.titre;
      const deja = existants.find((x) => x.id === s.id || x.titre === s.titre);
      if (deja) { ids[s.id] = deja.id; continue; }
      ids[s.id] = id(); existants.push({ id: ids[s.id], titre: s.titre });
      st.push(env.DB.prepare("INSERT INTO sujets(id,titre,illu,couleur,a_retenir,ordre,cree) VALUES(?,?,?,?,?,?,?)").bind(ids[s.id], txt(s.titre, 60), s.illu || "bulle", s.couleur || "menthe", txt(s.a_retenir, 2000), s.ordre | 0 || ++ordre, maintenant()));
    }
    await lots(env, st.splice(0)); // sujets d'abord (non comptés comme messages)
    const iso = (d) => new Date(d).toISOString();
    for (const [s, nom, cree, texte, cle] of h.messages || []) {
      if (!ids[s] || !texte) continue;
      const k = cle || await empreinte(`${titres[s]}|${nom}|${iso(cree)}|${texte}`);
      st.push(env.DB.prepare("INSERT OR IGNORE INTO messages(id,sujet_id,auteur_id,auteur_nom,texte,cree,cle) VALUES(?,?,?,?,?,?,?)").bind(id(), ids[s], null, txt(nom, 40), txt(texte, 4000), iso(cree), k));
    }
    const nMessages = await lots(env, st.splice(0));
    const votesExistants = (await env.DB.prepare("SELECT id, sujet_id, question, comptes_importes, votants_importes, resultat FROM votes").all()).results;
    for (const v of h.votes || []) {
      if (!ids[v.sujet]) continue;
      const deja = votesExistants.find((x) => x.sujet_id === ids[v.sujet] && x.question === txt(v.question, 160));
      if (deja) {
        // Vote déjà là : on met à jour les chiffres venus de WhatsApp
        const change = deja.comptes_importes && v.comptes && (deja.comptes_importes !== JSON.stringify(v.comptes) || (deja.votants_importes || null) !== (v.votants ? JSON.stringify(v.votants) : null) || (deja.resultat || null) !== (v.resultat || null));
        if (change) st.push(env.DB.prepare("UPDATE votes SET comptes_importes=?, votants_importes=?, resultat=? WHERE id=?")
          .bind(JSON.stringify(v.comptes), v.votants ? JSON.stringify(v.votants) : null, v.resultat || null, deja.id));
        continue;
      }
      st.push(env.DB.prepare("INSERT INTO votes(id,sujet_id,question,options,multiple,comptes_importes,votants_importes,resultat,cloture,auteur_nom,cree) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
        .bind(id(), ids[v.sujet], txt(v.question, 160), JSON.stringify(v.options), v.multiple ? 1 : 0, v.comptes ? JSON.stringify(v.comptes) : null, v.votants ? JSON.stringify(v.votants) : null, v.resultat || null, iso(v.cloture), txt(v.auteur, 40), iso(v.cree)));
    }
    const evtsExistants = (await env.DB.prepare("SELECT titre, debut FROM evenements").all()).results;
    for (const e of h.evenements || []) {
      if (!ids[e.sujet] || evtsExistants.some((x) => x.titre === txt(e.titre, 100) && x.debut === iso(e.debut))) continue;
      st.push(env.DB.prepare("INSERT INTO evenements(id,sujet_id,titre,debut,lieu,statut,source,cree) VALUES(?,?,?,?,?,?,?,?)")
        .bind(id(), ids[e.sujet], txt(e.titre, 100), iso(e.debut), txt(e.lieu, 100), e.statut, txt(e.source, 120), maintenant()));
    }
    const nAutres = await lots(env, st);
    await env.DB.batch([env.DB.prepare("INSERT OR REPLACE INTO conf(k,v) VALUES('historique',?)").bind(maintenant()), env.DB.prepare("DELETE FROM conf WHERE k='import_en_cours'")]);
    return json({ ok: true, ids, messages: nMessages, autres: nAutres });
  }
  // Un document importé (auteur d'origine conservé, sans notification, ignoré s'il existe déjà)
  if (M === "POST" && p === "/import/document") {
    exigerAdmin();
    const fam = txt(corps.famille, 80);
    if (await env.DB.prepare("SELECT 1 FROM documents WHERE famille=? AND titre=?").bind(fam, txt(corps.titre, 120)).first()) return json({ ok: true, deja: true });
    const max = (await env.DB.prepare("SELECT MAX(version) v FROM documents WHERE famille=?").bind(fam).first())?.v || 0;
    const { st } = stmtsDocument(env, { ...corps, version: max + 1, cree: corps.cree || maintenant() }, corps.auteur || "");
    await lots(env, st);
    return json({ ok: true, deja: false });
  }
  // Supprimer un sujet (délégués), avec ses messages, votes, documents et dates
  if (M === "DELETE" && (r = p.match(/^\/sujets\/([\w-]+)$/))) {
    exigerAdmin();
    const sid = r[1];
    await env.DB.batch([
      env.DB.prepare("DELETE FROM reponses WHERE vote_id IN (SELECT id FROM votes WHERE sujet_id=?)").bind(sid),
      env.DB.prepare("DELETE FROM morceaux WHERE doc_id IN (SELECT id FROM documents WHERE sujet_id=?)").bind(sid),
      ...["votes", "documents", "messages", "evenements"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE sujet_id=?`).bind(sid)),
      env.DB.prepare("DELETE FROM sujets WHERE id=?").bind(sid)]);
    return json({ ok: true });
  }
  throw new Erreur("Introuvable.", 404);
}

async function effacer(env) {
  if (Date.now() < FIN) return;
  await env.DB.batch(["morceaux", "documents", "reponses", "votes", "messages", "evenements", "sujets", "membres"].map((t) => env.DB.prepare("DELETE FROM " + t)));
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    try { await init(env); return await router(req, env, ctx); }
    catch (e) { return json({ error: e instanceof Erreur ? e.message : "Erreur du serveur : " + (e && e.message || e) }, e.s || 500); }
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(init(env).then(() => effacer(env)).then(() => relancerVotes(env)).catch(() => {})); },
};
