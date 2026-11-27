import { creerStore, blobVersDataUrl } from './store.js';
import { CONFIG } from './config.js';
import { COULEURS, ILLU_CLES, illu, esc, jour, heure, jourLong, quand, detecterDates } from './util.js';
import { lireExport, classer, cleMessage, ouvrirZip, SUJET_DIVERS } from './whatsapp.js';

const $app = document.getElementById('app');
let store, me;
const etat = { vueMembres: 'parent', onglet: 'discussion', filtreDocs: 'tous', recherche: '', suggestion: null };

/* ---------------------------------------------------------- icônes */
const I = {
  sujets: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  agenda: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  docs: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  groupe: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14a5 5 0 0 1 4.5 5"/>',
  retour: '<path d="M15 18l-6-6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>', envoyer: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  epingle: '<path d="M12 17v5M5 17h14l-2-4V4H7v9z"/>', vote: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
  lien: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  photo: '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l2-3h4l2 3"/>',
  loupe: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', etoile: '<path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z"/>',
  cadenas: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', crayon: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  telecharger: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>', fermer: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const ico = (k, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;

/* ---------------------------------------------------------- démarrage */
async function demarrer() {
  try {
    store = await creerStore();
  } catch (e) {
    $app.innerHTML = `<div class="page centre"><h1>Connexion impossible</h1><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Réessayer</button></div>`;
    return;
  }
  store.onChange(() => {
    // Ne jamais effacer ce que la personne est en train de saisir
    if (document.getElementById('f-acces')) return;
    const a = document.activeElement;
    if (document.querySelector('.modale') || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.value)) { etat.aRendre = true; return; }
    rendre();
  });
  document.addEventListener('focusout', () => setTimeout(() => {
    const a = document.activeElement;
    if (etat.aRendre && !document.querySelector('.modale') && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { etat.aRendre = false; rendre(); }
  }, 300));
  window.addEventListener('hashchange', () => { etat.onglet = 'discussion'; rendre(); });
  rendre();
}

function finAtteinte() { return new Date() >= new Date(CONFIG.finAppli + 'T23:59:59'); }

let dernierEcran = null;
const positions = {};
async function rendre() {
  // Chaque écran garde sa position : rafraîchissement des données, ou retour depuis un sujet
  const ecranAvant = dernierEcran, defil = window.scrollY;
  if (ecranAvant) positions[ecranAvant] = defil;
  dernierEcran = location.hash || '#accueil';
  try { await rendreEcran(); } finally {
    const cible = ecranAvant === dernierEcran ? defil : (dernierEcran.startsWith('#sujet-') ? null : positions[dernierEcran]);
    if (cible) requestAnimationFrame(() => window.scrollTo(0, cible));
  }
}
async function rendreEcran() {
  me = await store.me();
  if (finAtteinte()) return ecranFin();
  if (!me) return ecranAcces();
  if (me.statut === 'attente') return ecranAttente();
  if (me.statut === 'refuse') return ecranRefus();
  const h = (location.hash || '#accueil').slice(1);
  document.body.dataset.page = h.startsWith('sujet-') ? 'sujet' : h;
  if (h === 'accueil') return pageAccueil();
  if (h === 'import-wa') return recevoirPartage();
  if (h.startsWith('sujet-')) return pageSujet(h.slice(6));
  etat.aVoter = (await store.votes()).filter((v) => new Date(v.cloture) > new Date() && !v.mes_choix.length).length;
  const pages = { sujets: pageSujets, votes: pageVotes, agenda: pageAgenda, docs: pageDocs, groupe: pageGroupe };
  await (pages[h] || pageSujets)();
}

const nav = (actif) => `<nav class="nav">
  ${[['sujets', 'Sujets'], ['votes', 'Votes'], ['agenda', 'Agenda'], ['docs', 'Documents'], ['groupe', 'Groupe']].map(([k, l]) =>
    `<a href="#${k}" class="${actif === k ? 'actif' : ''}">${ico(k === 'votes' ? 'vote' : k)}<span>${l}</span>${k === 'votes' && etat.aVoter ? `<b class="nav-pastille" aria-label="${etat.aVoter} vote${etat.aVoter > 1 ? 's' : ''} à faire">${etat.aVoter}</b>` : ''}</a>`).join('')}
</nav>`;
const bandeauDemo = () => store.mode === 'demo' ? `<div class="demo">Mode démo : les données restent sur ce téléphone</div>` : '';

/* ---------------------------------------------------------- accès */
function ecranAcces() {
  $app.innerHTML = `<div class="acces">
    <div class="acces-illu"><img src="icons/ecole.jpg" alt="La cour de l'école Pierre et Marie Curie, en dessin"></div>
    <div class="pad">
      <h1 class="marque">${esc(CONFIG.nomEcole)}</h1>
      <p class="sous">Le groupe des parents d'élèves, maternelle et élémentaire</p>
      <form id="f-acces" class="pile" novalidate>
        <label>Code d'invitation<input name="code" required autocomplete="off" autocapitalize="characters" class="code" placeholder="Reçu dans le message du groupe"></label>
        <label>Ton prénom<input name="prenom" required maxlength="40" placeholder="Prénom"></label>
        <fieldset class="pile"><legend>Tes enfants à l'école</legend><div id="enfants" class="pile"></div>
          <button type="button" class="lien-btn" id="add-enfant">+ Ajouter un autre enfant</button></fieldset>
        <p class="erreur" id="err"></p>
        <button class="btn">Demander l'accès</button>
      </form>
      <div class="note">${ico('cadenas', 20)}<span>Accès réservé aux parents qui ont le code. Tout est effacé le 31 décembre 2027.</span></div>
      ${store.mode === 'demo' ? `<p class="petit">Démo : code <b>${esc(CONFIG.codeDemo)}</b> (parent) ou <b>${esc(CONFIG.codeAdminDemo)}</b>.</p>` : ''}
    </div></div>`;
  document.getElementById('f-acces').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target), err = document.getElementById('err'), bouton = ev.target.querySelector('button.btn');
    const enfants = lireEnfants(ev.target);
    const manque = [!f.get('code').trim() && "le code d'invitation", !f.get('prenom').trim() && 'ton prénom',
      enfants.some((e) => !e.prenom || !e.niveau || !e.enseignant) && "le prénom, le niveau et la maîtresse ou le maître de chaque enfant"].filter(Boolean);
    if (manque.length) { err.textContent = 'Il manque ' + manque.join(', ') + '.'; err.scrollIntoView({ block: 'center' }); return; }
    bouton.disabled = true; bouton.textContent = 'Connexion…'; err.textContent = '';
    try { await store.demanderAcces(f.get('code'), f.get('prenom').trim(), enfants); rendre(); }
    catch (e) { err.textContent = e.message === 'Failed to fetch' ? 'Le serveur ne répond pas. Vérifie ta connexion et réessaie.' : e.message; err.scrollIntoView({ block: 'center' }); bouton.disabled = false; bouton.textContent = "Demander l'accès"; }
  };
  brancherEnfants([{}]);
}

/* ---------------------------------------------------------- enfants */
const NIVEAUX = { 'Maternelle': ['TPS', 'PS', 'MS', 'GS'], 'Élémentaire': ['CP', 'CE1', 'CE2', 'CM1', 'CM2'] };
const ecoleDe = (niveau) => (NIVEAUX['Maternelle'].includes(niveau) ? 'Maternelle' : 'Élémentaire');
const listeEnfants = (m) => (Array.isArray(m.enfants) ? m.enfants : []);
const resumeEnfant = (e) => [e.prenom, e.niveau, e.enseignant].filter(Boolean).join(' · ');

