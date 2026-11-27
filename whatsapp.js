// Lecture d'un export WhatsApp (« Exporter la discussion », avec ou sans médias)
// Formats Android et iPhone, en français. Chaque message reçoit une clé unique :
// on peut donc importer le même groupe autant de fois qu'on veut, seuls les nouveaux messages entrent.

const LIGNE = /^[‎‏]?\[?(\d{1,2})\/(\d{1,2})\/(\d{2,4})[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\]?\s*(?:-\s*)?([^:]{1,60}?):\s?([\s\S]*)$/;
const JOINT = [/^[‎]?<pi[eè]ce jointe\s*:\s*(.+?)>$/i, /^[‎]?(.+?\.(?:jpe?g|png|webp|gif|pdf|docx?|xlsx?|pptx?))\s*\((?:fichier joint|file attached)\)$/i];
const DEBUT = /^[\u200e\u200f]?\[?\d{1,2}\/\d{1,2}\/\d{2,4}[,\s]+\d{1,2}:\d{2}/;
const SYSTEME = /\b(a|ont|avez) (ajouté|changé|créé|retiré|quitté|rejoint|supprimé|épinglé|modifié)\b|\bvous\b.*\b(chiffr|sécuris)/i;
const IGNORE = /^[‎]?<(?:médias omis|media omitted|image absente|vidéo absente|ce message a été supprimé)>$|^Ce message a été supprimé|^Vous avez supprimé ce message|^null$/i;

// Classement automatique : mots-clés → titre du sujet (les sujets existants sont retrouvés par leur titre)
const THEMES = [
  ['Réunion avec la mairie', /mairie|\bmaire\b|municipal|guy ollier|maison des sports/i],
  ['Semaine de 4 jours', /4 jours|quatre jours|semaine de 4|rythmes? scolaire/i],
  ['Retards et règlement intérieur', /retard|règlement|reglement|8h45|portail/i],
  ['Périscolaire, jeux et billes', /p[ée]risco|billes?\b|floriane|jouets?|garderie|cantine/i],
  ['Projet de la cour', /\bcour\b|végétalis|vegetalis|maîtrise d.?[œo]euvre|arbres?\b|esquisse/i],
  ['Chaleur dans les classes', /chaleur|canicule|ventilat|température|temperature|clim/i],
  ['Anglais et langues', /anglais|langues?\b|kokoro|assistant\(?e?\)? de langue|emile/i],
  ["Sapins et marché d'hiver", /sapin|marché d.hiver|marche d.hiver|couronne|nordmann|noël|noel/i],
  ['Classe de CP', /\bCP\b/],
  ["Conseil d'école élémentaire", /conseil d.?[ée]cole|\bconseil\b|directrice|ddEN/i],
  ["Vie de l'association", /élection|election|dépouillement|depouillement|\bAPE\b|bureau|liste|cotisation/i],
];
export const SUJET_DIVERS = { titre: 'Autres messages WhatsApp', illu: 'bulle', couleur: 'menthe' };

export function classer(texte) {
  for (const [titre, re] of THEMES) if (re.test(texte)) return titre;
  return SUJET_DIVERS.titre;
}

export function lireExport(contenu) {
  const lignes = contenu.replace(/\r\n?/g, '\n').split('\n');
  const msgs = [];
  for (const l of lignes) {
    const m = l.match(LIGNE);
    if (!m && DEBUT.test(l)) continue; // ligne système datée (« X a ajouté Y »)
    if (m && SYSTEME.test(m[7])) continue;
    if (m) {
      let [, j, mo, a, h, mi, se, auteur, texte] = m;
      a = a.length === 2 ? '20' + a : a;
      const date = new Date(+a, +mo - 1, +j, +h, +mi, +(se || 0));
      msgs.push({ date, auteur: masquer(auteur.replace(/^[~\u202f\u00a0\s]+/, '').trim()), texte: texte.trim() });
    } else if (msgs.length && l.trim()) {
      msgs[msgs.length - 1].texte += '\n' + l.trim();
    }
  }
  // Messages système (« X a ajouté Y ») : sans « Auteur: », déjà écartés par l'expression
  return msgs.map((m) => {
    const t = m.texte.replace(/[‎‏]/g, '').trim();
    let fichier = null;
    const lignes = t.split('\n');
    for (const re of JOINT) { const f = lignes[0].match(re); if (f) fichier = f[1].trim(); }
    const reste = fichier ? lignes.slice(1).join('\n').trim() : t;
    return { ...m, texte: reste, fichier, vide: (!reste && !fichier) || IGNORE.test(reste) };
  });
}

export async function cleMessage(m) {
  const brut = `wa|${m.date.toISOString()}|${m.auteur}|${m.texte}`;
  const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(brut));
  return 'wa-' + [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Ouvre un .zip d'export (texte + médias) avec JSZip, chargé à la demande
export async function ouvrirZip(fichier) {
  if (!window.JSZip) await new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'jszip.min.js';
    s.onload = ok; s.onerror = () => ko(new Error('Impossible de lire le fichier .zip.'));
    document.head.appendChild(s);
  });
  const zip = await window.JSZip.loadAsync(fichier);
  const txt = Object.values(zip.files).find((f) => !f.dir && /\.txt$/i.test(f.name));
  if (!txt) throw new Error("Aucune discussion (.txt) dans ce .zip.");
  const medias = {};
  Object.values(zip.files).forEach((f) => { if (!f.dir && f !== txt) medias[f.name.split('/').pop()] = f; });
  return { texte: await txt.async('string'), medias };
}

// Un auteur qui n'est pas dans les contacts apparaît comme un numéro : on le masque
function masquer(nom) {
  const chiffres = nom.replace(/\D/g, '');
  return /^[+\d\s\u00a0\u202f().-]{8,}$/.test(nom) && chiffres.length >= 8 ? `Parent ···${chiffres.slice(-2)}` : nom.slice(0, 40);
}
