/* Properties → Add with AI: the basic facts read straight from the staff's notes as they type, so the boxes fill
   themselves (still visible and editable). Anything not found here is left empty, and the AI reads it from the notes
   instead (backend/src/lib/aiWriter.ts); the price is never guessed. */
import {AREAS, type PropType} from '@/concierge/data';
import type {AdminMode} from '@/types/admin';

export interface NotesFacts {
  /* both = offered for rent and for sale */
  mode?: AdminMode;
  type?: PropType;
  area?: string;
  /* the sale price for "buy" or "both", the monthly rent for "rent" */
  price?: number;
  /* the monthly rent of a property for rent and sale */
  rent?: number;
}

/* a reference code written in the notes: "Ref: ELV-084", "code PKT12", or a bare "ELV-084" */
export function refCodeInNotes(notes: string) {
  const labelled =
    /\b(?:ref(?:erence)?\.?(?:\s*(?:code|no\.?|number|#))?|listing\s*(?:code|id)|code)\s*[:#=-]?\s*([A-Za-z0-9][A-Za-z0-9._-]{0,29})/i.exec(
      notes
    )?.[1];
  const code = labelled && /\d/.test(labelled) ? labelled : /\b[A-Z]{2,5}-\d{1,6}\b/.exec(notes)?.[0];
  return code?.replace(/[._-]+$/, '').toUpperCase() ?? '';
}

/* ---- rent or sale ---- */
const RENT_SURE =
  /\bfor\s+rent\b|\brental\s+price\b|\brent(?:al)?\s*[:=-]|\/\s*(?:month|mo)\b|\bper\s+month\b|\bmonthly\s+rent\b|\bto\s+let\b/i;
const SALE_SURE = /\bfor\s+sale\b|\b(?:sale|selling|asking)\s+price\b|\bprice\s+for\s+sale\b|\bto\s+sell\b/i;
const RENT_HINT = /\brent(?:al)?\b|\blease\s+term\b|\bdeposit\b|\bcontract\b|\bmonthly\b/i;
const SALE_HINT = /\bsale\b|\bfreehold\b|\bleasehold\b|\bchanote\b|\btransfer\s+fees?\b|\bbuy(?:er)?s?\b/i;

function modeIn(notes: string): AdminMode | undefined {
  const rent = RENT_SURE.test(notes),
    sale = SALE_SURE.test(notes);
  if (rent !== sale) return rent ? 'rent' : 'buy';
  if (rent && sale) return 'both'; /* offered for rent and for sale */
  const r = RENT_HINT.test(notes),
    s = SALE_HINT.test(notes);
  return r !== s ? (r ? 'rent' : 'buy') : undefined;
}

/* ---- property type ---- */
function typeIn(notes: string): PropType | undefined {
  if (/\btown\s*house|\btownhome/i.test(notes)) return 'townhouse';
  if (/\bcondo(?:minium)?s?\b|\bapartment\b|\bflat\b|\bstudio\b/i.test(notes)) return 'condo';
  if (/\bvillas?\b/i.test(notes)) return 'villa';
  if (/\bhouses?\b/i.test(notes)) return 'house';
  return undefined;
}

/* ---- area: a "Location: …" line wins, otherwise the first area named ----
   An area is found by its name or one of its other names (Website settings: "Khao Lak" → Phang Nga), as whole words,
   spaces optional ("Bang Tao" = "Bangtao"); "<name> Bay" is a bay, not the area ("Phang Nga Bay"). */
const pattern = (name: string) =>
  name
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .split(/\s+/)
    .join('\\s*-?\\s*');
const areaPatterns = () =>
  AREAS.map(a => ({
    k: a.k,
    re: new RegExp(`\\b(?:${[a.k, ...a.aliases].map(pattern).join('|')})\\b(?!\\s+bay\\b)`, 'i')
  }));
function firstArea(text: string) {
  let best: {k: string; at: number} | undefined;
  for (const {k, re} of areaPatterns()) {
    const at = text.search(re);
    if (at >= 0 && (!best || at < best.at)) best = {k, at};
  }
  return best?.k;
}
function areaIn(notes: string) {
  const line = /\b(?:location|area|located(?:\s+in)?|address|zone)\s*[:=-]?\s*([^\n]+)/i.exec(notes)?.[1];
  return (line && firstArea(line)) || firstArea(notes);
}

/* ---- price: "Rental Price: 70,000 THB/month", "Price 14.9M", "rent 70k", "฿ 25,000,000" ---- */
const AMOUNT = String.raw`(\d{1,3}(?:[,\s]\d{3})+|\d+(?:\.\d+)?)\s*(k|m|mb|mil(?:lion)?)?\b`;
const amount = (n: string, unit = '') => {
  const v = Number(n.replace(/[,\s]/g, ''));
  const u = unit.toLowerCase();
  return Math.round(v * (u === 'k' ? 1e3 : u ? 1e6 : 1));
};
function priceIn(notes: string) {
  const labelled = new RegExp(
    String.raw`\b(?:price|rent(?:al)?|asking|selling|sale)\b[^\d\n]{0,30}?(?:฿|thb|baht)?\s*${AMOUNT}`,
    'gi'
  );
  const withCurrency = new RegExp(String.raw`(?:฿|thb)\s*${AMOUNT}|${AMOUNT}\s*(?:฿|thb|baht)`, 'gi');
  for (const m of notes.matchAll(labelled)) {
    const v = amount(m[1], m[2]);
    if (v >= 1000) return v;
  }
  for (const m of notes.matchAll(withCurrency)) {
    const v = m[1] ? amount(m[1], m[2]) : amount(m[3], m[4]);
    if (v >= 1000) return v;
  }
  return undefined;
}

/* for a property for rent and sale: the sale price and the monthly rent, each by its own label */
const firstLabelled = (notes: string, labels: string) => {
  const re = new RegExp(String.raw`\b(?:${labels})\b[^\d\n]{0,30}?(?:฿|thb|baht)?\s*${AMOUNT}`, 'gi');
  for (const m of notes.matchAll(re)) {
    const v = amount(m[1], m[2]);
    if (v >= 1000) return v;
  }
  return undefined;
};
const SALE_LABELS = String.raw`(?:sale|selling|asking)(?:\s+price)?|price\s+for\s+sale|for\s+sale`;
const RENT_LABELS = String.raw`rent(?:al)?(?:\s+price)?|for\s+rent|lease`;
/* an amount followed by "/month", "per month"…: the monthly rent */
function monthlyIn(notes: string) {
  const re = new RegExp(
    String.raw`${AMOUNT}\s*(?:฿|thb|baht)?\s*(?:\/\s*(?:month|mo)\b|per\s+month|a\s+month|monthly)`,
    'gi'
  );
  for (const m of notes.matchAll(re)) {
    const v = amount(m[1], m[2]);
    if (v >= 1000) return v;
  }
  return undefined;
}

/* the notes say there's no price yet: "Price upon request", "POA" (capitals only: "Poa beach" is a place), "TBA"…
   (same rule as the server, backend/src/lib/aiWriter.ts ON_REQUEST) */
const ON_REQUEST_WORDS =
  /price\s*(?:is\s*)?(?:available\s*)?(?:upon|on|by)\s*request|\bprice\s*(?:is\s*)?(?:TBA|TBC|TBD|to be (?:announced|confirmed|advised))|(?:contact|ask|enquire|inquire)\s+(?:us\s+|agent\s+)?for\s+(?:the\s+)?(?:price|pricing)|rent\s*(?:upon|on)\s*request/i;
export const onRequestIn = (notes: string) => ON_REQUEST_WORDS.test(notes) || /\bP\.?O\.?A\b\.?/.test(notes);

export function factsFromNotes(notes: string): NotesFacts {
  const mode = modeIn(notes);
  const base = {mode, type: typeIn(notes), area: areaIn(notes)};
  if (mode !== 'both') return {...base, price: priceIn(notes)};
  return {
    ...base,
    price: firstLabelled(notes, SALE_LABELS),
    rent: monthlyIn(notes) ?? firstLabelled(notes, RENT_LABELS)
  };
}