function blocEnfant(e = {}, n = 1, enseignants = []) {
  return `<div class="enfant carte pile">
    <div class="rangee"><b class="flex1">Enfant ${n}</b>${n > 1 ? '<button type="button" class="lien-btn rouge" data-suppr-enfant>Retirer</button>' : ''}</div>
    <label>Prénom<input name="e_prenom" required maxlength="30" value="${esc(e.prenom || '')}"></label>
    <label>Niveau<select name="e_niveau" required><option value="">Choisir</option>${Object.entries(NIVEAUX).map(([ecole, l]) =>
      `<optgroup label="${ecole}">${l.map((x) => `<option ${x === e.niveau ? 'selected' : ''}>${x}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <label>Maîtresse ou maître<input name="e_enseignant" required maxlength="40" list="liste-enseignants" placeholder="Mme ou M. …" value="${esc(e.enseignant || '')}"></label>
  </div>`;
}
function brancherEnfants(enfants, enseignants = []) {
  const box = document.getElementById('enfants');
  const dessiner = (liste) => {
    box.innerHTML = liste.map((e, i) => blocEnfant(e, i + 1)).join('') +
      `<datalist id="liste-enseignants">${enseignants.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`;
    box.querySelectorAll('[data-suppr-enfant]').forEach((b, i) => b.onclick = () => { const l = lireEnfants(box); l.splice(i + 1, 1); dessiner(l); });
  };
  dessiner(enfants.length ? enfants : [{}]);
  document.getElementById('add-enfant').onclick = () => { const l = lireEnfants(box); if (l.length < 6) dessiner([...l, {}]); };
}
function lireEnfants(racine) {
  return [...racine.querySelectorAll('.enfant')].map((b) => {
    const niveau = b.querySelector('[name=e_niveau]').value;
    return { prenom: b.querySelector('[name=e_prenom]').value.trim(), niveau, ecole: niveau ? ecoleDe(niveau) : '', enseignant: b.querySelector('[name=e_enseignant]').value.trim() };
  });
}
async function modalMesEnfants() {
  const membres = await store.membres();
  const enseignants = [...new Set(membres.flatMap((m) => listeEnfants(m).map((e) => e.enseignant)).filter(Boolean))].sort();
  ouvrirModal(`<h2>Mes enfants</h2><form id="f-enfants" class="pile"><div id="enfants" class="pile"></div>
    <button type="button" class="lien-btn" id="add-enfant">+ Ajouter un autre enfant</button><button class="btn">Enregistrer</button></form>`);
  brancherEnfants(listeEnfants(me), enseignants);
  document.getElementById('f-enfants').onsubmit = async (ev) => { ev.preventDefault(); await store.majMesEnfants(lireEnfants(ev.target)); fermerModal(); toast('Enfants mis à jour.'); };
}
function ecranAttente() {
  $app.innerHTML = `<div class="page centre">${illu('groupe', 140, 112)}<h1>Demande envoyée</h1>
    <p>Ton accès est en cours d'ouverture. Touche « Vérifier » dans un instant.</p>
    <button class="btn secondaire" id="b-rafraichir">Vérifier</button>
    ${store.mode === 'demo' ? '<button class="btn" id="b-simuler">Démo : simuler la validation</button>' : ''}</div>`;
  document.getElementById('b-rafraichir').onclick = async () => { if (store.rafraichir) await store.rafraichir(false); rendre(); };
  const s = document.getElementById('b-simuler'); if (s) s.onclick = () => store.validerMoiDemo();
}
function ecranRefus() { $app.innerHTML = `<div class="page centre"><h1>Accès refusé</h1><p>Contacte un parent du groupe si c'est une erreur.</p></div>`; }
function ecranFin() { $app.innerHTML = `<div class="page centre">${illu('ecole', 140, 112)}<h1>Fin de l'appli</h1><p>Comme prévu, le groupe a fermé le 31 décembre 2027 et toutes les données ont été effacées.</p></div>`; }

/* ---------------------------------------------------------- sujets */
const vu = (id) => +(localStorage.getItem('vu-' + id) || 0);
const marquerVu = (id) => localStorage.setItem('vu-' + id, Date.now());

/* ------------------------------------------- partage depuis WhatsApp */
async function recevoirPartage() {
  history.replaceState(null, '', '#accueil');
  let fichiers = [];
  try {
    const c = await caches.open('pmcurie-partage');
    for (const req of await c.keys()) { const r = await c.match(req); const b = await r.blob(); fichiers.push(new File([b], decodeURIComponent(r.headers.get('x-nom') || 'discussion.txt'), { type: b.type })); await c.delete(req); }
  } catch (e) {}
  await pageAccueil();
  if (!fichiers.length) return;
  if (me.role !== 'admin') return ouvrirModal(`<h2>Import WhatsApp</h2><p>Tu n'as pas accès à l'import WhatsApp.</p>`);
  await lancerImportWA(fichiers);
}

/* -------------------------------------------------------- accueil */
async function pageAccueil() {
  const [sujets, msgs, votes, evts, docs] = await Promise.all([store.sujets(), store.messages(), store.votes(), store.evenements(), store.documents()]);
  const maintenant = new Date();
  const aVoter = votes.filter((v) => new Date(v.cloture) > maintenant && !v.mes_choix.length);
  const nonLus = msgs.filter((m) => new Date(m.cree).getTime() > vu(m.sujet_id) && m.auteur_id !== me.user_id).length;
  const derniere = +(localStorage.getItem('vu-accueil') || 0);
  const nouveauxDocs = docs.filter((d) => d.cree && new Date(d.cree).getTime() > derniere).length;
  const debutJour = new Date(); debutJour.setHours(0, 0, 0, 0);
  const prochains = agendaAvecVotes(evts, votes).filter((e) => new Date(e.debut) >= debutJour).sort((a, b) => a.debut.localeCompare(b.debut)).slice(0, 2);
  const heureJ = maintenant.getHours();
  const salut = heureJ < 18 ? 'Bonjour' : 'Bonsoir';
  const tuile = (href, icone, chiffre, libelle, fort) => `<a class="tuile ${fort ? 'forte' : ''}" href="${href}">${ico(icone, 22)}<b>${chiffre}</b><span>${libelle}</span></a>`;
  $app.innerHTML = `${bandeauDemo()}<div class="ecran accueil">
    <div class="accueil-illu"><img src="icons/ecole.jpg" alt="La cour de l'école Pierre et Marie Curie, en dessin">
      <div class="accueil-titre"><small>${esc(CONFIG.nomEcole)}</small><h1>${salut} ${esc(me.prenom)}</h1></div></div>
    <div class="pad pile">
      <div class="tuiles">
        ${tuile('#votes', 'vote', aVoter.length, aVoter.length > 1 ? 'votes à faire' : 'vote à faire', aVoter.length)}
        ${tuile('#sujets', 'sujets', nonLus, nonLus > 1 ? 'messages non lus' : 'message non lu', nonLus)}
        ${tuile('#docs', 'docs', nouveauxDocs, nouveauxDocs > 1 ? 'nouveaux documents' : 'nouveau document', nouveauxDocs)}
      </div>
      <h3 class="titre-groupe">À venir</h3>
      ${prochains.length ? prochains.map((e) => `<a class="carte prochain" href="#agenda"><span class="date-bloc"><b>${new Date(e.debut).getDate()}</b><small>${new Date(e.debut).toLocaleDateString('fr-FR', { month: 'short' })}</small></span>
        <span class="flex1"><b>${esc(e.titre)}</b><small class="bloc">${esc(jourLong(e.debut))}${e.statut === 'trancher' ? ' · <b class="txt-trancher">à trancher</b>' : ''}</small></span></a>`).join('') : '<p class="petit">Rien de prévu pour l\'instant.</p>'}
      <a class="btn" href="#sujets">Ouvrir les discussions</a>
      ${/^emmanuelle/i.test((me.prenom || '').trim()) && store.mode === 'enligne' ? `<div class="carte pile import-wa"><b>Reprendre WhatsApp</b>
        <small class="bloc">Seuls les nouveaux messages sont ajoutés, jamais en double. ${/iphone|ipad/i.test(navigator.userAgent) ? 'Dans WhatsApp : nom du groupe, Exporter la discussion, Sans médias, Enregistrer dans Fichiers. Puis touche le bouton.' : 'Plus rapide : dans WhatsApp, ⋮, Plus, Exporter la discussion, Sans médias, puis choisis P&amp;M Curie.'}</small>
        ${boutonImportWA('f-wa-accueil')}</div>` : ''}
    </div></div>${nav('accueil')}`;
  brancherImportWA('f-wa-accueil');
  localStorage.setItem('vu-accueil', String(Date.now()));
}

async function pageSujets() {
  const [sujets, msgs, votes] = await Promise.all([store.sujets(), store.messages(), store.votes()]);
  const ouverts = votes.filter((v) => new Date(v.cloture) > new Date() && !v.mes_choix.length);
  const q = etat.recherche.trim().toLowerCase();
  const stats = sujets.map((s) => {
    const m = msgs.filter((x) => x.sujet_id === s.id);
    const dernier = m[m.length - 1];
    const nonLus = m.filter((x) => new Date(x.cree).getTime() > vu(s.id) && x.auteur_id !== me.user_id).length;
    return { s, dernier, nonLus, actif: dernier ? dernier.cree : s.cree };
  }).sort((a, b) => b.actif.localeCompare(a.actif));
  const proposerNotif = store.mode === 'enligne' && (await store.notificationsActives().catch(() => null)) === false && !localStorage.getItem('notif-plus-tard');
  const resultats = q ? msgs.filter((m) => m.texte.toLowerCase().includes(q)).slice(-30).reverse() : [];

  $app.innerHTML = `${bandeauDemo()}<div class="ecran">
    <a class="banniere" href="#accueil" aria-label="Accueil"><img src="icons/ecole.jpg" alt=""></a>
    <header class="entete"><div><div class="sous">${esc(CONFIG.nomEcole)}</div><h1>Bonjour ${esc(me.prenom)}</h1></div></header>
    <div class="pad pile">
      <label class="recherche">${ico('loupe', 18)}<input id="q" placeholder="Chercher dans tous les messages" value="${esc(etat.recherche)}" aria-label="Rechercher"></label>
      ${q ? `<div class="pile">${resultats.length ? resultats.map((m) => {
        const s = sujets.find((x) => x.id === m.sujet_id);
        return `<a class="resultat" href="#sujet-${m.sujet_id}"><b>${esc(s?.titre)}</b><span>${esc(m.auteur_nom)} · ${jour(m.cree)}</span><p>${esc(m.texte)}</p></a>`;
      }).join('') : '<p class="petit">Aucun message trouvé.</p>'}</div>` : `
      ${proposerNotif ? `<div class="carte pile notif-pub"><b>Active les notifications</b><small class="bloc">Pour être prévenu d'un message, d'un vote ou d'une date, comme sur WhatsApp.</small>
        <div class="rangee"><a class="btn petit-btn" href="#groupe">Activer</a><button class="btn secondaire petit-btn" id="b-plus-tard">Plus tard</button></div></div>` : ''}
      ${ouverts.map((v) => `<a class="trancher" href="#sujet-${v.sujet_id}">
        <span class="trancher-ico">${ico('vote', 24)}</span>
        <span class="trancher-txt"><small>À TRANCHER · CLÔTURE ${esc(jour(v.cloture).toUpperCase())}</small><b>${esc(v.question)}</b></span>
        <span class="trancher-n">${v.comptes.reduce((a, b) => a + b, 0)} votes</span></a>`).join('')}
      ${!sujets.length ? `<p class="petit">Aucun sujet pour le moment.${me.role === 'admin' ? ' Pour reprendre l\'historique de WhatsApp : onglet Groupe.' : ''}</p>` : ''}
      <div class="ligne-titre"><h2>Sujets</h2><span class="petit">Les plus actifs</span></div>
      <div class="grille">${stats.map(({ s, dernier, nonLus }) => `
        <a class="carte-sujet" href="#sujet-${s.id}" style="background:${COULEURS[s.couleur] || COULEURS.peche}">
          ${nonLus ? `<span class="pastille">${nonLus}</span>` : ''}
          ${illu(s.illu)}
          <b>${esc(s.titre)}</b>
          <small>${dernier ? `${esc(dernier.auteur_nom)} · ${quand(dernier.cree)}` : 'Aucun message'}</small>
        </a>`).join('')}</div>
      <button class="btn pointille" id="b-sujet">+ Nouveau sujet</button>`}
    </div></div>${nav('sujets')}`;
  const qi = document.getElementById('q');
  qi.oninput = () => { etat.recherche = qi.value; const pos = qi.selectionStart; pageSujets().then(() => { const n = document.getElementById('q'); n.focus(); n.setSelectionRange(pos, pos); }); };
  const b = document.getElementById('b-sujet'); if (b) b.onclick = () => modalSujet();
  brancherActions(null, null, [], []);
  const pt = document.getElementById('b-plus-tard'); if (pt) pt.onclick = () => { localStorage.setItem('notif-plus-tard', '1'); pageSujets(); };
}

function modalSujet(sujet) {
  const s = sujet || { titre: '', illu: 'doc', couleur: 'peche' };
  ouvrirModal(`<h2>${sujet ? 'Modifier le sujet' : 'Nouveau sujet'}</h2>
    <form id="f-sujet" class="pile">
      <label>Titre<input name="titre" required maxlength="50" value="${esc(s.titre)}"></label>
      <fieldset><legend>Illustration</legend><div class="choix-illu">${ILLU_CLES.map((k) =>
        `<label><input type="radio" name="illu" value="${k}" ${k === s.illu ? 'checked' : ''}>${illu(k, 56, 45)}</label>`).join('')}</div></fieldset>
      <fieldset><legend>Couleur</legend><div class="choix-couleur">${Object.entries(COULEURS).map(([k, c]) =>
        `<label><input type="radio" name="couleur" value="${k}" ${k === s.couleur ? 'checked' : ''}><span style="background:${c}"></span></label>`).join('')}</div></fieldset>
      <button class="btn">${sujet ? 'Enregistrer' : 'Créer'}</button>
      ${sujet && me.role === 'admin' ? '<button type="button" class="btn secondaire" id="b-suppr-sujet">Supprimer ce sujet</button>' : ''}
    </form>`);
  const bs = document.getElementById('b-suppr-sujet');
  if (bs) bs.onclick = async () => {
    if (!(await confirmer(`Supprimer « ${sujet.titre} » avec ses messages, votes, documents et dates ?`))) return;
    await store.supprimerSujet(sujet.id); location.hash = '#sujets'; rendre();
  };
  document.getElementById('f-sujet').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    if (sujet) await store.majSujet(sujet.id, f); else { const n = await store.creerSujet(f); location.hash = '#sujet-' + n.id; }
    fermerModal();
  };
}

/* ---------------------------------------------------------- un sujet */
async function pageSujet(id) {
  // Sujet tout juste créé (ouvert depuis une notification) : on recharge les données avant de conclure qu'il n'existe pas
  if (!(await store.sujets()).some((x) => x.id === id) && store.rafraichir) await store.rafraichir(false);
  const [sujets, msgs, votes, docs, evts] = await Promise.all([store.sujets(), store.messages(id), store.votes(id), store.documents(id), store.evenements()]);
  const s = sujets.find((x) => x.id === id);
  if (!s) { location.hash = '#sujets'; return; }
  marquerVu(id);
  const mesEvts = agendaAvecVotes(evts, votes).filter((e) => e.sujet_id === id);
  const admin = me.role === 'admin';
  const ouvertsIci = votes.filter((v) => new Date(v.cloture) > new Date());
  const fil = [...msgs.map((m) => ({ t: 'm', d: m.cree, m })), ...votes.filter((v) => !ouvertsIci.includes(v)).map((v) => ({ t: 'v', d: v.cree, v }))].sort((a, b) => a.d.localeCompare(b.d));
  let corps = '';
  if (etat.onglet === 'discussion') {
    let jourPrec = '';
    corps = fil.map((x) => {
      const j = new Date(x.d).toDateString();
      const sep = j !== jourPrec ? `<div class="sep-jour">${esc(jourLong(x.d))}</div>` : '';
      jourPrec = j;
      return sep + (x.t === 'm' ? bulle(x.m) : carteVote(x.v));
    }).join('') || '<p class="petit centre">Pas encore de message. Lance la discussion.</p>';
    if (etat.suggestion && etat.suggestion.sujet === id) {
      const sg = etat.suggestion;
      corps += `<div class="suggestion">${ico('etoile', 18)}<div><b>Date repérée : ${esc(jourLong(sg.date))}${sg.avecHeure ? ' à ' + heure(sg.date) : ''}</b>
        <div class="rangee"><button class="btn petit-btn" data-act="sugg-ok">Ajouter à l'agenda</button><button class="btn secondaire petit-btn" data-act="sugg-non">Ignorer</button></div></div></div>`;
    }
  } else if (etat.onglet === 'docs') {
    corps = docs.length ? listeDocs(docs) : '<p class="petit centre">Aucun document dans ce sujet.</p>';
  } else {
    corps = mesEvts.length ? mesEvts.map(carteEvt).join('') : '<p class="petit centre">Aucune date pour ce sujet.</p>';
  }

  $app.innerHTML = `${bandeauDemo()}<div class="ecran sujet">
    <header class="entete-sujet" style="background:${COULEURS[s.couleur] || COULEURS.peche}">
      <div class="rangee">
        <a href="#sujets" class="rond" aria-label="Retour aux sujets">${ico('retour', 20)}</a>
        <div class="flex1"><h1>${esc(s.titre)}</h1><small>${msgs.length} messages · ${docs.length} docs</small></div>
        ${admin ? `<button class="rond" data-act="edit-sujet" aria-label="Modifier le sujet">${ico('crayon', 18)}</button>` : ''}
        ${illu(s.illu, 56, 45)}
      </div>
      <div class="onglets" role="tablist">
        ${[['discussion', 'Discussion'], ['docs', `Docs (${docs.length})`], ['dates', `Dates (${mesEvts.length})`]].map(([k, l]) =>
          `<button role="tab" data-onglet="${k}" class="${etat.onglet === k ? 'actif' : ''}">${l}</button>`).join('')}
      </div>
    </header>
    <div class="fil" id="fil">
      ${s.a_retenir || admin ? `<div class="retenir">${ico('epingle', 18)}<div class="flex1"><b>À retenir :</b> ${esc(s.a_retenir || 'Rien pour le moment.')}</div>
        ${admin ? `<button class="lien-btn" data-act="edit-retenir">Modifier</button>` : ''}</div>` : ''}
      ${etat.onglet === 'discussion' && ouvertsIci.length ? `<div class="votes-epingles"><small class="etiquette-vote">VOTE${ouvertsIci.length > 1 ? 'S' : ''} EN COURS</small>${ouvertsIci.map(carteVote).join('')}</div>` : ''}
      ${corps}
    </div>
    ${etat.onglet === 'discussion' ? `<form class="saisie" id="f-msg">
      <button type="button" class="rond" data-act="menu-plus" aria-label="Ajouter un vote, un document ou une date">${ico('plus', 20)}</button>
      <label class="masque" for="msg">Message</label>
      <textarea id="msg" rows="1" placeholder="Écrire un message"></textarea>
      <button class="rond plein" aria-label="Envoyer">${ico('envoyer', 20)}</button>
    </form>` : `<div class="saisie"><button class="btn flex1" data-act="${etat.onglet === 'docs' ? 'ajout-doc' : 'ajout-evt'}">${etat.onglet === 'docs' ? '+ Ajouter un document' : '+ Ajouter une date'}</button></div>`}
  </div>`;

  const fl = document.getElementById('fil'); if (etat.onglet === 'discussion' && !ouvertsIci.length) fl.scrollTop = fl.scrollHeight;
  $app.querySelectorAll('[data-onglet]').forEach((b) => b.onclick = () => { etat.onglet = b.dataset.onglet; pageSujet(id); });
  const ta = document.getElementById('msg');
  if (ta) {
    ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; };
    document.getElementById('f-msg').onsubmit = async (ev) => {
      ev.preventDefault();
      const t = ta.value.trim(); if (!t) return;
      ta.value = '';
      await store.envoyer(id, t);
      await proposerDates([{ texte: t, sujet_id: id }], 'ton message');
    };
  }
  brancherActions(id, s, votes, docs);
}

