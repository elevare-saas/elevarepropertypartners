/* The property's specs read straight from the staff's notes, without the AI: bedrooms, bathrooms, floor / living / land
   area, as a single value or a range ("3–5 Bedrooms", "Land 370–907 sq.m", "66 sq.wah", "6-3-9.4 rai").
   Used by Add with AI so a figure written in the notes always ends up in the property (the AI only fills what this
   can't read), and to make sure the full description states every figure and range. */

export interface Range {
  min: number;
  /* = min for a single value */
  max: number;
}
export interface Specs {
  beds?: Range;
  baths?: Range;
  /* floor (built-up) area, living area, land / plot, in m² */
  sqm?: Range;
  living?: Range;
  land?: Range;
  /* the whole project's land (not one home's), only for the description */
  project?: Range;
}
export type SpecKey = keyof Specs;

/* ---------- numbers ---------- */
const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const num = (s: string) => Number(s.replace(/,/g, ''));
const DASH = String.raw`\s*(?:–|—|-|~|to)\s*`;
const round2 = (n: number) => Math.round(n * 100) / 100;

/* ---------- bedrooms / bathrooms ---------- */
/* "3", "3+1", "3–5", "3+1 to 4+1", "Studio – 3": [min, max]; "+1" = an extra room that can be a bedroom */
const ROOMS = String.raw`(studio(?:\s*\(\d\))?|\d{1,2})(\s*\+\s*1)?(?:${DASH}(\d{1,2})(\s*\+\s*1)?)?`;
const ROOMS_LIST = String.raw`(?:(?:studio|\d{1,2}(?:\s*\+\s*1)?)\s*(?:\([^)]{0,6}\)\s*)?(?:,|/|or|and)\s*)*`;
const BED_RE = new RegExp(
  String.raw`\b${ROOMS_LIST}${ROOMS}\s*-?\s*(?:\([^)]{0,6}\)\s*)?(?:master\s+)?(?:bed\s?rooms?|beds?|br|bdr)\b`,
  'gi'
);
const BATH_RE = new RegExp(
  String.raw`\b(\d{1,2}(?:\.5)?)(?:${DASH}(\d{1,2}(?:\.5)?))?\s*-?\s*(?:ensuite\s+|en-suite\s+|full\s+)?(?:bath\s?rooms?|baths?)\b`,
  'gi'
);
const roomValue = (s: string) => (/studio/i.test(s) ? 1 : Number(s));

