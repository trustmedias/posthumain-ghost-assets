// Posthumain TV — référencement : données structurées (JSON-LD) des pages vidéo, de /tv et de /tv/home.
// Tout est écrit dans le « Code injection → head » des pages Ghost, entre deux marqueurs, sans toucher au reste.
import { ghost } from "./shared.ts";

export const SITE = "https://posthumain.com";
export const TAG_FILTER = "tag:hash-version-longue";
export const TV_PAGE_SLUG = "tv";
export const LANDING_SLUG = "tv-home";
export const LANDING_PATH = "/tv/home/";
const BUNNY_EMBED = "https://iframe.mediadelivery.net/embed";
const START = "<!-- ph-tv-seo:start -->";
const END = "<!-- ph-tv-seo:end -->";

export const THEME_LABELS: Record<string, string> = {
  ia: "Intelligence artificielle", energie: "Énergie & économie", vivant: "Santé & vivant",
  cerveau: "Cerveau", espace: "Espace", danger: "Cyber & risques",
};
export const SERIES_LABELS: Record<string, string> = {
  comment: "Comment ça marche", pourquoi: "Pourquoi…", etsi: "Et si…", cout: "Ce que ça coûte vraiment", futur: "Le futur",
};

export type Meta = {
  source: "youtube" | "bunny"; youtube: string; bunny: string; exclusive: boolean; until: string;
  theme: string; series: string; duration: number; was: string;
};

function attr(tag: string, name: string): string {
  const m = new RegExp(`data-${name}="([^"]*)"`).exec(tag);
  return m ? m[1] : "";
}
export function parseMeta(html: string): Meta {
  const tag = (/<div[^>]*class="ph-video-meta"[^>]*>/.exec(html || "") || [""])[0];
  const yt = attr(tag, "youtube") || ((/youtube(?:-nocookie)?\.com\/embed\/([A-Za-z0-9_-]{11})/.exec(html || "") || [])[1]) || "";
  const bn = attr(tag, "bunny");
  let dur = parseFloat(attr(tag, "duration")) || 0;
  if (dur && dur < 30) dur *= 60;
  const theme = attr(tag, "theme");
  const series = attr(tag, "series");
  return {
    source: attr(tag, "source") === "bunny" && /^\d+\/[A-Za-z0-9-]{8,}$/.test(bn) ? "bunny" : "youtube",
    youtube: yt, bunny: bn, exclusive: attr(tag, "exclusive") === "1", until: attr(tag, "until"),
    theme: THEME_LABELS[theme] ? theme : "ia", series: SERIES_LABELS[series] ? series : "",
    duration: Math.round(dur), was: attr(tag, "was"),
  };
}

export function isoDuration(sec: number): string {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return "PT" + (h ? `${h}H` : "") + (m ? `${m}M` : "") + (s || (!h && !m) ? `${s}S` : "");
}