function bulle(m) {
  const moi = m.auteur_id && m.auteur_id === me.user_id;
  const init = (m.auteur_nom || '?').trim()[0].toUpperCase();
  return `<div class="msg ${moi ? 'moi' : ''}">
    ${moi ? '' : `<span class="avatar" style="background:${couleurNom(m.auteur_nom)}">${esc(init)}</span>`}
    <div class="bulle">${moi ? '' : `<div class="auteur">${esc(m.auteur_nom)}</div>`}${lienifier(esc(m.texte))}<span class="heure">${heure(m.cree)}</span></div></div>`;
}
const couleurNom = (n) => Object.values(COULEURS)[[...(n || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % 4];
const lienifier = (t) => t.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');

function carteVote(v) {
  const ouvert = new Date(v.cloture) > new Date();
  const total = v.comptes.reduce((a, b) => a + b, 0);
  const max = Math.max(...v.comptes);
  return `<div class="vote" data-vote="${v.id}">
    <div class="vote-tete"><small>${ouvert ? `VOTE · CLÔTURE ${esc(jour(v.cloture).toUpperCase())} ${heure(v.cloture)}` : 'VOTE CLOS'}</small><small>${v.sans_comptes ? '' : (v.votants ? `${v.votants} parent${v.votants > 1 ? 's' : ''} · ` : '') + total + ' voix'}</small></div>
    <b>${esc(v.question)}</b>
    ${v.options.map((o, i) => {
      const pct = total ? Math.round(v.comptes[i] / total * 100) : 0;
      const choisi = v.mes_choix.includes(i);
      const gagnant = !ouvert && total && v.comptes[i] === max;
      return `<button class="option ${choisi ? 'choisi' : ''} ${gagnant ? 'gagnant' : ''}" data-opt="${i}" ${ouvert ? '' : 'disabled'}>
        <span class="option-l"><span>${esc(o)}</span><span>${v.sans_comptes ? '' : `${v.comptes[i]} · ${pct}%`}</span></span>
        ${v.sans_comptes ? '' : `<span class="barre"><span style="width:${pct}%"></span></span>`}
        ${v.noms && v.noms[i] && v.noms[i].length ? `<span class="votants">${esc(v.noms[i].slice(0, 8).join(', '))}${v.noms[i].length > 8 ? ` et ${v.noms[i].length - 8} autres` : ''}</span>` : ''}</button>`;
    }).join('')}
    ${v.resultat ? `<div class="resultat-vote">${esc(v.resultat)}</div>` : ''}
    ${ouvert ? `<small class="petit">${v.mes_choix.length ? '<b class="ok">Tu as voté.</b> Touche un choix pour modifier. ' : '<b class="a-voter">À toi de voter.</b> '}${v.multiple ? 'Plusieurs choix possibles.' : 'Un seul choix.'} Lancé par ${esc(v.auteur_nom)}</small>` : ''}
  </div>`;
}

/* ------------------------------------- lecture des dates dans les textes */
async function chargerJSZip() {
  if (window.JSZip) return;
  await new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = 'jszip.min.js'; sc.onload = ok; sc.onerror = ko; document.head.appendChild(sc); });
}
// Texte lisible d'un fichier : .txt, .docx, .pdf (les photos ne sont pas lues)
async function extraireTexte(blob, nom) {
  const ext = (nom.split('.').pop() || '').toLowerCase();
  try {
    if (ext === 'txt' || (blob.type || '').startsWith('text/')) return (await blob.text()).slice(0, 20000);
    if (ext === 'docx') {
      await chargerJSZip();
      const z = await window.JSZip.loadAsync(blob);
      const xml = await z.file('word/document.xml')?.async('string');
      if (!xml) return '';
      return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&quot;/g, '"').slice(0, 20000);
    }
    if (ext === 'pdf' || blob.type === 'application/pdf') {
      const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
      let t = '';
      for (let p = 1; p <= Math.min(doc.numPages, 15); p++) t += (await (await doc.getPage(p)).getTextContent()).items.map((i) => i.str).join(' ') + '\n';
      return t.slice(0, 20000);
    }
  } catch (e) {}
  return '';
}
const DATES_VUES = 'pmcurie-dates-vues';
function phraseAutour(texte, brut) {
  const phrases = texte.split(/(?<=[.!?\n,;:])\s+|\s+et\s+(?=(?:la|le|les|l'|une?|on)\b)/i);
  const cle = brut.split(/\s+/).find((w) => /\d/.test(w)) || '';
  const p = phrases.find((x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(cle)) || texte;
  return p.replace(/\s+/g, ' ').trim().slice(0, 80);
}
// Propose d'ajouter à l'agenda les dates à venir trouvées dans des textes (messages, documents, import)
async function proposerDates(items, origine) {
  let vues = []; try { vues = JSON.parse(localStorage.getItem(DATES_VUES) || '[]'); } catch (e) {}
  const evts = await store.evenements();
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  const limite = new Date(auj); limite.setMonth(limite.getMonth() + 18);
  const trouvees = [], cles = new Set();
  for (const it of items) {
    if (!it.texte) continue;
    for (const d of detecterDates(it.texte, it.ref ? new Date(it.ref) : new Date())) {
      if (d.date < auj || d.date > limite) continue;
      const cle = `${it.sujet_id}|${d.date.toDateString()}|${d.avecHeure ? d.date.getHours() : ''}`;
      if (cles.has(cle) || vues.includes(cle)) continue;
      cles.add(cle);
      const deja = evts.some((e) => new Date(e.debut).toDateString() === d.date.toDateString() && e.sujet_id === it.sujet_id);
      trouvees.push({ cle, sujet_id: it.sujet_id, date: d.date, avecHeure: d.avecHeure, titre: phraseAutour(it.texte, d.brut), deja });
    }
  }
  if (!trouvees.length) return;
  trouvees.sort((a, b) => a.date - b.date);
  const liste = trouvees.slice(0, 15);
  const memoriser = () => { try { localStorage.setItem(DATES_VUES, JSON.stringify([...vues, ...liste.map((x) => x.cle)].slice(-500))); } catch (e) {} };
  ouvrirModal(`<h2>${liste.length > 1 ? `${liste.length} dates repérées` : 'Date repérée'}</h2>
    <p class="petit">Dans ${esc(origine)}. Coche celles à mettre dans l'agenda (elles seront « provisoires »).</p>
    <form id="f-dates" class="pile">${liste.map((x, i) => `<div class="carte date-trouvee">
      <label class="case"><input type="checkbox" name="c${i}" ${x.deja ? '' : 'checked'}> <b>${esc(jourLong(x.date))}${x.avecHeure ? ' à ' + heure(x.date) : ''}</b></label>
      ${x.deja ? '<small class="bloc petit">Une date existe déjà ce jour-là pour ce sujet.</small>' : ''}
      <input name="t${i}" value="${esc(x.titre)}" maxlength="80" aria-label="Titre"></div>`).join('')}
      <button class="btn">Ajouter à l'agenda</button><button type="button" class="btn secondaire" id="b-dates-non">Ignorer</button></form>`);
  document.getElementById('b-dates-non').onclick = () => { memoriser(); fermerModal(); };
  document.getElementById('f-dates').onsubmit = async (ev) => {
    ev.preventDefault(); const f = ev.target; const b = f.querySelector('button.btn'); b.disabled = true; b.textContent = 'Ajout…';
    for (const [i, x] of liste.entries()) {
      if (!f['c' + i].checked) continue;
      const d = new Date(x.date); if (!x.avecHeure) d.setHours(9, 0, 0, 0);
      await store.ajouterEvenement({ titre: (f['t' + i].value.trim() || 'Date repérée').slice(0, 80), debut: d.toISOString(), lieu: '', sujet_id: x.sujet_id, statut: 'provisoire', source: `Repéré dans ${origine}${x.avecHeure ? '' : ', heure à préciser'}` });
    }
    memoriser(); fermerModal(); toast('Dates ajoutées à l\'agenda');
  };
}

/* ------------------------------------- dates proposées dans les votes */
const JOURS_SEM = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
function dateOption(libelle, ref) {
  const t = libelle.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const trouvees = detecterDates(libelle, ref);
  if (trouvees.length) return trouvees[0];
  const m = t.match(/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)?\s*(1er|\d{1,2})\b(?!\s*h)/);
  if (!m) return null;
  const j = m[2] === '1er' ? 1 : +m[2];
  if (j < 1 || j > 31) return null;
  const h = t.match(/(\d{1,2})\s*h\s*(\d{2})?/);
  const base = new Date(ref); base.setHours(0, 0, 0, 0); base.setDate(base.getDate() - 2);
  for (let k = 0; k < 120; k++) {
    const d = new Date(base); d.setDate(d.getDate() + k);
    if (d.getDate() !== j) continue;
    if (m[1] && JOURS_SEM[d.getDay()] !== m[1]) continue;
    d.setHours(h ? +h[1] : 9, h && h[2] ? +h[2] : 0);
    return { date: d, avecHeure: !!h };
  }
  return null;
}
// Agenda = dates enregistrées + dates proposées par les votes.
// Vote ouvert : toutes les dates proposées, marquées « à trancher ». Vote clos : seule la date retenue.
function agendaAvecVotes(evts, votes) {
  const maint = new Date(), memeJour = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  const virtuels = [], masques = new Set();
  for (const v of votes) {
    const ref = new Date(v.cree || Date.now());
    const dates = v.options.map((o, i) => ({ i, o, d: dateOption(o, ref) })).filter((x) => x.d);
    if (dates.length < 2) continue;
    evts.forEach((e) => { if (e.sujet_id === v.sujet_id && (e.statut === 'provisoire' || /^vote|^sondage/i.test(e.source || '')) && dates.some((x) => memeJour(x.d.date, e.debut))) masques.add(e.id); });
    const ouvert = new Date(v.cloture) > maint;
    const max = Math.max(...dates.map((x) => v.comptes[x.i] || 0));
    const gagnants = dates.filter((x) => (v.comptes[x.i] || 0) === max);
    const garder = ouvert || gagnants.length > 1 ? dates : gagnants;
    for (const x of garder) {
      const n = v.comptes[x.i] || 0;
      const trancher = ouvert || gagnants.length > 1;
      virtuels.push({ id: `vote-${v.id}-${x.i}`, vote_id: v.id, sujet_id: v.sujet_id, titre: v.question, debut: x.d.date.toISOString(), avecHeure: x.d.avecHeure,
        horaire: x.o.split('·').slice(1).join('·').trim(), lieu: '', statut: trancher ? 'trancher' : 'retenu',
        source: trancher ? `${x.o} · ${n} parent${n > 1 ? 's' : ''}${ouvert ? ` · vote jusqu'au ${jour(v.cloture)}` : ' · égalité'}` : `Retenu par le vote · ${n} parent${n > 1 ? 's' : ''}` });
    }
  }
  return [...evts.filter((e) => !masques.has(e.id)), ...virtuels].sort((a, b) => a.debut.localeCompare(b.debut));
}
const heureEvt = (e) => e.vote_id && !e.avecHeure ? (e.horaire || 'Heure à préciser') : heure(e.debut);

function carteEvt(e) {
  const passe = new Date(e.debut) < new Date();
  if (e.vote_id) return `<div class="evt ${passe ? 'passe' : ''} ${e.statut === 'trancher' ? 'evt-trancher' : 'evt-retenu'}">
    <div class="evt-date"><small>${esc(jour(e.debut).split(' ')[0].toUpperCase())}</small><b>${new Date(e.debut).getDate()}</b><small>${esc(new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(e.debut)))}</small></div>
    <div class="evt-corps"><b>${esc(e.titre)}</b><span>${esc(heureEvt(e))}</span>
      <div class="etiquettes">${e.statut === 'trancher' ? '<span class="etiq trancher">À trancher</span>' : '<span class="etiq retenu">Date retenue</span>'}<span class="etiq">${esc(e.source)}</span></div>
      ${e.statut === 'trancher' ? `<div class="rangee"><a class="lien-btn" href="#votes">Voir le vote</a></div>` : ''}</div></div>`;
  return `<div class="evt ${passe ? 'passe' : ''} ${e.statut === 'provisoire' ? 'provisoire' : ''}">
    <div class="evt-date"><small>${esc(jour(e.debut).split(' ')[0].toUpperCase())}</small><b>${new Date(e.debut).getDate()}</b><small>${esc(new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(e.debut)))}</small></div>
    <div class="evt-corps"><b>${esc(e.titre)}</b><span>${heure(e.debut)}${e.lieu ? ' · ' + esc(e.lieu) : ''}</span>
      <div class="etiquettes">${e.statut === 'provisoire' ? '<span class="etiq jaune">Provisoire</span>' : ''}${e.source ? `<span class="etiq">${esc(e.source)}</span>` : ''}</div>
      <div class="rangee">
        ${e.statut === 'provisoire' ? `<button class="lien-btn" data-act="evt-confirmer" data-id="${e.id}">Confirmer</button>` : ''}
        <button class="lien-btn" data-act="evt-ics" data-id="${e.id}">Ajouter à mon calendrier</button>
        <button class="lien-btn rouge" data-act="evt-suppr" data-id="${e.id}">Supprimer</button>
      </div></div></div>`;
}

/* ---------------------------------------------------------- votes */
async function pageVotes() {
  const [votes, sujets] = await Promise.all([store.votes(), store.sujets()]);
  const maint = new Date();
  const enCours = votes.filter((v) => new Date(v.cloture) > maint).sort((a, b) => (a.mes_choix.length - b.mes_choix.length) || a.cloture.localeCompare(b.cloture));
  const titre = (id) => sujets.find((s) => s.id === id)?.titre || '';
  const bloc = (v) => `<div class="pile-vote"><a class="mini-sujet" href="#sujet-${v.sujet_id}">${esc(titre(v.sujet_id))} ›</a>${carteVote(v)}</div>`;
  $app.innerHTML = `${bandeauDemo()}<div class="ecran">
    <header class="entete"><h1>Votes</h1></header>
    <div class="pad pile">
      ${etat.aVoter ? `<div class="alerte-vote">${ico('vote', 20)}<span>${etat.aVoter} vote${etat.aVoter > 1 ? 's' : ''} attend${etat.aVoter > 1 ? 'ent' : ''} ta réponse.</span></div>` : ''}
      ${enCours.map(bloc).join('') || '<p class="petit">Aucun vote en cours. Pour en lancer un, ouvre un sujet et touche « + ». Les votes terminés restent visibles dans leur sujet.</p>'}
    </div></div>${nav('votes')}`;
  brancherActions(null, null, votes, []);
}

/* ---------------------------------------------------------- documents */
function genreDoc(d) {
  if (d.type === 'lien') return 'lien';
  if (d.type === 'texte') return 'note';
  if (d.type === 'a_rapatrier') return 'rapatrier';
  return (d.mime || '').startsWith('image') || /\.(jpe?g|png|webp|gif)$/i.test(d.nom_fichier || '') ? 'photo' : 'document';
}
function libelleDoc(d) {
  const g = genreDoc(d);
  if (g === 'lien') return 'Lien internet';
  if (g === 'note') return 'Note écrite';
  if (g === 'photo') return 'Photo';
  const ext = (d.nom_fichier || '').split('.').pop().toLowerCase();
  return { pdf: 'Document PDF', doc: 'Document Word', docx: 'Document Word', xls: 'Tableau Excel', xlsx: 'Tableau Excel', ppt: 'Présentation', pptx: 'Présentation' }[ext] || 'Document';
}
function grouperFamilles(docs) {
  const f = {};
  docs.filter((d) => d.type !== 'archive').forEach((d) => (f[d.famille] = f[d.famille] || []).push(d));
  return Object.values(f).map((l) => l.sort((a, b) => b.version - a.version));
}
function listeDocs(docs) {
  return grouperFamilles(docs).map((versions) => {
    const d = versions[0];
    const ico2 = { lien: 'lien', note: 'crayon', photo: 'photo' }[genreDoc(d)] || 'docs';
    if (d.type === 'a_rapatrier') return `<div class="doc rapatrier"><span class="doc-ico">${ico('telecharger', 24)}</span><div class="flex1"><b>${esc(d.titre)}</b><small>À ajouter : partagé sur WhatsApp mais pas encore ici · ${esc(d.texte)}</small>
      <button class="lien-btn" data-act="rapatrier" data-famille="${esc(d.famille)}" data-sujet="${d.sujet_id}" data-titre="${esc(d.titre)}" data-id="${d.id}">Ajouter le fichier</button></div></div>`;
    return `<div class="doc"><span class="doc-ico">${ico(ico2, 24)}</span><div class="flex1">
      <button class="doc-titre" data-act="ouvrir-doc" data-id="${d.id}">${esc(d.titre)}</button>
      <small>${libelleDoc(d)}${d.auteur_nom ? ' · ajouté par ' + esc(d.auteur_nom) : ''}</small>
      ${versions.length > 1 ? `<span class="etiq verte">Version ${d.version} · ${versions.length - 1} ancienne${versions.length > 2 ? 's' : ''}</span>
        <details><summary>Versions précédentes</summary>${versions.slice(1).map((v) => `<button class="lien-btn" data-act="ouvrir-doc" data-id="${v.id}">${esc(v.titre)} (v${v.version})</button>`).join('')}</details>` : ''}
      <button class="lien-btn" data-act="nouvelle-version" data-famille="${esc(d.famille)}" data-sujet="${d.sujet_id}" data-titre="${esc(d.titre)}">+ Nouvelle version</button>
    </div></div>`;
  }).join('');
}

async function pageDocs() {
  const [docs, sujets] = await Promise.all([store.documents(), store.sujets()]);
  const q = etat.recherche.trim().toLowerCase();
  const filtres = { tous: () => true, photos: (d) => genreDoc(d) === 'photo', documents: (d) => genreDoc(d) === 'document', notes: (d) => genreDoc(d) === 'note', liens: (d) => genreDoc(d) === 'lien', rapatrier: (d) => genreDoc(d) === 'rapatrier' };
  if (!filtres[etat.filtreDocs]) etat.filtreDocs = 'tous';
  const liste = docs.filter(filtres[etat.filtreDocs]).filter((d) => !q || (d.titre + ' ' + d.texte).toLowerCase().includes(q));
  const parSujet = sujets.map((s) => ({ s, l: liste.filter((d) => d.sujet_id === s.id) })).filter((x) => x.l.length);
  const nbRap = docs.filter((d) => d.type === 'a_rapatrier').length;
  $app.innerHTML = `${bandeauDemo()}<div class="ecran">
    <header class="entete"><h1>Documents</h1></header>
    <div class="pad pile">
      <label class="recherche">${ico('loupe', 18)}<input id="qd" placeholder="Chercher, même dans le texte des documents" value="${esc(etat.recherche)}" aria-label="Rechercher"></label>
      <div class="puces">${[['tous', 'Tous'], ['photos', 'Photos'], ['documents', 'Documents'], ['notes', 'Notes'], ['liens', 'Liens'], ...(nbRap ? [['rapatrier', `À ajouter (${nbRap})`]] : [])].map(([k, l]) =>
        `<button class="puce ${etat.filtreDocs === k ? 'actif' : ''}" data-filtre="${k}">${l}</button>`).join('')}</div>
      ${parSujet.map(({ s, l }) => `<h3 class="titre-groupe">${esc(s.titre)}</h3>${listeDocs(l)}`).join('') || '<p class="petit">Aucun document.</p>'}
      <button class="btn" data-act="ajout-doc">+ Ajouter un document</button>
    </div></div>${nav('docs')}`;
  const qd = document.getElementById('qd');
  qd.oninput = () => { etat.recherche = qd.value; const p = qd.selectionStart; pageDocs().then(() => { const n = document.getElementById('qd'); n.focus(); n.setSelectionRange(p, p); }); };
  $app.querySelectorAll('[data-filtre]').forEach((b) => b.onclick = () => { etat.filtreDocs = b.dataset.filtre; pageDocs(); });
  brancherActions(null, null, [], docs);
}

async function ouvrirDoc(doc) {
  if (doc.type === 'lien') { window.open(doc.url, '_blank', 'noopener'); return; }
  if (doc.type === 'texte') {
    ouvrirModal(`<h2>${esc(doc.titre)}</h2><p class="texte-doc">${esc(doc.texte)}</p><small class="petit">Ajouté par ${esc(doc.auteur_nom)}</small>`);
    return;
  }
  const contenu = doc.url && !doc.contenu ? doc.url : await store.contenuDocument(doc);
  if (!contenu) { toast('Fichier introuvable.'); return; }
  if ((doc.mime || '').startsWith('image')) {
    ouvrirModal(`<h2>${esc(doc.titre)}</h2><img src="${contenu}" alt="${esc(doc.titre)}" class="apercu">
      ${doc.texte ? `<details><summary>Texte reconnu</summary><p class="texte-doc">${esc(doc.texte)}</p></details>` : `<button class="btn secondaire" id="b-ocr">Rendre le texte cherchable</button><p class="petit" id="ocr-etat"></p>`}
      <a class="btn" href="${contenu}" download="${esc(doc.nom_fichier || 'image.jpg')}">Télécharger</a>`);
    const b = document.getElementById('b-ocr');
    if (b) b.onclick = async () => {
      const et = document.getElementById('ocr-etat'); b.disabled = true; et.textContent = 'Lecture du texte… (30 s environ la première fois)';
      try {
        const T = await import('https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm');
        const r = await T.recognize(contenu, 'fra');
        await store.majDocument(doc.id, { texte: r.data.text.slice(0, 20000) });
        et.textContent = 'Texte reconnu : le document est maintenant cherchable.';
      } catch (e) { et.textContent = 'Échec de la lecture : ' + e.message; b.disabled = false; }
    };
    return;
  }
  const a = document.createElement('a'); a.href = contenu; a.download = doc.nom_fichier || 'document'; document.body.appendChild(a); a.click(); a.remove();
}

async function modalDocument(pre = {}) {
  const sujets = await store.sujets();
  const versionDe = pre.famille ? `<p class="etiq verte">Nouvelle version de : ${esc(pre.titre)}</p>` : '';
  ouvrirModal(`<h2>${pre.famille ? 'Nouvelle version' : 'Ajouter un document'}</h2>${versionDe}
    <form id="f-doc" class="pile">
      ${pre.famille ? '' : `<div class="puces" role="radiogroup">${[['fichier', 'Photo ou fichier'], ['texte', 'Note écrite'], ['lien', 'Lien internet']].map(([k, l], i) =>
        `<label class="puce-radio"><input type="radio" name="type" value="${k}" ${i === 0 ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`}
      <label>Titre<input name="titre" required maxlength="90" value="${esc(pre.titre || '')}"></label>
      ${pre.sujet ? `<input type="hidden" name="sujet_id" value="${pre.sujet}">` : `<label>Sujet<select name="sujet_id">${sujets.map((s) => `<option value="${s.id}">${esc(s.titre)}</option>`).join('')}</select></label>`}
      <label class="champ-fichier">Fichier (photo, PDF, Word… 4 Mo max)<input type="file" name="fichier" accept="image/*,.pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt"></label>
      <label class="champ-texte" hidden>Ta note (compte rendu, infos à retenir…)<textarea name="texte" rows="6"></textarea></label>
      <label class="champ-lien" hidden>Adresse du lien<input name="url" type="url" placeholder="https://"></label>
      <p class="erreur" id="err-doc"></p>
      <button class="btn">Ajouter</button>
    </form>`);
  const f = document.getElementById('f-doc');
  const maj = () => {
    const t = pre.famille ? 'fichier' : f.type.value;
    f.querySelector('.champ-fichier').hidden = t !== 'fichier';
    f.querySelector('.champ-texte').hidden = t !== 'texte';
    f.querySelector('.champ-lien').hidden = t !== 'lien';
  };
  f.querySelectorAll('[name=type]').forEach((r) => r.onchange = maj); maj();
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const err = document.getElementById('err-doc'); const bouton = f.querySelector('button.btn'); bouton.disabled = true; bouton.textContent = 'Envoi…';
    try {
      const type = pre.famille ? 'fichier' : f.type.value;
      const base = { sujet_id: f.sujet_id.value, titre: f.titre.value.trim(), famille: pre.famille || ('doc-' + Date.now()), type };
      if (type === 'fichier') {
        const fic = f.fichier.files[0]; if (!fic) throw new Error('Choisis un fichier.');
        let blob = fic, nom = fic.name;
        if (fic.type.startsWith('image/')) { blob = await reduireImage(fic); nom = nom.replace(/\.\w+$/, '') + '.jpg'; }
        if (blob.size > 4 * 1024 * 1024) throw new Error('Fichier trop lourd (4 Mo max).');
        bouton.textContent = 'Lecture du document…';
        const lu = await extraireTexte(fic, fic.name);
        bouton.textContent = 'Envoi…';
        await store.ajouterDocument({ ...base, nom_fichier: nom, mime: blob.type, contenu: await blobVersDataUrl(blob), texte: lu });
        if (pre.remplace) await store.majDocument(pre.remplace, { type: 'archive' });
        fermerModal();
        await proposerDates([{ texte: base.titre + '\n' + lu, sujet_id: base.sujet_id }], `le document « ${base.titre} »`);
        return;
      } else if (type === 'texte') {
        await store.ajouterDocument({ ...base, texte: f.texte.value.trim() });
        fermerModal();
        await proposerDates([{ texte: base.titre + '\n' + f.texte.value, sujet_id: base.sujet_id }], `la note « ${base.titre} »`);
        return;
      } else {
        await store.ajouterDocument({ ...base, url: f.url.value.trim(), texte: '' });
      }
      fermerModal();
    } catch (e) { err.textContent = e.message; bouton.disabled = false; bouton.textContent = 'Ajouter'; }
  };
}

function reduireImage(fic, max = 1600) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? res(b) : rej(new Error('Image illisible'))), 'image/jpeg', 0.8);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => rej(new Error('Image illisible'));
    img.src = URL.createObjectURL(fic);
  });
}

/* ---------------------------------------------------------- agenda */
async function pageAgenda() {
  const [evtsBruts, sujets, votesTous] = await Promise.all([store.evenements(), store.sujets(), store.votes()]);
  const evts = agendaAvecVotes(evtsBruts, votesTous);
  const vue = etat.vueAgenda || 'liste';
  const ref = etat.refAgenda ? new Date(etat.refAgenda) : new Date();
  const maint = new Date(), auj = maint.toDateString();
  const titreSujet = (id) => sujets.find((s) => s.id === id)?.titre || '';
  const duJour = (d) => evts.filter((e) => new Date(e.debut).toDateString() === d.toDateString());
  const fmt = (o, d) => new Intl.DateTimeFormat('fr-FR', o).format(d);
  const carteAvecSujet = (e) => carteEvt(e).replace('<div class="evt-corps">', `<div class="evt-corps"><a class="mini-sujet" href="#sujet-${e.sujet_id}">${esc(titreSujet(e.sujet_id))}</a>`);
  let corps = '', titrePeriode = '';

  if (vue === 'liste') {
    const avenir = evts.filter((e) => new Date(e.debut) >= new Date(auj));
    const passes = evts.filter((e) => new Date(e.debut) < new Date(auj)).reverse();
    const mois = {};
    avenir.forEach((e) => { const k = fmt({ month: 'long', year: 'numeric' }, new Date(e.debut)); (mois[k] = mois[k] || []).push(e); });
    corps = (Object.entries(mois).map(([m, l]) => `<h3 class="titre-groupe">${esc(m)}</h3>${l.map(carteAvecSujet).join('')}`).join('') || '<p class="petit">Rien de prévu.</p>')
      + (passes.length ? `<details class="passes"><summary>Dates passées (${passes.length})</summary>${passes.map(carteEvt).join('')}</details>` : '');
  } else if (vue === 'semaine') {
    const lundi = new Date(ref); lundi.setHours(0, 0, 0, 0); lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
    const jours = [...Array(7)].map((_, i) => { const d = new Date(lundi); d.setDate(d.getDate() + i); return d; });
    titrePeriode = `Du ${fmt({ day: 'numeric', month: 'short' }, jours[0])} au ${fmt({ day: 'numeric', month: 'short', year: 'numeric' }, jours[6])}`;
    corps = jours.map((d) => {
      const l = duJour(d);
      return `<div class="jour-ligne ${d.toDateString() === auj ? 'auj' : ''}"><div class="jour-tete"><small>${esc(fmt({ weekday: 'short' }, d).replace('.', '').toUpperCase())}</small><b>${d.getDate()}</b></div>
        <div class="jour-evts">${l.length ? l.map((e) => `<a class="puce-evt ${e.statut === 'provisoire' ? 'prov' : ''} ${e.statut === 'trancher' ? 'puce-trancher' : ''}" href="${e.statut === 'trancher' ? '#votes' : '#sujet-' + e.sujet_id}"><b>${esc(heureEvt(e))}</b> ${e.statut === 'trancher' ? '<i>À trancher</i> ' : ''}${esc(e.titre)}</a>`).join('') : '<span class="petit">—</span>'}</div></div>`;
    }).join('');
  } else {
    const premier = new Date(ref.getFullYear(), ref.getMonth(), 1);
    const debut = new Date(premier); debut.setDate(1 - ((premier.getDay() + 6) % 7));
    titrePeriode = fmt({ month: 'long', year: 'numeric' }, premier).replace(/^./, (c) => c.toUpperCase());
    const choisi = etat.jourAgenda ? new Date(etat.jourAgenda) : null;
    const cases = [...Array(42)].map((_, i) => { const d = new Date(debut); d.setDate(d.getDate() + i); return d; });
    corps = `<div class="mois"><div class="mois-tete">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((j) => `<span>${j}</span>`).join('')}</div><div class="mois-grille">${cases.map((d) => {
      const l = duJour(d); const hors = d.getMonth() !== premier.getMonth();
      const cls = [hors ? 'hors' : '', d.toDateString() === auj ? 'auj' : '', choisi && d.toDateString() === choisi.toDateString() ? 'choisi' : '', l.length ? 'evt' : ''].join(' ');
      return `<button class="case ${cls}" data-jour="${d.toISOString()}" aria-label="${esc(fmt({ weekday: 'long', day: 'numeric', month: 'long' }, d))}${l.length ? `, ${l.length} date${l.length > 1 ? 's' : ''}` : ''}"><span>${d.getDate()}</span>${l.length ? `<span class="pastilles">${l.slice(0, 3).map((e) => `<i class="${e.statut === 'trancher' ? 't' : e.statut === 'provisoire' ? 'p' : 'c'}"></i>`).join('')}${l.length > 3 ? '<b>+</b>' : ''}</span>` : ''}</button>`;
    }).join('')}</div></div><div class="legende"><span><i style="background:#F7A3C7"></i>Confirmée</span><span><i style="background:#F9B233"></i>Provisoire</span><span><i class="t"></i>À trancher (vote)</span></div>`;
    const montrer = choisi && choisi.getMonth() === premier.getMonth() ? duJour(choisi) : evts.filter((e) => { const d = new Date(e.debut); return d.getMonth() === premier.getMonth() && d.getFullYear() === premier.getFullYear(); });
    corps += `<h3 class="titre-groupe">${choisi && choisi.getMonth() === premier.getMonth() ? esc(jourLong(choisi)) : 'Ce mois-ci'}</h3>${montrer.map(carteAvecSujet).join('') || '<p class="petit">Rien ce jour-là.</p>'}`;
  }

  $app.innerHTML = `${bandeauDemo()}<div class="ecran">
    <header class="entete"><h1>Agenda</h1></header>
    <div class="pad pile">
      <div class="puces" role="tablist">${[['liste', 'Liste'], ['semaine', 'Semaine'], ['mois', 'Mois']].map(([k, l]) => `<button class="puce ${vue === k ? 'actif' : ''}" role="tab" aria-selected="${vue === k}" data-vue-agenda="${k}">${l}</button>`).join('')}</div>
      ${vue !== 'liste' ? `<div class="periode"><button class="rond" data-pas="-1" aria-label="Période précédente">${ico('retour', 20)}</button>
        <b>${esc(titrePeriode)}</b><button class="rond" data-pas="1" aria-label="Période suivante" style="transform:scaleX(-1)">${ico('retour', 20)}</button></div>
        <button class="lien-btn" data-pas="0">Revenir à aujourd'hui</button>` : ''}
      ${corps}
      <button class="btn" data-act="ajout-evt">+ Ajouter une date</button>
    </div></div>${nav('agenda')}`;
  $app.querySelectorAll('[data-vue-agenda]').forEach((b) => b.onclick = () => { etat.vueAgenda = b.dataset.vueAgenda; etat.jourAgenda = null; pageAgenda(); });
  $app.querySelectorAll('[data-pas]').forEach((b) => b.onclick = () => {
    const n = +b.dataset.pas, d = new Date(ref);
    if (!n) { etat.refAgenda = null; etat.jourAgenda = null; return pageAgenda(); }
    if (vue === 'semaine') d.setDate(d.getDate() + 7 * n); else { d.setDate(1); d.setMonth(d.getMonth() + n); }
    etat.refAgenda = d.toISOString(); etat.jourAgenda = null; pageAgenda();
  });
  $app.querySelectorAll('[data-jour]').forEach((b) => b.onclick = () => { etat.jourAgenda = b.dataset.jour; pageAgenda(); });
  brancherActions(null, null, [], []);
}

async function modalEvenement(pre = {}) {
  const sujets = await store.sujets();
  const d = pre.date ? new Date(pre.date) : new Date();
  const loc = (x) => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  ouvrirModal(`<h2>Ajouter une date</h2><form id="f-evt" class="pile">
    <label>Quoi<input name="titre" required maxlength="80" value="${esc(pre.titre || '')}"></label>
    <label>Quand<input name="debut" type="datetime-local" required value="${loc(d)}"></label>
    <label>Où<input name="lieu" maxlength="80" placeholder="À l'école"></label>
    ${pre.sujet ? `<input type="hidden" name="sujet_id" value="${pre.sujet}">` : `<label>Sujet<select name="sujet_id">${sujets.map((s) => `<option value="${s.id}">${esc(s.titre)}</option>`).join('')}</select></label>`}
    <label class="case"><input type="checkbox" name="provisoire"> Date provisoire (à confirmer)</label>
    <button class="btn">Ajouter</button></form>`);
  document.getElementById('f-evt').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    etat.suggestion = null; fermerModal();
    await store.ajouterEvenement({ titre: f.titre, debut: new Date(f.debut).toISOString(), lieu: f.lieu, sujet_id: f.sujet_id, statut: f.provisoire ? 'provisoire' : 'confirme', source: pre.source || `Ajouté par ${me.prenom}` });
    rendre();
  };
}

function telechargerIcs(e) {
  const f = (x) => new Date(x).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const fin = new Date(new Date(e.debut).getTime() + 3600000);
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PMCurie//FR', 'BEGIN:VEVENT', `UID:${e.id}@pmcurie`, `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(e.debut)}`, `DTEND:${f(fin)}`, `SUMMARY:${e.titre.replace(/[,;]/g, ' ')}`, `LOCATION:${(e.lieu || '').replace(/[,;]/g, ' ')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'evenement.ics'; a.click();
}

/* ---------------------------------------------------------- groupe */
async function pageGroupe() {
  const admin = me.role === 'admin';
  const [membres, reglages] = await Promise.all([store.membres(), admin ? store.reglages() : Promise.resolve({})]);
  const attente = membres.filter((m) => m.statut === 'attente');
  const valides = membres.filter((m) => m.statut === 'valide');
  const jours = Math.ceil((new Date(CONFIG.finAppli) - new Date()) / 864e5);
  const ios = /iphone|ipad/i.test(navigator.userAgent);
  const notifOn = store.mode === 'enligne' ? await store.notificationsActives().catch(() => null) : null;
  $app.innerHTML = `${bandeauDemo()}<div class="ecran">
    <header class="entete"><h1>Groupe</h1></header>
    <div class="pad pile">
      <div class="carte moi"><span class="avatar grand" style="background:${couleurNom(me.prenom)}">${esc(me.prenom[0].toUpperCase())}</span>
        <div class="flex1"><b>${esc(me.prenom)}</b>${listeEnfants(me).map((e) => `<small>${esc(resumeEnfant(e))}</small>`).join('')}</div>
        <button class="lien-btn" data-act="mes-enfants">Modifier</button></div>
      ${notifOn !== null ? `<div class="carte pile"><div class="rangee"><span class="flex1"><b>Notifications</b><small class="bloc">${notifOn ? 'Activées : tu es prévenu à chaque message, vote, document ou date.' : 'Coupées : tu dois ouvrir l\'appli pour voir les nouveautés.'}</small></span>
        <button class="btn ${notifOn ? 'secondaire' : ''} petit-btn" id="b-notif" data-on="${notifOn ? 1 : 0}">${notifOn ? 'Couper' : 'Activer'}</button></div><p class="erreur" id="notif-etat"></p></div>` : ''}
      ${admin && attente.length ? `<h3 class="titre-groupe">Demandes à valider (${attente.length})</h3>${attente.map((m) => `
        <div class="carte demande"><div class="flex1"><b>${esc(m.prenom)}</b>${listeEnfants(m).map((e) => `<small>${esc(resumeEnfant(e))} (${esc(e.ecole)})</small>`).join('') || '<small>Enfant non précisé</small>'}<small>Demande ${quand(m.cree)}</small></div>
        <button class="btn petit-btn" data-act="valider" data-id="${m.user_id}">Valider</button>
        <button class="btn secondaire petit-btn" data-act="refuser" data-id="${m.user_id}">Refuser</button></div>`).join('')}` : ''}
      <details class="carte" ${window.matchMedia('(display-mode: standalone)').matches ? '' : 'open'}><summary><b>Installer l'appli sur le téléphone</b></summary>
        ${ios ? `<ol><li>Ouvre ce lien dans <b>Safari</b>.</li><li>Touche le bouton Partager (carré avec une flèche).</li><li>Choisis « Sur l'écran d'accueil ».</li></ol>`
              : `<ol><li>Ouvre ce lien dans <b>Chrome</b>.</li><li>Touche le menu ⋮ en haut à droite.</li><li>Choisis « Installer l'application » ou « Ajouter à l'écran d'accueil ».</li></ol>`}
        <button class="btn secondaire" data-act="partager">Partager le lien de l'appli</button></details>
      <div class="ligne-titre"><h3 class="titre-groupe">Membres (${valides.length})</h3>
        <div class="puces">${[['parent', 'Par parent'], ['classe', 'Par classe']].map(([k, l]) => `<button class="puce ${etat.vueMembres === k ? 'actif' : ''}" data-vue="${k}">${l}</button>`).join('')}</div></div>
      ${etat.vueMembres === 'classe' ? parClasse(valides) : `<div class="membres">${valides.map((m) => `<div class="membre"><span class="avatar" style="background:${couleurNom(m.prenom)}">${esc(m.prenom[0].toUpperCase())}</span>
        <span class="flex1">${esc(m.prenom)}${listeEnfants(m).map((e) => `<small class="bloc">${esc(resumeEnfant(e))}</small>`).join('')}</span>
        ${admin && m.user_id !== me.user_id ? `<button class="lien-btn rouge" data-act="retirer" data-id="${m.user_id}">Retirer</button>` : ''}</div>`).join('')}</div>`}
      ${admin ? `<h3 class="titre-groupe">Réglages</h3>
        <form id="f-codes" class="carte pile">
          <label>Code d'invitation des parents<input name="code_invitation" value="${esc(reglages.code_invitation || '')}" class="code"></label>
          <input type="hidden" name="code_admin" value="${esc(reglages.code_admin || '')}">
          <button class="btn secondaire">Enregistrer le code</button></form>
        ${store.mode === 'enligne' && /^emmanuelle/i.test((me.prenom || '').trim()) ? `<h3 class="titre-groupe">WhatsApp</h3>
        ${boutonImportWA('f-wa')}
        <button class="btn secondaire" data-act="charger-historique">Recharger l'historique repris des vidéos</button><p class="petit" id="imp"></p>
        <details class="carte aide"><summary><b>Comment ?</b></summary>
          <b>Importer les nouveaux messages de WhatsApp</b>
          <ol>
            <li><b>Android, le plus rapide</b> : dans WhatsApp, ouvre le groupe, ⋮, Plus, « Exporter la discussion », « Sans médias », puis choisis <b>P&amp;M Curie</b> dans la liste. L'import se lance tout seul.</li>
            <li><b>iPhone</b> : touche le nom du groupe, « Exporter la discussion », « Sans médias », « Enregistrer dans Fichiers ». Reviens ici, touche « Importer la discussion WhatsApp » et choisis le fichier.</li>
            <li>« Inclure les médias » récupère aussi les photos et documents, mais c'est plus long.</li>
            <li>À refaire quand tu veux : seuls les messages nouveaux sont ajoutés, jamais en double. Ils sont rangés dans le bon sujet, sinon dans « Autres messages WhatsApp ».</li>
          </ol>
          <b>Historique repris des vidéos</b>
          <ol>
            <li>Il contient les sujets, votes, dates et documents de septembre à novembre. On peut le relancer sans créer de doublon.</li>
          </ol>
          <b>Les parents</b>
          <ol>
            <li>Un parent qui entre le bon code arrive directement dans le groupe.</li>
            <li>Si quelqu'un ne devrait pas être là, touche « Retirer » à côté de son nom. Change aussi le code parents ci-dessus si besoin.</li>
            <li>Chaque parent peut retirer quelqu'un du groupe ou changer le code d'invitation.</li>
          </ol>
        </details>` : ''}` : ''}
      <div class="note">${ico('cadenas', 20)}<span>Accès par code d'invitation. Fermeture et effacement de toutes les données le 31 décembre 2027 (dans ${jours} jours).</span></div>
      <p class="petit centre">Version ${VERSION}</p>
      ${store.mode === 'demo' ? `<button class="btn secondaire" data-act="reset-demo">Réinitialiser la démo</button>` : ''}
    </div></div>${nav('groupe')}`;
  const fc = document.getElementById('f-codes');
  const fwa = document.getElementById('f-wa');
  if (fwa) brancherImportWA('f-wa');
  const bn = document.getElementById('b-notif');
  if (bn) bn.onclick = async () => {
    const et = document.getElementById('notif-etat'); bn.disabled = true;
    try {
      if (bn.dataset.on === '1') { await store.desactiverNotifications(); toast('Notifications coupées.'); }
      else { await store.activerNotifications(); toast('Notifications activées.'); }
      pageGroupe();
    } catch (e) { et.textContent = e.message; bn.disabled = false; }
  };
  if (fc) fc.onsubmit = async (ev) => { ev.preventDefault(); const f = Object.fromEntries(new FormData(fc)); await store.changerReglages({ code_invitation: f.code_invitation.trim().toUpperCase(), code_admin: f.code_admin.trim().toUpperCase() }); toast('Code enregistré.'); };
  $app.querySelectorAll('[data-vue]').forEach((b) => b.onclick = () => { etat.vueMembres = b.dataset.vue; pageGroupe(); });
  brancherActions(null, null, [], []);
}

// Même maîtresse ou même maître = même classe (casse, accents, « Mme », « M. », « Madame »… ignorés)
const cleEnseignant = (n) => (n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\b(mme|mlle|mr|m|madame|monsieur|mademoiselle|maitresse|maitre|mrs)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
function parClasse(valides) {
  const ordre = [...NIVEAUX['Maternelle'], ...NIVEAUX['Élémentaire']];
  const classes = {};
  valides.forEach((m) => listeEnfants(m).forEach((e) => {
    const k = cleEnseignant(e.enseignant) || `?${e.niveau}`;
    const c = (classes[k] = classes[k] || { niveaux: new Set(), ecole: e.ecole, noms: {}, parents: [] });
    c.niveaux.add(e.niveau); c.noms[e.enseignant] = (c.noms[e.enseignant] || 0) + 1;
    c.parents.push({ parent: m.prenom, enfant: e.prenom, niveau: e.niveau });
  }));
  const l = Object.values(classes).map((c) => {
    const niveaux = [...c.niveaux].sort((a, b) => ordre.indexOf(a) - ordre.indexOf(b));
    const nom = Object.entries(c.noms).sort((a, b) => b[1] - a[1])[0][0] || 'Enseignant non précisé';
    return { ...c, niveaux, nom, rang: ordre.indexOf(niveaux[0]) };
  }).sort((a, b) => a.rang - b.rang || a.nom.localeCompare(b.nom));
  if (!l.length) return '<p class="petit">Aucun enfant renseigné.</p>';
  return ['Maternelle', 'Élémentaire'].map((ec) => {
    const c = l.filter((x) => x.ecole === ec); if (!c.length) return '';
    return `<h3 class="titre-groupe">${ec}</h3>${c.map((x) => `<div class="carte classe"><div class="rangee"><b class="flex1">${esc(x.nom)}</b><span class="etiq">${esc(x.niveaux.join('-'))}</span><span class="etiq">${x.parents.length} enfant${x.parents.length > 1 ? 's' : ''}</span></div>
      <div class="liste-classe">${x.parents.sort((p, q) => p.enfant.localeCompare(q.enfant)).map((p) => `<div class="ligne-classe"><span class="avatar petit" style="background:${couleurNom(p.parent)}">${esc(p.parent[0].toUpperCase())}</span>
        <span class="flex1"><b>${esc(p.enfant)}</b>${x.niveaux.length > 1 ? ` <small>${esc(p.niveau)}</small>` : ''}<small class="bloc">${esc(p.parent)}</small></span></div>`).join('')}</div></div>`).join('')}`;
  }).join('');
}

/* ---------------------------------------------------------- actions */
function brancherActions(sujetId, sujet, votes, docs) {
  $app.querySelectorAll('[data-vote]').forEach((carte) => {
    const v = votes.find((x) => x.id === carte.dataset.vote);
    carte.querySelectorAll('[data-opt]').forEach((b) => b.onclick = async () => {
      const i = +b.dataset.opt;
      let choix = [...v.mes_choix];
      if (v.multiple) choix = choix.includes(i) ? choix.filter((x) => x !== i) : [...choix, i];
      else choix = [i];
      await store.voter(v.id, choix);
    });
  });
  $app.querySelectorAll('[data-act]').forEach((b) => b.onclick = async () => {
    const a = b.dataset.act, id = b.dataset.id;
    if (a === 'edit-sujet') modalSujet(sujet);
    if (a === 'edit-retenir') {
      ouvrirModal(`<h2>À retenir</h2><form id="f-ret" class="pile"><textarea name="t" rows="5">${esc(sujet.a_retenir || '')}</textarea><button class="btn">Enregistrer</button></form>`);
      document.getElementById('f-ret').onsubmit = async (ev) => { ev.preventDefault(); await store.majSujet(sujet.id, { a_retenir: ev.target.t.value.trim() }); fermerModal(); };
    }
    if (a === 'menu-plus') {
      ouvrirModal(`<h2>Ajouter</h2><div class="pile">
        <button class="btn secondaire" id="m-vote">${ico('vote', 18)} Un vote</button>
        <button class="btn secondaire" id="m-doc">${ico('docs', 18)} Un document ou une photo</button>
        <button class="btn secondaire" id="m-evt">${ico('agenda', 18)} Une date</button></div>`);
      document.getElementById('m-vote').onclick = () => modalVote(sujetId);
      document.getElementById('m-doc').onclick = () => modalDocument({ sujet: sujetId });
      document.getElementById('m-evt').onclick = () => modalEvenement({ sujet: sujetId });
    }
    if (a === 'sugg-ok') { const s = etat.suggestion; modalEvenement({ sujet: s.sujet, date: s.date, titre: s.titre || '', source: 'Repéré dans un message' }); }
    if (a === 'sugg-non') { etat.suggestion = null; rendre(); }
    if (a === 'ajout-doc') modalDocument({ sujet: sujetId || undefined });
    if (a === 'ajout-evt') modalEvenement({ sujet: sujetId || undefined });
    if (a === 'ouvrir-doc') { const d = docs.find((x) => x.id === id); if (d) ouvrirDoc(d); }
    if (a === 'nouvelle-version') modalDocument({ famille: b.dataset.famille, sujet: b.dataset.sujet, titre: b.dataset.titre });
    if (a === 'rapatrier') modalDocument({ famille: b.dataset.famille, sujet: b.dataset.sujet, titre: b.dataset.titre, remplace: id });
    if (a === 'evt-confirmer') await store.majEvenement(id, { statut: 'confirme' });
    if (a === 'evt-suppr' && await confirmer('Supprimer cette date ?')) await store.supprimerEvenement(id);
    if (a === 'evt-ics') { const e = (await store.evenements()).find((x) => x.id === id); telechargerIcs(e); }
    if (a === 'mes-enfants') modalMesEnfants();
    if (a === 'valider') await store.changerStatut(id, 'valide');
    if (a === 'refuser') await store.changerStatut(id, 'refuse');
    if (a === 'retirer') {
      const m = (await store.membres()).find((x) => x.user_id === id);
      const nom = m ? m.prenom : 'ce parent';
      if (await confirmer(`Retirer ${nom} du groupe ?`, { detail: `${nom} n'aura plus accès à l'appli.`, oui: `Oui, retirer ${nom}`, danger: true })) { await store.changerStatut(id, 'refuse'); toast(`${nom} a été retiré du groupe.`); }
    }
    if (a === 'partager') {
      const url = location.origin + location.pathname;
      if (navigator.share) navigator.share({ title: CONFIG.nomEcole, text: 'Le groupe des parents d\'élèves', url }).catch(() => {});
      else { navigator.clipboard?.writeText(url); toast('Lien copié : ' + url); }
    }
    if (a === 'importer') {
      const p = document.getElementById('imp'); b.disabled = true;
      try { await store.importerHistorique((m) => (p.textContent = m)); p.textContent = 'Historique importé.'; }
      catch (e) { p.textContent = e.message; b.disabled = false; }
    }
    if (a === 'charger-historique') {
      if (etat.importEnCours) return; etat.importEnCours = true;
      const p = document.getElementById('imp'); b.disabled = true;
      try { const bilan = await chargerHistorique((m) => { const q = document.getElementById('imp'); if (q) q.textContent = m; }); ouvrirModal(`<h2>Historique</h2><p>${esc(bilan)}</p><button class="btn" onclick="location.hash='#sujets';this.closest('.modale').remove()">Voir les sujets</button>`); }
      catch (e) { const q = document.getElementById('imp'); if (q) q.textContent = e.message; b.disabled = false; }
      finally { etat.importEnCours = false; }
    }
    if (a === 'reset-demo' && await confirmer('Effacer la démo et repartir des données de départ ?')) { store.reset(); location.hash = ''; location.reload(); }
  });
}

function modalVote(sujetId) {
  const dans = new Date(Date.now() + 3 * 864e5); dans.setHours(20, 0, 0, 0);
  const loc = new Date(dans.getTime() - dans.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  ouvrirModal(`<h2>Nouveau vote</h2><form id="f-vote" class="pile">
    <label>Question<input name="question" required maxlength="120" placeholder="Quand se réunir ?"></label>
    <div class="pile" id="opts"><label>Choix 1<input name="o" required></label><label>Choix 2<input name="o" required></label></div>
    <button type="button" class="lien-btn" id="add-opt">+ Ajouter un choix</button>
    <label class="case"><input type="checkbox" name="multiple" checked> Plusieurs choix possibles</label>
    <label>Clôture<input type="datetime-local" name="cloture" value="${loc}" required></label>
    <button class="btn">Lancer le vote</button></form>`);
  document.getElementById('add-opt').onclick = () => {
    const n = document.querySelectorAll('#opts input').length + 1;
    document.getElementById('opts').insertAdjacentHTML('beforeend', `<label>Choix ${n}<input name="o"></label>`);
  };
  document.getElementById('f-vote').onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    await store.creerVote({ sujet_id: sujetId, question: fd.get('question'), options: fd.getAll('o').map((x) => x.trim()).filter(Boolean),
      multiple: !!fd.get('multiple'), cloture: new Date(fd.get('cloture')).toISOString() });
    fermerModal();
  };
}

/* ---------------------------------------------------------- historique WhatsApp */
async function importer(corps, progres) {
  for (let essai = 0; essai < 30; essai++) {
    const r = await store.api('POST', '/import', corps);
    if (!r.attendre) return r;
    progres && progres('Un autre chargement se termine, je patiente…');
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  throw new Error('Le chargement précédent ne se termine pas. Réessaie dans une minute.');
}
async function dechiffrer(enveloppe, code) {
  const d = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  const cle = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: d(enveloppe.sel), iterations: 200000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d(enveloppe.iv) }, cle, d(enveloppe.donnees))));
}
async function chargerHistorique(progres) {
  progres('Téléchargement…');
  const r = await fetch('historique.chiffre.json?v=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error("Fichier d'historique introuvable.");
  const enveloppe = await r.json();
  let h = null;
  const code = (await store.reglages()).code_admin;
  try { h = await dechiffrer(enveloppe, code); } catch (e) {
    const saisi = await demanderTexte("Code de l'historique");
    if (!saisi) throw new Error('Chargement annulé.');
    try { h = await dechiffrer(enveloppe, saisi.trim().toUpperCase()); } catch (e2) { throw new Error('Code incorrect.'); }
  }
  progres('Sujets, messages, votes et dates…');
  const r0 = await importer({ ...h, documents: [] }, progres);
  const idDe = r0.ids;
  let n = 0, nDocs = 0;
  for (const d of h.documents) {
    n++; progres(`Documents ${n}/${h.documents.length}…`);
    const r = await store.api('POST', '/import/document', { sujet_id: idDe[d.sujet], famille: d.famille, titre: d.titre, type: d.type, nom_fichier: d.nom_fichier || null,
      mime: d.mime || null, contenu: d.contenu || null, url: d.url || null, texte: d.texte || '', auteur: d.auteur || '' });
    if (!r.deja) nDocs++;
  }
  await store.rafraichir();
  const total = (r0.messages || 0) + (r0.autres || 0) + nDocs;
  return total ? `${total} élément${total > 1 ? 's' : ''} ajouté${total > 1 ? 's' : ''} ou mis à jour (${r0.messages || 0} message${r0.messages > 1 ? 's' : ''}, ${r0.autres || 0} vote${r0.autres > 1 ? 's' : ''} ou date${r0.autres > 1 ? 's' : ''}, ${nDocs} document${nDocs > 1 ? 's' : ''}).` : 'Rien de nouveau : tout était déjà à jour.';
}
async function lancerImportWA(fichiers) {
  ouvrirModal(`<h2>Import WhatsApp</h2><p id="imp-modal">Lecture du fichier…</p>`);
  const maj = (m) => { const q = document.getElementById('imp-modal'); if (q) q.textContent = m; };
  try {
    const r = await importerWhatsApp(fichiers, maj);
    ouvrirModal(`<h2>Import terminé</h2><p>${esc(r)}</p><button class="btn" id="b-imp-ok">Continuer</button>`);
    await new Promise((ok) => { document.getElementById('b-imp-ok').onclick = ok; });
    fermerModal();
    await proposerDates(importerWhatsApp.textes || [], 'la discussion WhatsApp');
  } catch (e) { ouvrirModal(`<h2>Import impossible</h2><p>${esc(e.message)}</p>`); }
}
const boutonImportWA = (id) => `<label class="btn">${ico('docs', 20)}Importer la discussion WhatsApp<input type="file" accept=".txt,.zip,text/plain,application/zip,image/*,application/pdf" multiple id="${id}" hidden></label>`;
const brancherImportWA = (id) => { const f = document.getElementById(id); if (f) f.onchange = async () => { const l = [...f.files]; f.value = ''; if (l.length) await lancerImportWA(l); }; };

async function importerWhatsApp(fichiers, progres) {
  progres('Lecture du fichier…');
  const liste = [].concat(fichiers).filter(Boolean);
  const fichier = liste.find((f) => /\.zip$/i.test(f.name) || (f.type || '').includes('zip')) || liste.find((f) => /\.txt$/i.test(f.name) || f.type === 'text/plain');
  if (!fichier) throw new Error("Aucune discussion WhatsApp (.txt ou .zip) dans ce partage.");
  let texte, medias = {};
  if (/\.zip$/i.test(fichier.name) || (fichier.type || '').includes('zip')) ({ texte, medias } = await ouvrirZip(fichier));
  else texte = await fichier.text();
  for (const f of liste) if (f !== fichier) medias[f.name.split('/').pop()] = { async: async () => f };
  const msgs = lireExport(texte);
  if (!msgs.length) throw new Error("Ce fichier n'est pas un export de discussion WhatsApp.");
  const existants = await store.sujets();
  const sujets = {}, tuples = [];
  const cleSujet = (titre) => {
    if (!sujets[titre]) { const e = existants.find((x) => x.titre === titre); sujets[titre] = e ? { id: e.id, titre } : { id: 'wa-' + Object.keys(sujets).length, titre, ...(titre === SUJET_DIVERS.titre ? SUJET_DIVERS : { illu: 'bulle', couleur: 'menthe' }) }; }
    return sujets[titre].id;
  };
  for (const m of msgs) {
    if (m.vide || !m.texte) continue;
    tuples.push([cleSujet(classer(m.texte)), m.auteur, m.date.toISOString(), m.texte, await cleMessage(m)]);
  }
  let ajoutes = 0, ids = {};
  for (let i = 0; i < tuples.length; i += 300) {
    progres(`Messages ${Math.min(i + 300, tuples.length)}/${tuples.length}…`);
    const lot = tuples.slice(i, i + 300);
    const sujetsLot = Object.values(sujets).filter((s) => lot.some((t) => t[0] === s.id));
    const r = i > 0 ? await store.api('POST', '/import', { sujets: sujetsLot, messages: lot, suite: true }) : await importer({ sujets: sujetsLot, messages: lot }, progres);
    ajoutes += r.messages || 0; Object.assign(ids, r.ids);
  }
  // Photos et documents joints (export « avec médias »)
  const joints = msgs.filter((m) => m.fichier && medias[m.fichier]);
  // Une photo sans texte va dans le sujet du message qui la précède (moins de 15 min), sinon dans « Autres »
  const sujetDe = (m) => {
    if (m.texte) return classer(m.texte);
    const i = msgs.indexOf(m);
    for (let k = i - 1; k >= 0; k--) { if (m.date - msgs[k].date > 15 * 60000) break; if (msgs[k].texte && !msgs[k].vide) return classer(msgs[k].texte); }
    return SUJET_DIVERS.titre;
  };
  const manquants = [...new Set(joints.map(sujetDe))].filter((t) => !ids[cleSujet(t)] && !existants.find((x) => x.titre === t));
  if (manquants.length) Object.assign(ids, (await store.api('POST', '/import', { sujets: manquants.map((t) => sujets[t]), messages: [], suite: true })).ids);
  let nDocs = 0, n = 0;
  for (const m of joints) {
    n++; progres(`Pièces jointes ${n}/${joints.length}…`);
    let blob = await medias[m.fichier].async('blob'); let nom = m.fichier;
    const ext = nom.split('.').pop().toLowerCase();
    const mime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf',
      doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }[ext] || 'application/octet-stream';
    blob = new Blob([blob], { type: mime });
    if (mime.startsWith('image/')) { blob = await reduireImage(blob); nom = nom.replace(/\.\w+$/, '') + '.jpg'; }
    if (blob.size > 4 * 1024 * 1024) continue;
    const titre = sujetDe(m);
    const sid = ids[cleSujet(titre)] || existants.find((x) => x.titre === titre)?.id;
    if (!sid) continue;
    const r = await store.api('POST', '/import/document', { sujet_id: sid, famille: 'wa-' + m.fichier, titre: `Photo de ${m.auteur} (${m.date.toLocaleDateString('fr-FR')})`.replace('Photo', mime.startsWith('image/') ? 'Photo' : 'Document'),
      type: 'fichier', nom_fichier: nom, mime: blob.type, contenu: await blobVersDataUrl(blob), texte: m.texte, auteur: m.auteur, cree: m.date.toISOString() });
    if (!r.deja) nDocs++;
  }
  await store.rafraichir();
  const sujetsFinal = await store.sujets();
  importerWhatsApp.textes = tuples.map((t) => ({ texte: t[3], ref: t[2], sujet_id: ids[t[0]] || sujetsFinal.find((x) => x.titre === Object.values(sujets).find((y) => y.id === t[0])?.titre)?.id })).filter((x) => x.sujet_id);
  return `${ajoutes} nouveau${ajoutes > 1 ? 'x' : ''} message${ajoutes > 1 ? 's' : ''} sur ${tuples.length} lus${ajoutes < tuples.length ? ' (les autres étaient déjà là)' : ''}${joints.length ? `, ${nDocs} pièce${nDocs > 1 ? 's' : ''} jointe${nDocs > 1 ? 's' : ''} ajoutée${nDocs > 1 ? 's' : ''}` : ''}.`;
}
function demanderTexte(question) {
  return new Promise((res) => {
    ouvrirModal(`<h2>${esc(question)}</h2><form id="f-txt" class="pile"><input name="t" class="code" autocomplete="off"><button class="btn">Valider</button></form>`);
    document.getElementById('f-txt').onsubmit = (ev) => { ev.preventDefault(); const v = ev.target.t.value; fermerModal(); res(v); };
  });
}

/* ---------------------------------------------------------- modale */
function ouvrirModal(html) {
  fermerModal();
  const m = document.createElement('div');
  m.className = 'modale';
  m.innerHTML = `<div class="feuille" role="dialog" aria-modal="true"><button class="fermer" aria-label="Fermer">${ico('fermer', 20)}</button>${html}</div>`;
  m.onclick = (e) => { if (e.target === m) fermerModal(); };
  m.querySelector('.fermer').onclick = fermerModal;
  document.body.appendChild(m);
  const f = m.querySelector('input:not([type=hidden]):not([type=radio]),textarea'); if (f) setTimeout(() => f.focus(), 50);
}
function confirmer(question, o = {}) {
  return new Promise((res) => {
    ouvrirModal(`<h2>${esc(question)}</h2>${o.detail ? `<p>${esc(o.detail)}</p>` : ''}<div class="pile"><button class="btn secondaire" id="c-non">Annuler</button><button class="btn ${o.danger ? 'danger' : ''}" id="c-oui">${esc(o.oui || 'Oui')}</button></div>`);
    let fini = false;
    const fin = (v) => { if (fini) return; fini = true; fermerModal(); res(v); };
    document.getElementById('c-oui').onclick = () => fin(true);
    document.getElementById('c-non').onclick = () => fin(false);
    const croix = document.querySelector('.modale [data-fermer], .modale .fermer'); if (croix) croix.addEventListener('click', () => fin(false));
  });
}
function toast(t) {
  const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = t;
  document.body.appendChild(d); setTimeout(() => d.remove(), 3000);
}
function fermerModal() { const ouverte = document.querySelector('.modale'); document.querySelectorAll('.modale').forEach((m) => m.remove()); if (ouverte && etat.aRendre) { etat.aRendre = false; setTimeout(rendre, 0); } }

function illuEcole() {
  return `<svg width="100%" height="190" viewBox="0 0 390 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <circle cx="320" cy="52" r="26" fill="#F9B233"/><path d="M0 160 Q90 130 190 150 T390 140 V190 H0Z" fill="#DDF4FA"/>
    <rect x="120" y="78" width="150" height="84" rx="6" fill="#fff" stroke="#1F1B3D" stroke-width="2.5"/>
    <path d="M108 82 L195 38 L282 82Z" fill="#E8448C" stroke="#1F1B3D" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="195" cy="64" r="9" fill="#F8F6FD" stroke="#1F1B3D" stroke-width="2"/><path d="M195 58 V64 H200" stroke="#1F1B3D" stroke-width="2" fill="none" stroke-linecap="round"/>
    <rect x="138" y="96" width="24" height="22" rx="3" fill="#DDF4FA" stroke="#1F1B3D" stroke-width="2"/><rect x="228" y="96" width="24" height="22" rx="3" fill="#DDF4FA" stroke="#1F1B3D" stroke-width="2"/>
    <rect x="181" y="118" width="28" height="44" rx="3" fill="#5B3FE0" stroke="#1F1B3D" stroke-width="2"/>
    <rect x="166" y="97" width="58" height="18" rx="3" fill="#F9B233" stroke="#1F1B3D" stroke-width="2"/><text x="195" y="110.5" text-anchor="middle" font-family="Fredoka, Nunito, sans-serif" font-size="12" font-weight="600" letter-spacing="1" fill="#1F1B3D">ÉCOLE</text>
    <circle cx="70" cy="132" r="22" fill="#2FB4D6" stroke="#1F1B3D" stroke-width="2.5"/><rect x="67" y="150" width="6" height="16" fill="#1F1B3D"/>
    <circle cx="318" cy="138" r="16" fill="#2FB4D6" stroke="#1F1B3D" stroke-width="2.5"/><rect x="315" y="150" width="6" height="14" fill="#1F1B3D"/></svg>`;
}

const VERSION = window.VERSION_APPLI || '';
demarrer();