function bedsIn(text: string): Range | undefined {
  let min = Infinity,
    max = -Infinity;
  for (const m of text.matchAll(BED_RE)) {
    /* "Studio / 1 Bedroom", "Studio, 1-Bedroom, and 2-Bedroom Units": the listed values before the last one count too */
    /* (the "+1" of "4+1" is the extra room, counted in b below, not a 1-bedroom option) */
    const listed = [...m[0].replace(/\+\s*1/g, '').matchAll(/studio|\d{1,2}/gi)].map(x => roomValue(x[0]));
    const a = roomValue(m[1]);
    const b = m[3] ? Number(m[3]) + (m[4] ? 1 : 0) : a + (m[2] ? 1 : 0);
    for (const v of [...listed, a, b]) {
      if (v < 1 || v > 20) continue;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  }
  return Number.isFinite(min) ? {min, max} : undefined;
}
function bathsIn(text: string): Range | undefined {
  let min = Infinity,
    max = -Infinity;
  for (const m of text.matchAll(BATH_RE)) {
    const a = Number(m[1]),
      b = m[2] ? Number(m[2]) : a;
    for (const v of [a, b]) {
      if (v < 1 || v > 20) continue;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  }
  return Number.isFinite(min) ? {min, max} : undefined;
}

/* ---------- areas ---------- */
/* Thai units: 1 rai = 1,600 m², 1 ngan = 400 m², 1 square wah = 4 m² */
const UNIT = String.raw`(?:sq\.?\s?m(?:eters?|etres?)?\.?|sqm|m²|m2|square\s+met(?:er|re)s?|sq\.?\s?wah|sqw|(?:square\s+)?wah|ตร\.?\s?ว\.?|rais?|ไร่)`;
const unitFactor = (u: string) => (/wah|sqw|ตร/i.test(u) ? 4 : /rai|ไร่/i.test(u) ? 1600 : 1);
/* "6-3-9.4 rai" = 6 rai 3 ngan 9.4 wah; "2 rai 1 ngan 50 wah" */
const RNW = new RegExp(
  String.raw`(\d+)\s*-\s*(\d+)\s*-\s*(\d+(?:\.\d+)?)\s*(?:rais?|ไร่)|(\d+(?:\.\d+)?)\s*(?:rais?|ไร่)\s*(\d+(?:\.\d+)?)\s*ngan\s*(?:(\d+(?:\.\d+)?)\s*(?:sq\.?\s?)?wah)?`,
  'gi'
);
const QTY = new RegExp(String.raw`(${NUM})\s*(${UNIT})?(?:${DASH}(${NUM})\s*(${UNIT}))|(${NUM})\s*(${UNIT})`, 'gi');

type AreaKind = 'land' | 'living' | 'sqm' | 'project' | 'other';
/* labels, in the order they're tried; "other" ones (garden, pool, fees…) stop a figure from being taken for a home's size */
const LABELS: [AreaKind, RegExp][] = [
  ['project', /project\s*(?:area|size|land)|total\s+project|project\s+site/gi],
  [
    'other',
    /garden|pool|terrace|balcony|parking|fee|fund|common\s+area|park\b|sky\s*bridge|per\s+month|\/\s*sq|kitchen|\brooms?\b|office|storage|garage|carport|gym|sala\b|deck|lobby|club\s*house/gi
  ],
  ['land', /\b(?:land|lot|plot)\b(?!\s*registration)(?:\s*(?:\/\s*land\s*)?(?:area|size|plot))?/gi],
  [
    'living',
    /living\s*(?:area|space)|usable\s*area|indoor\s*area|internal\s*area|net\s*area|\bliving\b(?!\s*(?:area|space|rooms?|\+))/gi
  ],
  [
    'sqm',
    /floor(?:\s*\/\s*built[- ]?up)?\s*(?:area|size)|built[- ]?up(?:\s*area)?|build\s*up\s*area|function\s*area|unit\s*size|total\s*(?:built|floor)\s*area|gross\s*area|\bfloor:|\bbuilt\b(?![- ]?in)/gi
  ]
];

function areasIn(text: string): Partial<Record<AreaKind, Range>> {
  const out: Partial<Record<AreaKind, Range>> = {};
  const add = (kind: AreaKind, lo: number, hi: number) => {
    if (kind === 'other' || !(lo >= 1) || !(hi >= lo)) return;
    const r = out[kind];
    out[kind] = r ? {min: Math.min(r.min, lo), max: Math.max(r.max, hi)} : {min: round2(lo), max: round2(hi)};
  };
  /* a line can hold several figures: "Space: 536 sqm land | 390 sqm living space", "Land 164 sqm / Function area 161 sqm" */
  for (const segment of text.split(/\n|\||•|;|\s\/\s|▫️|🔸|🔺/)) {
    const labels = LABELS.flatMap(([kind, re]) =>
      [...segment.matchAll(new RegExp(re.source, re.flags))].map(m => ({
        kind,
        at: m.index!,
        end: m.index! + m[0].length
      }))
    ).sort((a, b) => a.at - b.at);
    if (!labels.length) continue;
    /* the label a figure belongs to: the nearest one before it, else one right after it ("800 sqm land plot") */
    const owner = (at: number, end: number) => {
      /* "Land Area: 49,600 sq.m Project Area": a figure named the project's right after it is the project's */
      const next = labels.find(l => l.at >= end && l.at - end <= 25);
      if (next?.kind === 'project') return 'project';
      /* "600 sqm land", "390 sqm living space": a label straight after the figure names it */
      /* (not across a comma: "Land Area: 400 sqm, Build up area 601 sqm") */
      if (next && /^\s*(?:of\s+)?(?:total\s+)?$/i.test(segment.slice(end, next.at))) return next.kind;
      const before = labels.filter(l => l.end <= at).pop();
      if (before) return before.kind;
      const after = labels.find(l => l.at >= end && l.at - end <= 25);
      return after?.kind;
    };
    const taken: [number, number][] = [];
    for (const m of segment.matchAll(RNW)) {
      const m2 = m[1] !== undefined ? [m[1], m[2], m[3]] : [m[4], m[5], m[6] ?? '0'];
      const v = Number(m2[0]) * 1600 + Number(m2[1]) * 400 + Number(m2[2]) * 4;
      const kind = owner(m.index!, m.index! + m[0].length);
      if (kind) add(kind, v, v);
      taken.push([m.index!, m.index! + m[0].length]);
    }
    let seenFor: AreaKind | undefined;
    for (const m of segment.matchAll(QTY)) {
      const at = m.index!,
        end = at + m[0].length;
      if (taken.some(([a, b]) => at < b && end > a)) continue;
      const kind = owner(at, end);
      if (!kind) continue;
      /* "Land area: 24.9 sq.wah / 99.6 sq.m", "93.5 sq.wah (374 sq.m.)": the same plot twice, keep the first */
      if (seenFor === kind && /\(|\bor\b|\//.test(segment.slice(at - 3, at))) continue;
      seenFor = kind;
      if (m[3] !== undefined) {
        const f = unitFactor(m[4]);
        add(kind, num(m[1]) * (m[2] ? unitFactor(m[2]) : f), num(m[3]) * f);
      } else add(kind, num(m[5]) * unitFactor(m[6]), num(m[5]) * unitFactor(m[6]));
    }
  }
  return out;
}

export function specsIn(notes: string): Specs {
  const text = notes.replace(/\u2060|\u200b/g, '');
  const areas = areasIn(text);
  const specs: Specs = {
    beds: bedsIn(text),
    baths: bathsIn(text),
    sqm: areas.sqm,
    living: areas.living,
    land: areas.land,
    project: areas.project
  };
  for (const k of Object.keys(specs) as SpecKey[]) if (!specs[k]) delete specs[k];
  return specs;
}

/* every number the notes state, also converted to m² (66 sq.wah → 264), for checking the AI's figures */
export function figuresIn(notes: string) {
  const found = new Set<number>();
  for (const m of notes.matchAll(new RegExp(NUM, 'g'))) found.add(round2(num(m[0])));
  for (const m of notes.matchAll(new RegExp(String.raw`(${NUM})\s*(${UNIT})`, 'gi')))
    found.add(round2(num(m[1]) * unitFactor(m[2])));
  for (const r of Object.values(specsIn(notes))) {
    found.add(r.min);
    found.add(r.max);
  }
  return found;
}

/* ---------- the full description must state every figure ---------- */
const fmt = (n: number) => n.toLocaleString('en-US', {maximumFractionDigits: 2});
const rangeText = (r: Range, unit = '') =>
  r.min === r.max ? `${fmt(r.min)}${unit}` : `${fmt(r.min)}–${fmt(r.max)}${unit}`;
const plural = (r: Range, word: string) => `${rangeText(r)} ${word}${r.max === 1 ? '' : 's'}`;

/* the specs as a short list: "3–5 bedrooms · 4–6 bathrooms · land 370–907 m²" */
export function specLines(s: Specs) {
  return [
    s.beds && plural(s.beds, 'bedroom'),
    s.baths && plural(s.baths, 'bathroom'),
    s.sqm && `built-up area ${rangeText(s.sqm, ' m²')}`,
    s.living && `living area ${rangeText(s.living, ' m²')}`,
    s.land && `land ${rangeText(s.land, ' m²')}`,
    s.project && `project area ${rangeText(s.project, ' m²')}`
  ].filter((x): x is string => !!x);
}

const WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve'
];
/* the figures of a spec that the description leaves out (numbers compared without commas) */
function missingFrom(description: string, s: Specs): SpecKey[] {
  const plain = description.replace(/(\d),(\d{3})/g, '$1$2');
  const has = (n: number) =>
    new RegExp(String.raw`(?<![\d.])${String(n).replace('.', '\\.')}(?![\d])`).test(plain) ||
    /* "three-bedroom" states 3 */
    (Number.isInteger(n) && n < WORDS.length && new RegExp(String.raw`\b${WORDS[n]}\b`, 'i').test(plain));
  const word = (n: number) =>
    String.raw`(?:${String(n).replace('.', '\\.')}${Number.isInteger(n) && n < WORDS.length ? '|' + WORDS[n] : ''})`;
  /* a range must be stated as one ("3–5", "3 to 5", "from 3 to 5", "between 3 and 5"), not just both numbers somewhere */
  const hasRange = (a: number, b: number) =>
    new RegExp(
      String.raw`(?<![\d.])${word(a)}(?:\s*m²|\s*sq\.?\s?m\.?)?\s*(?:–|—|-|to|and|up to)\s*${word(b)}(?![\d])`,
      'i'
    ).test(plain);
  return (Object.keys(s) as SpecKey[]).filter(k => {
    const r = s[k]!;
    return r.max > r.min ? !hasRange(r.min, r.max) : !has(r.min);
  });
}

/* the description, with a "Key details" paragraph added when any figure or range from the notes is missing from it */
export function withKeyDetails(description: string, s: Specs) {
  const text = description.replace(/\n*Key details:[^\n]*$/i, '').trimEnd();
  const missing = missingFrom(text, s);
  if (!missing.length) return text;
  const lines = specLines(s);
  return `${text}${text ? '\n\n' : ''}Key details: ${lines.join(' · ')}.`;
}