// JSON dans un <script> : on neutralise « < » pour qu'aucun texte ne puisse fermer la balise
function ldScript(obj: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;
}
export function withSeoBlock(existing: string | null, block: string): string {
  const cur = existing || "";
  const re = new RegExp(`${START}[\\s\\S]*?${END}\\n?`, "g");
  const rest = cur.replace(re, "").trim();
  const mine = block ? `${START}\n${block}\n${END}` : "";
  return [mine, rest].filter(Boolean).join("\n");
}
// ---------------------------------------------------------------------------
// Voile de chargement des pages /tv et /tv/home (21/12/2026, Jonathan : « le temps que tout charge, on voit la page Ghost
// derrière, avec le titre Posthumain TV »). Comme /podcast : le thème Ghost est couvert dès le premier octet par un fond
// sombre et une roue ; posthumain-tv.js pose la classe phtv-pret sur <html> dès que l'application couvre l'écran.
// Si le script ne se charge jamais, le voile se lève tout seul au bout de 12 s (la page Ghost reste lisible).
// Les liens préparent les connexions dont l'application a besoin (polices, fonctions Supabase) : démarrage plus rapide.
const V_START = "<!-- ph-tv-voile:start -->";
const V_END = "<!-- ph-tv-voile:end -->";
export const VOILE = [
  '<style id="phtv-voile">',
  "html{background:#06090a}",
  'html::before{content:"";position:fixed;inset:0;z-index:3999980;background:#06090a;animation:phtv-secours .3s linear 12s forwards}',
  'html::after{content:"";position:fixed;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;z-index:3999981;box-sizing:border-box;border-radius:50%;border:3px solid rgba(61,255,143,.16);border-top-color:#3dff8f;box-shadow:0 0 18px rgba(61,255,143,.35),inset 0 0 12px rgba(61,255,143,.12);animation:phtv-tour .9s linear infinite,phtv-secours .3s linear 12s forwards}',
  "html.phtv-pret::before,html.phtv-pret::after{display:none}",
  "@keyframes phtv-tour{to{transform:rotate(360deg)}}",
  "@keyframes phtv-secours{to{opacity:0;visibility:hidden}}",
  "@media (prefers-reduced-motion:reduce){html::after{animation-duration:2.4s,.3s}}",
  "</style>",
  "<noscript><style>html::before,html::after{display:none!important}</style></noscript>",
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  '<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@800;900&amp;family=Instrument+Sans:wght@400;500;600;700&amp;family=JetBrains+Mono:wght@500&amp;display=swap">',
  '<link rel="preconnect" href="https://jfmzhndapfmvdhphuwfm.supabase.co">',
].join("\n");
export function withVoile(existing: string | null, on: boolean): string {
  const re = new RegExp(`${V_START}[\\s\\S]*?${V_END}\\n?`, "g");
  const rest = (existing || "").replace(re, "").trim();
  const mine = on ? `${V_START}\n${VOILE}\n${V_END}` : "";
  return [mine, rest].filter(Boolean).join("\n");
}
export function voileOf(existing: string | null): string {
  const m = new RegExp(`${V_START}\\n?([\\s\\S]*?)\\n?${V_END}`).exec(existing || "");
  return m ? m[1] : "";
}
// Version figée de posthumain-tv.js dans le pied de la page : seul le commit change, et seulement s'il y a déjà le script
const PIN_RE = /(posthumain-ghost-assets@)[0-9a-f]{7,40}(\/posthumain-tv\.js)/g;
export function hasTvScript(foot: string | null): boolean {
  PIN_RE.lastIndex = 0;
  return PIN_RE.test(foot || "");
}
export function pinScript(foot: string | null, commit: string): string {
  const cur = foot || "";
  if (!/^[0-9a-f]{7,40}$/.test(commit)) return cur;
  return cur.replace(PIN_RE, `$1${commit}$2`);
}

export function seoBlockOf(existing: string | null): string {
  const m = new RegExp(`${START}\\n?([\\s\\S]*?)\\n?${END}`).exec(existing || "");
  return m ? m[1] : "";
}

export type Org = { name: string; url: string; logo: string | null };

export function describe(p: any): string {
  return String(p.meta_description || p.custom_excerpt || p.excerpt || "").replace(/\s+/g, " ").trim().slice(0, 300);
}

