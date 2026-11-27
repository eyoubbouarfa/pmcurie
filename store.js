// Deux modes : « démo » (données sur ce téléphone) et « en ligne » (serveur Cloudflare).
import { CONFIG } from './config.js';

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const nowIso = () => new Date().toISOString();

function compterVote(v, reponses, moiId, membres = []) {
  const prenom = (id) => membres.find((m) => m.user_id === id)?.prenom || '';
  const nom = (id) => (id === moiId ? 'Toi' : prenom(id) || 'Un parent');
  // Un parent qui avait déjà voté ce choix sur WhatsApp n'est pas compté deux fois
  const importes = (i) => (v.votants_importes ? v.votants_importes[i] || [] : []);
  const nouveaux = (i) => reponses.filter((r) => r.choix.includes(i) && !importes(i).includes(prenom(r.user_id)));
  const comptes = v.options.map((_, i) => (v.comptes_importes ? v.comptes_importes[i] || 0 : 0) + nouveaux(i).length);
  const noms = v.options.map((_, i) => [...importes(i).map((n) => reponses.some((r) => r.user_id === moiId && r.choix.includes(i) && prenom(moiId) === n) ? 'Toi' : n), ...nouveaux(i).map((r) => nom(r.user_id))]);
  const mien = reponses.find((r) => r.user_id === moiId);
  const votants = new Set([...(v.votants_importes || []).flat(), ...reponses.filter((r) => r.choix.length).map((r) => prenom(r.user_id) || r.user_id)]).size;
  return { ...v, comptes, noms, votants, sans_comptes: !v.comptes_importes && reponses.length === 0 && !!v.resultat, mes_choix: mien ? mien.choix : [] };
}

