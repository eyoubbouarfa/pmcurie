// Illustrations, couleurs, dates.

export const COULEURS = { peche: '#F2DEDD', menthe: '#DCE8F0', lavande: '#E3E5EF', beurre: '#F7EBC8' };

const S = 'stroke="#2E3348" stroke-width="2" stroke-linejoin="round"';
const ILLUS = {
  doc: `<rect x="8" y="18" width="52" height="40" rx="5" fill="#fff" ${S}/><path d="M16 30h36M16 38h28M16 46h20" ${S} stroke-linecap="round"/><circle cx="62" cy="16" r="12" fill="#E6C978" ${S}/><path d="M62 10v7M62 21v1" stroke="#2E3348" stroke-width="2.5" stroke-linecap="round"/>`,
  mairie: `<path d="M10 28 L40 10 L70 28Z" fill="#C98585" ${S}/><rect x="14" y="28" width="52" height="28" fill="#fff" ${S}/><path d="M24 34v16M34 34v16M46 34v16M56 34v16" ${S}/><rect x="8" y="56" width="64" height="5" rx="2" fill="#5B6587" ${S}/><path d="M40 10V2l8 3-8 3" fill="#E6C978" ${S}/>`,
  horloge: `<circle cx="34" cy="34" r="24" fill="#fff" ${S}/><path d="M34 20v14l10 6" stroke="#2E3348" stroke-width="2.5" stroke-linecap="round" fill="none"/><rect x="54" y="8" width="20" height="16" rx="3" fill="#5B6587" ${S}/><path d="M58 16h12" stroke="#fff" stroke-width="2"/>`,
  portail: `<rect x="10" y="16" width="60" height="42" rx="4" fill="#fff" ${S}/><path d="M22 16v42M34 16v42M46 16v42M58 16v42" ${S}/><circle cx="62" cy="14" r="11" fill="#E6C978" ${S}/><path d="M62 9v5l3 2" stroke="#2E3348" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  billes: `<circle cx="22" cy="40" r="12" fill="#5B6587" ${S}/><circle cx="44" cy="44" r="10" fill="#C98585" ${S}/><circle cx="58" cy="26" r="9" fill="#E6C978" ${S}/><circle cx="34" cy="20" r="7" fill="#B4C5DD" ${S}/><path d="M18 36a5 5 0 0 1 6-3" stroke="#fff" stroke-width="2" fill="none"/>`,
  cour: `<rect x="6" y="10" width="68" height="48" rx="6" fill="#D5E3EC" ${S}/><path d="M14 46 Q30 30 46 42 T70 30" stroke="#BFA381" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="24" cy="24" r="8" fill="#A9C6D8" ${S}/><circle cx="56" cy="22" r="6" fill="#A9C6D8" ${S}/>`,
  soleil: `<circle cx="40" cy="30" r="14" fill="#E6C978" ${S}/><path d="M40 6v6M40 48v6M16 30h6M58 30h6M23 13l4 4M53 43l4 4M57 13l-4 4M27 43l-4 4" stroke="#2E3348" stroke-width="2.5" stroke-linecap="round"/><rect x="18" y="52" width="10" height="8" rx="2" fill="#fff" ${S}/>`,
  bulle: `<path d="M44 30h26a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6h-4v6l-8-6H44a6 6 0 0 1-6-6V36a6 6 0 0 1 6-6z" fill="#E6C978" ${S}/><path d="M8 10h40a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H24l-10 8v-8H8a6 6 0 0 1-6-6V16a6 6 0 0 1 6-6z" fill="#fff" ${S}/><text x="11" y="31" font-family="Fredoka, sans-serif" font-size="13" font-weight="600" fill="#2E3348">Hello</text><text x="50" y="49" font-family="Fredoka, sans-serif" font-size="11" font-weight="600" fill="#2E3348">Hi!</text>`,
  sapin: `<path d="M40 4 L58 28 H48 L62 48 H18 L32 28 H22Z" fill="#A9C6D8" ${S}/><rect x="36" y="48" width="8" height="10" fill="#BFA381" ${S}/><circle cx="34" cy="30" r="3" fill="#C98585"/><circle cx="46" cy="40" r="3" fill="#E6C978"/><circle cx="40" cy="20" r="2.5" fill="#E6C978"/>`,
  cahier: `<rect x="14" y="8" width="44" height="52" rx="4" fill="#fff" ${S}/><path d="M22 8v52" ${S}/><path d="M28 22h22M28 30h22M28 38h14" stroke="#2E3348" stroke-width="2" stroke-linecap="round"/><path d="M60 14l8 4-14 30-8-4z" fill="#E6C978" ${S}/>`,
  groupe: `<circle cx="24" cy="24" r="9" fill="#E6C978" ${S}/><path d="M8 56a16 16 0 0 1 32 0z" fill="#C98585" ${S}/><circle cx="54" cy="26" r="8" fill="#B4C5DD" ${S}/><path d="M40 56a14 14 0 0 1 28 0z" fill="#5B6587" ${S}/>`,
  ecole: `<rect x="18" y="26" width="44" height="30" rx="3" fill="#fff" ${S}/><path d="M12 28 L40 10 L68 28Z" fill="#C98585" ${S}/><rect x="35" y="40" width="10" height="16" fill="#5B6587" ${S}/><circle cx="40" cy="22" r="4" fill="#F8F5EE" ${S}/>`,
};
export const ILLU_CLES = Object.keys(ILLUS);
export function illu(cle, w = 80, h = 64) {
  return `<svg width="${w}" height="${h}" viewBox="0 0 80 64" aria-hidden="true">${ILLUS[cle] || ILLUS.doc}</svg>`;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtJour = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtHeure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const fmtLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
export const jour = (d) => fmtJour.format(new Date(d));
export const heure = (d) => fmtHeure.format(new Date(d));
export const jourLong = (d) => fmtLong.format(new Date(d));
export function quand(d) {
  const t = new Date(d), n = new Date();
  const diff = (n - t) / 60000;
  if (diff < 1) return "à l'instant";
  if (diff < 60) return `il y a ${Math.round(diff)} min`;
  if (t.toDateString() === n.toDateString()) return heure(t);
  return jour(t);
}

// Détection des dates dans un texte libre (« mardi 1er décembre à 17h30 », « 18 nov à 17h30 », « 11/03 »)
const MOIS = { janv: 0, janvier: 0, fev: 1, fevr: 1, fevrier: 1, mars: 2, avr: 3, avril: 3, mai: 4, juin: 5, juil: 6, juillet: 6, aout: 7, sept: 8, septembre: 8, oct: 9, octobre: 9, nov: 10, novembre: 10, dec: 11, decembre: 11 };
const sansAccent = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function detecterDates(texte, ref = new Date()) {
  const t = sansAccent(texte);
  const res = [];
  const re1 = /(?:(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\s+)?(1er|\d{1,2})\s+(janvier|janv|fevrier|fevr|fev|mars|avril|avr|mai|juin|juillet|juil|aout|septembre|sept|octobre|oct|novembre|nov|decembre|dec)\.?(?:\s+(20\d\d))?(?:\s*(?:a|,|-)?\s*(?:partir de\s+)?(\d{1,2})\s*h\s*(\d{2})?)?/g;
  const re2 = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?:\s*(?:a|,)?\s*(\d{1,2})\s*h\s*(\d{2})?)?/g;
  let m;
  while ((m = re1.exec(t))) {
    const j = m[2] === '1er' ? 1 : +m[2];
    res.push(construire(j, MOIS[m[3]], m[4] ? +m[4] : null, m[5], m[6], ref, m[0]));
  }
  while ((m = re2.exec(t))) {
    const j = +m[1], mo = +m[2] - 1;
    if (mo < 0 || mo > 11 || j < 1 || j > 31) continue;
    const an = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null;
    res.push(construire(j, mo, an, m[4], m[5], ref, m[0]));
  }
  const vus = new Set();
  return res.filter((r) => r && !vus.has(r.date.toISOString()) && vus.add(r.date.toISOString()));
}
function construire(j, mo, an, h, mi, ref, brut) {
  if (mo == null) return null;
  let annee = an || ref.getFullYear();
  let d = new Date(annee, mo, j, h ? +h : 9, mi ? +mi : 0);
  if (!an && d < new Date(ref.getTime() - 120 * 864e5)) d = new Date(annee + 1, mo, j, h ? +h : 9, mi ? +mi : 0);
  if (isNaN(d)) return null;
  return { date: d, avecHeure: !!h, brut };
}