export function videoLd(p: any, meta: Meta, org: Org) {
  const thumbs = [p.feature_image, meta.youtube ? `https://i.ytimg.com/vi/${meta.youtube}/maxresdefault.jpg` : null]
    .filter(Boolean);
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: p.title,
    description: describe(p) || p.title,
    thumbnailUrl: thumbs,
    uploadDate: p.published_at || p.created_at,
    url: p.url,
    inLanguage: "fr",
    genre: THEME_LABELS[meta.theme],
    keywords: [THEME_LABELS[meta.theme], meta.series ? SERIES_LABELS[meta.series] : null, "documentaire", "Posthumain TV"].filter(Boolean).join(", "),
    publisher: { "@type": "Organization", name: org.name, url: org.url, ...(org.logo ? { logo: { "@type": "ImageObject", url: org.logo } } : {}) },
  };
  if (meta.duration) ld.duration = isoDuration(meta.duration);
  if (meta.source === "youtube" && meta.youtube) {
    ld.embedUrl = `https://www.youtube.com/embed/${meta.youtube}`;
    ld.isAccessibleForFree = true;
  } else {
    ld.isAccessibleForFree = false;
    ld.requiresSubscription = true;
    // 21/12/2026 : Google (Search Console, « Données structurées Vidéos ») exige contentUrl ou embedUrl. Le lecteur Bunny
    // est donné SANS jeton : la bibliothèque a « Embed view token authentication », il ne lit rien sans le lien signé
    // de tv-play (abonné vérifié). Rien ne fuit : bibliothèque et GUID sont déjà dans la page (fiche ph-video-meta).
    if (meta.bunny) ld.embedUrl = `${BUNNY_EMBED}/${meta.bunny}`;
  }
  if (meta.series) ld.isPartOf = { "@type": "CreativeWorkSeries", name: SERIES_LABELS[meta.series] };
  return ld;
}

export function itemList(videos: Array<{ url: string; title: string }>) {
  return {
    "@type": "ItemList",
    numberOfItems: videos.length,
    itemListElement: videos.slice(0, 50).map((v, i) => ({ "@type": "ListItem", position: i + 1, url: v.url, name: v.title })),
  };
}

export const FAQ: Array<[string, string]> = [
  ["Qu'est-ce que Posthumain TV ?",
    "Posthumain TV réunit tous les documentaires de Posthumain sur l'intelligence artificielle, la tech, la science et le futur, rangés par thème et lisibles en plein écran sur téléphone, ordinateur ou télévision."],
  ["Qu'est-ce qu'une exclusivité Posthumain TV ?",
    "Chaque semaine, un documentaire de 12 à 14 minutes sort d'abord sur Posthumain TV, réservé aux abonnés, trois mois avant sa mise en ligne sur YouTube."],
  ["Peut-on regarder Posthumain TV sur sa télé ?",
    "Oui. Lancez la lecture sur votre téléphone puis envoyez-la sur la télévision avec Chromecast ou AirPlay, ou ouvrez posthumain.com/tv directement sur le navigateur de la télé."],
  ["Combien coûte Posthumain TV ?",
    "Posthumain TV est inclus dans l'abonnement Posthumain, sans engagement, avec les enquêtes premium du site."],
  ["Est-ce que je retrouve où j'en étais ?",
    "Oui. La lecture reprend là où vous vous êtes arrêté et votre liste est synchronisée entre tous vos appareils."],
];

export function landingLd(videos: Array<{ url: string; title: string }>, org: Org, description: string) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Posthumain TV",
      description,
      url: SITE + LANDING_PATH,
      inLanguage: "fr",
      isPartOf: { "@type": "WebSite", name: org.name, url: org.url },
      mainEntity: itemList(videos),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ];
}

export function tvPageLd(videos: Array<{ url: string; title: string }>, org: Org, description: string) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Posthumain TV — catalogue",
    description,
    url: SITE + "/tv/",
    inLanguage: "fr",
    isAccessibleForFree: false,
    isPartOf: { "@type": "WebSite", name: org.name, url: org.url },
    mainEntity: itemList(videos),
  };
}

export function blockFor(ld: unknown | unknown[], noindex = false): string {
  const parts: string[] = [];
  if (noindex) parts.push('<meta name="robots" content="noindex, follow">');
  for (const o of Array.isArray(ld) ? ld : [ld]) parts.push(ldScript(o));
  return parts.join("\n");
}

let orgCache: { v: Org; exp: number } | null = null;
export async function getOrg(): Promise<Org> {
  if (orgCache && orgCache.exp > Date.now()) return orgCache.v;
  let logo: string | null = null, name = "Posthumain";
  try {
    const s = (await ghost(`/site/`))?.site || {};
    logo = s.icon || s.logo || null;
    name = s.title || name;
  } catch { /* valeurs par défaut */ }
  const v = { name, url: SITE + "/", logo };
  orgCache = { v, exp: Date.now() + 3600_000 };
  return v;
}