/* ---------------------------------------------------------------- DÉMO */
class LocalStore {
  constructor() { this.key = 'pmcurie-demo-v2'; this.mode = 'demo'; this.listeners = new Set(); }
  async init() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(this.key)); } catch (e) { d = null; }
    if (!d) { d = await this._fromSeed(); this._save(d); }
    this.d = d;
  }
  async _fromSeed() {
    let SEED = { sujets: [], messages: [], votes: [], evenements: [], documents: [] };
    try { SEED = (await import('./seed.js')).SEED; } catch (e) { /* pas d'historique : démo vide */ }
    const d = { me: null, settings: { code_invitation: CONFIG.codeDemo, code_admin: CONFIG.codeAdminDemo },
      membres: [], sujets: [], messages: [], votes: [], reponses: [], documents: [], evenements: [] };
    SEED.sujets.forEach((s) => d.sujets.push({ ...s, cree: '2026-09-25T00:00' }));
    SEED.messages.forEach(([sujet, nom, cree, texte]) => d.messages.push({ id: uid(), sujet_id: sujet, auteur_nom: nom, auteur_id: null, texte, cree }));
    SEED.votes.forEach((v) => d.votes.push({ id: uid(), sujet_id: v.sujet, question: v.question, options: v.options, multiple: v.multiple,
      comptes_importes: v.comptes, votants_importes: v.votants || null, resultat: v.resultat || null, cloture: v.cloture, auteur_nom: v.auteur, cree: v.cree }));
    SEED.evenements.forEach((e) => d.evenements.push({ id: uid(), sujet_id: e.sujet, titre: e.titre, debut: e.debut, lieu: e.lieu, statut: e.statut, source: e.source }));
    SEED.documents.forEach((x) => d.documents.push({ id: uid(), sujet_id: x.sujet, famille: x.famille, titre: x.titre, version: x.version, type: x.type,
      nom_fichier: x.nom_fichier || null, mime: x.mime || null, url: x.url || null, texte: x.texte || '', auteur_nom: x.auteur || '', cree: '2026-10-16T10:43' }));
    // Membres fictifs pour la démo (enfants et enseignants inventés)
    const ex = (prenom, niveau, enseignant) => ({ prenom, niveau, enseignant, ecole: ['TPS', 'PS', 'MS', 'GS'].includes(niveau) ? 'Maternelle' : 'Élémentaire' });
    [['Emmanuelle', [ex('Jade', 'CE2', 'Mme A'), ex('Noé', 'MS', 'Mme B')]], ['Romain', [ex('Sofia', 'CE1', 'Mme C')]], ['Fanny', [ex('Rose', 'CP', 'Mme D'), ex('Tom', 'CM1', 'M. E')]],
     ['Clémentine', [ex('Lucas', 'CE2', 'Mme A')]], ['Rémy', [ex('Inès', 'CP', 'Mme D')]], ['Marion', [ex('Léna', 'GS', 'Mme F')]], ['Anne', [ex('Hugo', 'CM2', 'M. G')]],
     ['Louise', [ex('Mia', 'PS', 'Mme H')]], ['Baptiste', [ex('Paul', 'CE1', 'Mme C')]], ['Elsa', [ex('Églantine', 'MS', 'Mme B')]]].forEach(([p, enfants]) =>
      d.membres.push({ user_id: uid(), prenom: p, enfants, statut: 'valide', role: p === 'Emmanuelle' ? 'admin' : 'membre', cree: '2026-10-05T00:00' }));
    d.membres.push({ user_id: uid(), prenom: 'Camille', enfants: [ex('Léo', 'GS', 'Mme F'), ex('Zoé', 'CE1', 'Mme C')], statut: 'attente', role: 'membre', cree: nowIso() });
    return d;
  }
  _save(d = this.d) { localStorage.setItem(this.key, JSON.stringify(d)); this.listeners.forEach((f) => f()); }
  onChange(f) { this.listeners.add(f); }
  reset() { localStorage.removeItem(this.key); }

  async me() { return this.d.me; }
  async demanderAcces(code, prenom, enfants) {
    const c = code.trim().toUpperCase();
    let role = null;
    if (c === this.d.settings.code_admin) role = 'admin';
    else if (c === this.d.settings.code_invitation) role = 'membre';
    else throw new Error("Code d'invitation inconnu.");
    const m = { user_id: uid(), prenom, enfants, role, statut: role === 'admin' ? 'valide' : 'attente', cree: nowIso() };
    this.d.membres.push(m); this.d.me = m; this._save();
    return m;
  }
  async validerMoiDemo() { const m = this.d.membres.find((x) => x.user_id === this.d.me.user_id); m.statut = 'valide'; this.d.me = m; this._save(); }
  async membres() { return this.d.membres; }
  async majMesEnfants(enfants) { const m = this.d.membres.find((x) => x.user_id === this.d.me.user_id); m.enfants = enfants; this.d.me = m; this._save(); }
  async changerStatut(user_id, statut) { const m = this.d.membres.find((x) => x.user_id === user_id); if (m) m.statut = statut; this._save(); }
  async reglages() { return this.d.settings; }
  async changerReglages(p) { Object.assign(this.d.settings, p); this._save(); }

  async sujets() { return [...this.d.sujets].sort((a, b) => a.ordre - b.ordre); }
  async creerSujet(s) { const n = { id: uid(), ordre: this.d.sujets.length + 1, a_retenir: '', cree: nowIso(), ...s }; this.d.sujets.push(n); this._save(); return n; }
  async majSujet(id, p) { Object.assign(this.d.sujets.find((s) => s.id === id), p); this._save(); }
  async supprimerSujet(id) { for (const k of ['messages', 'votes', 'documents', 'evenements']) this.d[k] = this.d[k].filter((x) => x.sujet_id !== id); this.d.sujets = this.d.sujets.filter((s) => s.id !== id); this._save(); }

  async messages(sujet_id) { return this.d.messages.filter((m) => !sujet_id || m.sujet_id === sujet_id).sort((a, b) => a.cree.localeCompare(b.cree)); }
  async envoyer(sujet_id, texte) { const me = this.d.me; this.d.messages.push({ id: uid(), sujet_id, texte, auteur_nom: me.prenom, auteur_id: me.user_id, cree: nowIso() }); this._save(); }

  async votes(sujet_id) {
    return this.d.votes.filter((v) => !sujet_id || v.sujet_id === sujet_id).map((v) => compterVote(v, this.d.reponses.filter((r) => r.vote_id === v.id), this.d.me?.user_id, this.d.membres));
  }
  async creerVote(v) { this.d.votes.push({ id: uid(), cree: nowIso(), auteur_nom: this.d.me.prenom, comptes_importes: null, resultat: null, ...v }); this._save(); }
  async voter(vote_id, choix) {
    this.d.reponses = this.d.reponses.filter((r) => !(r.vote_id === vote_id && r.user_id === this.d.me.user_id));
    this.d.reponses.push({ vote_id, user_id: this.d.me.user_id, choix }); this._save();
  }

  async documents(sujet_id) { return this.d.documents.filter((x) => !sujet_id || x.sujet_id === sujet_id); }
  async contenuDocument(doc) { return doc.contenu || null; }
  async ajouterDocument(x) {
    const memes = this.d.documents.filter((d) => d.famille === x.famille);
    const n = { id: uid(), cree: nowIso(), auteur_nom: this.d.me.prenom, version: memes.length ? Math.max(...memes.map((m) => m.version)) + 1 : 1, ...x };
    this.d.documents.push(n);
    try { this._save(); } catch (e) { this.d.documents.pop(); throw new Error('Mémoire du téléphone pleine en mode démo.'); }
    return n;
  }
  async majDocument(id, p) { Object.assign(this.d.documents.find((x) => x.id === id), p); this._save(); }

  async evenements() { return [...this.d.evenements].sort((a, b) => a.debut.localeCompare(b.debut)); }
  async ajouterEvenement(e) { this.d.evenements.push({ id: uid(), statut: 'confirme', ...e }); this._save(); }
  async majEvenement(id, p) { Object.assign(this.d.evenements.find((e) => e.id === id), p); this._save(); }
  async supprimerEvenement(id) { this.d.evenements = this.d.evenements.filter((e) => e.id !== id); this._save(); }
}

/* ------------------------------------------------------------ EN LIGNE */
class ApiStore {
  constructor() { this.mode = 'enligne'; this.listeners = new Set(); this.base = CONFIG.serveur.replace(/\/+$/, ''); this.c = null; }
  get jeton() { try { return localStorage.getItem('pmcurie-jeton'); } catch (e) { return null; } }
  set jeton(v) { try { v ? localStorage.setItem('pmcurie-jeton', v) : localStorage.removeItem('pmcurie-jeton'); } catch (e) {} }

  async api(methode, chemin, corps) {
    const r = await fetch(this.base + chemin, { method: methode, headers: { 'content-type': 'application/json', ...(this.jeton ? { authorization: 'Bearer ' + this.jeton } : {}) },
      body: corps === undefined ? undefined : JSON.stringify(corps) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { this.jeton = null; this.c = null; }
    if (!r.ok) throw new Error(d.error || 'Le serveur ne répond pas. Réessaie dans un instant.');
    return d;
  }
  async init() {
    await this.rafraichir(false);
    this.retablirNotifications();
    setInterval(() => { if (document.visibilityState === 'visible') this.rafraichir(); }, 30000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.rafraichir(); });
    navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data === 'rafraichir') this.rafraichir(); });
  }
  async rafraichir(prevenir = true) {
    if (!this.jeton) { this.c = null; }
    else {
      try {
        const { moi } = await this.api('GET', '/moi');
        this.c = moi.statut === 'valide' ? await this.api('GET', '/tout') : { moi };
      } catch (e) { if (!this.c && this.jeton) throw e; }
    }
    const empreinte = JSON.stringify(this.c);
    if (prevenir && empreinte !== this._empreinte) this.listeners.forEach((f) => f());
    this._empreinte = empreinte;
  }
  async _apres(p) { const r = await p; this._empreinte = null; await this.rafraichir(); return r; }
  onChange(f) { this.listeners.add(f); }

  async me() { return this.c?.moi || null; }
  async demanderAcces(code, prenom, enfants) { const d = await this.api('POST', '/acces', { code, prenom, enfants }); this.jeton = d.jeton; await this.rafraichir(false); return d.moi; }
  async membres() { return this.c?.membres || []; }
  async majMesEnfants(enfants) { return this._apres(this.api('POST', '/moi/enfants', { enfants })); }
  async changerStatut(user_id, statut) { return this._apres(this.api('PATCH', '/membres/' + user_id, { statut })); }
  async reglages() { return this.c?.reglages || {}; }
  async changerReglages(p) { return this._apres(this.api('PATCH', '/reglages', p)); }

  async sujets() { return this.c?.sujets || []; }
  async creerSujet(s) { const r = await this.api('POST', '/sujets', s); await this.rafraichir(false); return { id: r.id }; }
  async majSujet(id, p) { return this._apres(this.api('PATCH', '/sujets/' + id, p)); }
  async supprimerSujet(id) { return this._apres(this.api('DELETE', '/sujets/' + id)); }

  async messages(sujet_id) { return (this.c?.messages || []).filter((m) => !sujet_id || m.sujet_id === sujet_id); }
  async envoyer(sujet_id, texte) { return this._apres(this.api('POST', '/messages', { sujet_id, texte })); }

  async votes(sujet_id) { return (this.c?.votes || []).filter((v) => !sujet_id || v.sujet_id === sujet_id).map((v) => compterVote(v, v.reponses || [], this.c.moi.user_id, this.c.membres || [])); }
  async creerVote(v) { return this._apres(this.api('POST', '/votes', v)); }
  async voter(vote_id, choix) { return this._apres(this.api('POST', `/votes/${vote_id}/voter`, { choix })); }

  async documents(sujet_id) { return (this.c?.documents || []).filter((x) => !sujet_id || x.sujet_id === sujet_id); }
  async contenuDocument(doc) { return (await this.api('GET', `/documents/${doc.id}/contenu`)).contenu; }
  async ajouterDocument(x) { return this._apres(this.api('POST', '/documents', x)); }
  async majDocument(id, p) { return this._apres(this.api('PATCH', '/documents/' + id, p)); }

  async evenements() { return this.c?.evenements || []; }
  async ajouterEvenement(e) { return this._apres(this.api('POST', '/evenements', e)); }
  async majEvenement(id, p) { return this._apres(this.api('PATCH', '/evenements/' + id, p)); }
  async supprimerEvenement(id) { return this._apres(this.api('DELETE', '/evenements/' + id)); }

  async importerHistorique(historique) { return this._apres(this.api('POST', '/import', historique)); }

  // Notifications
  async notificationsActives() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
    const reg = await navigator.serviceWorker.ready; return !!(await reg.pushManager.getSubscription()) && Notification.permission === 'granted';
  }
  async activerNotifications(test = true) {
    if (!('PushManager' in window)) throw new Error(/iphone|ipad/i.test(navigator.userAgent) ? "Sur iPhone, installe d'abord l'appli sur l'écran d'accueil, puis ouvre-la depuis l'icône." : 'Ce navigateur ne gère pas les notifications.');
    if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications refusées. Autorise-les dans les réglages du téléphone.');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { key } = await this.api('GET', '/cle');
      const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - key.length % 4) % 4)), (c) => c.charCodeAt(0));
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    }
    await this.api('POST', '/moi/abonnement', { abonnement: sub.toJSON(), test });
    localStorage.removeItem('notif-coupees'); localStorage.setItem('notif-envoyee', sub.endpoint);
  }
  // Si les notifications étaient autorisées mais que l'abonnement a été perdu (mise à jour, nettoyage), on le refait sans rien demander
  async retablirNotifications() {
    try {
      if (!this.jeton || !('PushManager' in window) || Notification.permission !== 'granted' || localStorage.getItem('notif-coupees')) return;
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub && localStorage.getItem('notif-envoyee') === sub.endpoint) return;
      await this.activerNotifications(false);
      const s2 = await reg.pushManager.getSubscription(); if (s2) localStorage.setItem('notif-envoyee', s2.endpoint);
    } catch (e) {}
  }
  async desactiverNotifications() {
    localStorage.setItem('notif-coupees', '1');
    const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
    await this.api('POST', '/moi/abonnement', { abonnement: null });
  }
}

export function blobVersDataUrl(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}

export async function creerStore() {
  const s = CONFIG.serveur ? new ApiStore() : new LocalStore();
  await s.init();
  return s;
}
