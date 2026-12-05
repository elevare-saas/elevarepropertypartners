import {Router} from 'express';
import multer from 'multer';
import {randomBytes} from 'node:crypto';
import {extname} from 'node:path';
import {env} from '../config/env.js';
import {
  isUniqueViolation,
  LISTING_COLS,
  one,
  query,
  REF_CODE_INDEX,
  type ListingAi,
  type ListingRow
} from '../db/pg.js';
import {requirePage} from '../middleware/auth.js';
import {
  canStorePhotos,
  deletePhoto,
  EXT_OF,
  isValidPhoto,
  MEDIA_TYPE,
  savePhoto,
  sniffImage
} from '../lib/photoStore.js';
import {getAreas, TYPES as SETTINGS_TYPES} from '../lib/settings.js';

/* areas live in the database (Website settings → lib/settings.ts). Amenities and types stay here: they must match the
   frontend's AMEN and TYPES (src/concierge/data.ts), which the matching engine scores by. */
export const AMENITIES = [
  'pool',
  'fibre',
  'workspace',
  'cowork',
  'seaview',
  'beach',
  'quiet',
  'amenities',
  'gym',
  'school',
  'pets',
  'cleaning',
  'invoice',
  'commute',
  'furnished'
];
export const TYPES: readonly string[] = SETTINGS_TYPES;
/* the area names a property may have, from the database */
export const areaNames = async () => (await getAreas()).map(a => a.k);

type Row = ListingRow;

/* the shape the website uses (src/concierge/data.ts → Listing) */
const toListing = (r: Row) => ({
  id: r.id,
  mode: r.mode,
  name: r.name,
  area: r.area,
  type: r.type,
  beds: r.beds,
  ...(r.sqm != null && {sqm: r.sqm}),
  ...(r.livingSqm != null && {living: r.livingSqm}),
  ...(r.landSqm != null && {land: r.landSqm}),
  ...(r.baths != null && {baths: r.baths}),
  /* the top of a range ("3–5 bedrooms"): only when it's above the first figure */
  ...(r.bedsMax != null && r.bedsMax > r.beds && {bedsMax: r.bedsMax}),
  ...(r.bathsMax != null && r.baths != null && r.bathsMax > r.baths && {bathsMax: r.bathsMax}),
  ...(r.sqmMax != null && r.sqm != null && r.sqmMax > r.sqm && {sqmMax: r.sqmMax}),
  ...(r.livingMax != null && r.livingSqm != null && r.livingMax > r.livingSqm && {livingMax: r.livingMax}),
  ...(r.landMax != null && r.landSqm != null && r.landMax > r.landSqm && {landMax: r.landMax}),
  price: r.price,
  ...(r.own != null && {own: r.own}),
  ...(r.rent != null && {rent: r.rent}),
  am: r.am,
  ex: r.ex,
  hue: r.hue,
  line: r.line,
  ...(r.description && {description: r.description}),
  ...(r.photos[0] && {photo: r.photos[0], photos: r.photos})
});
/* what the website gets: a "both" property (for rent and for sale) becomes two homes, so it's matched in rent
   searches (at its monthly rent) and in sale searches (at its sale price), each noting the other option.
   The rent one has its own website id ("<id>:rent") and `home` = the property's id, used for links and lookups. */
export const RENT_SUFFIX = ':rent';
export function publicHomes(r: Row) {
  const l = toListing(r);
  if (r.mode !== 'both') return [{...l, mode: r.mode}];
  /* (a null price or rent = upon request: that copy says so on the website) */
  const {own: _own, rent: _rent, ...rest} = l;
  return [
    {...l, mode: 'buy' as const, also: {mode: 'rent' as const, price: r.rent}},
    {
      ...rest,
      id: r.id + RENT_SUFFIX,
      home: r.id,
      mode: 'rent' as const,
      price: r.rent,
      also: {mode: 'buy' as const, price: r.price}
    }
  ];
}
/* the reference code and AI notes are internal: admin responses only */
export const toAdmin = (r: Row) => ({
  ...toListing(r),
  priceOnRequest: r.price == null,
  rentOnRequest: r.mode === 'both' && r.rent == null,
  description: r.description,
  photos: r.photos,
  refCode: r.refCode,
  draft: r.draft,
  ai: r.ai,
  published: r.published,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  updatedBy: r.updatedBy
});
/* the AI's "please check" list is done with once a person puts the listing live (it was reviewed then) */
const CLEAR_CHECKS_WHEN = (live: string) =>
  `case when ${live} and ai is not null then jsonb_set(ai, '{check}', '[]'::jsonb) else ai end`;
const get = (id: string) => one<Row>(`select ${LISTING_COLS} from listings where id = $1`, [id]);

/* uploaded photos are deleted with their listing (or when taken out of its gallery); bundled /photos/ ones stay */
const removePhotos = (urls: string[]) => Promise.all([...new Set(urls)].map(deletePhoto));
export const MAX_PHOTOS = 20;
export const MAX_DESCRIPTION = 5000;

export const STATUSES = ['live', 'draft', 'hidden'] as const;
export type Status = (typeof STATUSES)[number];
const isStatus = (v: unknown): v is Status => STATUSES.includes(v as Status);

const int = (v: unknown) => (typeof v === 'number' ? v : Number(v));
/* an optional area in m²: blank → null */
/* up to 2 decimals, as developers state them (e.g. 280.75 m²); "280,75" is read as 280.75 */
function optionalArea(v: unknown, label: string, errors: string[]) {
  if (v === undefined || v === null || v === '') return null;
  const n =
    typeof v === 'number'
      ? v
      : Number(
          String(v)
            .trim()
            .replace(/^(\d+),(\d{1,2})$/, '$1.$2')
        );
  if (!Number.isFinite(n) || n < 10 || n > 1_000_000 || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6)
    errors.push(`${label} must be a number of m² from 10, with up to 2 decimals (e.g. 280.75).`);
  return Math.round(n * 100) / 100;
}
/* the top of a range ("up to"): blank → null; it needs the first figure and can't be below it */
function rangeTop(
  v: unknown,
  from: number | null,
  label: string,
  errors: string[],
  read: (v: unknown) => number | null
) {
  if (v === undefined || v === null || v === '') return null;
  const n = read(v);
  if (n === null) return null;
  if (from === null) errors.push(`${label}: fill in the first figure too.`);
  else if (n < from) errors.push(`${label}: “up to” can’t be below ${from}.`);
  return from !== null && n > from ? n : null;
}
/* bathrooms: 1 to 20, halves allowed (2.5) */
function bathsValue(v: unknown, label: string, errors: string[]) {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 1 || n > 20 || !Number.isInteger(n * 2)) {
    errors.push(`${label} must be from 1 to 20, whole or half (e.g. 2.5).`);
    return null;
  }
  return n;
}
/* areas: the area names allowed right now (areaNames()) */
export function validate(b: Record<string, unknown>, areas: readonly string[]) {
  const e: string[] = [];
  const mode = b.mode,
    type = b.type,
    area = b.area;
  const name = String(b.name ?? '').trim(),
    line = String(b.line ?? '').trim(),
    description = String(b.description ?? '')
      .replace(/\r\n?/g, '\n')
      .trim();
  if (description.length > MAX_DESCRIPTION) e.push(`Full description: up to ${MAX_DESCRIPTION} characters.`);
  /* price upon request: no price yet, staff ticked it (a price left empty by mistake is still refused) */
  const priceOnRequest = b.priceOnRequest === true;
  const beds = int(b.beds),
    price: number | null = priceOnRequest ? null : int(b.price),
    hue = b.hue == null ? 260 : int(b.hue);
  if (mode !== 'rent' && mode !== 'buy' && mode !== 'both') e.push('Choose rent, sale, or rent and sale.');
  if (!name) e.push('Listing title is required.');
  if (!areas.includes(area as string)) e.push('Choose an area.');
  if (!TYPES.includes(type as string)) e.push('Choose a property type.');
  if (!Number.isInteger(beds) || beds < 1 || beds > 20) e.push('Bedrooms must be a whole number from 1 to 20.');
  /* optional: blank → null. Each figure can be a range: the field holds the first figure, *Max the last */
  const baths = bathsValue(b.baths, 'Bathrooms', e);
  const sqm = optionalArea(b.sqm, 'Floor area', e),
    livingSqm = optionalArea(b.living, 'Living area', e),
    landSqm = optionalArea(b.land, 'Land area', e);
  const bedsMax = rangeTop(b.bedsMax, Number.isInteger(beds) ? beds : null, 'Bedrooms', e, v => {
    const n = int(v);
    if (!Number.isInteger(n) || n < 1 || n > 20) {
      e.push('Bedrooms “up to” must be a whole number from 1 to 20.');
      return null;
    }
    return n;
  });
  const bathsMax = rangeTop(b.bathsMax, baths, 'Bathrooms', e, v => bathsValue(v, 'Bathrooms “up to”', e));
  const sqmMax = rangeTop(b.sqmMax, sqm, 'Floor area', e, v => optionalArea(v, 'Floor area “up to”', e));
  const livingMax = rangeTop(b.livingMax, livingSqm, 'Living area', e, v => optionalArea(v, 'Living area “up to”', e));
  const landMax = rangeTop(b.landMax, landSqm, 'Land area', e, v => optionalArea(v, 'Land area “up to”', e));
  /* living area is the indoor part of the floor area */
  if (sqm && livingSqm && livingSqm > sqm) e.push('Living area can’t be larger than the floor area.');
  const refCode = String(b.refCode ?? '')
    .trim()
    .toUpperCase();
  if (refCode && !/^[A-Z0-9][A-Z0-9._-]{0,29}$/.test(refCode))
    e.push('Reference code: letters, numbers, dots or dashes only (up to 30), e.g. ELV-001.');
  if (!priceOnRequest && (!Number.isSafeInteger(price) || price! <= 0))
    e.push(
      (mode === 'rent' ? 'Monthly rent is required' : 'Sale price is required') + ' (or tick “Price upon request”).'
    );
  const am = Array.isArray(b.am) ? [...new Set(b.am.filter((a): a is string => AMENITIES.includes(a as string)))] : [];
  const ex = Array.isArray(b.ex)
    ? b.ex
        .map(x => String(x).trim())
        .filter(Boolean)
        .slice(0, 8)
    : [];
  let own: string | null = null,
    rent: number | null = null;
  /* for sale: ownership and estimated rent are optional (the website hides what's missing).
     for rent and sale: price is the sale price and the monthly rent is required (it's the asking rent) */
  if (mode === 'buy' || mode === 'both') {
    own = String(b.own ?? '').trim() || null;
    if (b.rent !== undefined && b.rent !== null && b.rent !== '') {
      rent = int(b.rent);
      if (!Number.isSafeInteger(rent) || rent <= 0) e.push('Monthly rent must be a whole number above 0.');
    } else if (mode === 'both' && b.rentOnRequest !== true)
      e.push('Monthly rent is required for a property for rent and sale (or tick “Rent upon request”).');
  }
  /* the gallery, cover first; an older client may still send just `photo` */
  const sent = Array.isArray(b.photos) ? b.photos : b.photo ? [b.photo] : [];
  const photos = [...new Set(sent.filter(isValidPhoto))];
  if (photos.length > MAX_PHOTOS) e.push(`Up to ${MAX_PHOTOS} photos per property.`);
  /* live: on the website · draft: work in progress or waiting for review · hidden: finished, not shown.
     Older clients send draft / published flags instead. */
  const status: Status = isStatus(b.status)
    ? b.status
    : b.draft === true
      ? 'draft'
      : b.published === false
        ? 'hidden'
        : 'live';
  return {
    errors: e,
    value: {
      mode: mode as Row['mode'],
      name,
      area: area as string,
      type: type as string,
      beds,
      sqm,
      livingSqm,
      landSqm,
      baths,
      bedsMax,
      bathsMax,
      sqmMax,
      livingMax,
      landMax,
      refCode: refCode || null,
      price,
      own,
      rent,
      am,
      ex,
      hue: Number.isFinite(hue) ? ((Math.round(hue) % 360) + 360) % 360 : 260,
      line,
      description,
      photos,
      draft: status === 'draft',
      published: status === 'live'
    }
  };
}

/* validated fields in the column order of the insert and update statements below */
const values = (v: ReturnType<typeof validate>['value']) => [
  v.mode,
  v.name,
  v.area,
  v.type,
  v.beds,
  v.sqm,
  v.price,
  v.own,
  v.rent,
  v.am,
  v.ex,
  v.hue,
  v.line,
  v.photos[0] ?? null,
  v.published,
  v.refCode,
  v.landSqm,
  v.baths,
  v.photos,
  v.draft,
  v.description,
  v.livingSqm,
  v.bedsMax,
  v.bathsMax,
  v.sqmMax,
  v.livingMax,
  v.landMax
];
export type Listing = ReturnType<typeof validate>['value'];
export const refTaken = (e: unknown) =>
  isUniqueViolation(e) && (e as {constraint?: string}).constraint === REF_CODE_INDEX;
const REF_TAKEN = 'This reference code is already used by another property.';

/* a new listing (with the AI notes for an AI draft). Random 8-character id, retried on the rare collision;
   seq (display order) comes from a sequence. A taken reference code is rethrown (see refTaken). */
export async function insertListing(v: Listing, by: string, ai: ListingAi | null = null): Promise<Row> {
  for (let attempt = 0; ; attempt++) {
    try {
      const row = await one<Row>(
        `insert into listings (id, mode, name, area, type, beds, sqm, price, own, rent, am, ex, hue, line, photo,
                               published, ref_code, land_sqm, baths, photos, draft, description, living_sqm,
                               beds_max, baths_max, sqm_max, living_max, land_max, updated_by, ai)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22,
                 $23, $24, $25, $26, $27, $28, $29, $30)
         returning ${LISTING_COLS}`,
        [randomBytes(4).toString('hex').toUpperCase(), ...values(v), by, ai]
      );
      return row!;
    } catch (e) {
      if (refTaken(e) || !isUniqueViolation(e) || attempt === 4) throw e;
    }
  }
}

/* ---------- public ---------- */
export const publicListings = Router();
publicListings.get('/', async (_req, res) => {
  /* "rent" before "buy", each in display order */
  const {rows} = await query<Row>(`select ${LISTING_COLS} from listings where published order by mode desc, seq`);
  res.set('Cache-Control', 'no-cache').json({listings: rows.flatMap(publicHomes)});
});
/* one property; `homes` has both versions of a property for rent and sale (also accepts the "<id>:rent" website id) */
publicListings.get('/:id', async (req, res) => {
  const row = await one<Row>(`select ${LISTING_COLS} from listings where id = $1 and published`, [
    String(req.params.id).replace(RENT_SUFFIX, '')
  ]);
  if (!row) return res.status(404).json({error: 'This property is no longer available.'});
  const homes = publicHomes(row).map(h => ({...h, updatedAt: row.updatedAt}));
  res.set('Cache-Control', 'no-cache').json({listing: homes[0], homes});
});

/* ---------- admin ---------- */
export const adminListings = Router();

adminListings.get('/', requirePage('properties'), async (_req, res) => {
  const {rows} = await query<Row>(`select ${LISTING_COLS} from listings order by updated_at desc, seq desc`);
  res.json({listings: rows.map(toAdmin), areas: await areaNames(), amenities: AMENITIES});
});

adminListings.post('/', requirePage('properties'), async (req, res) => {
  const {errors, value: v} = validate(req.body ?? {}, await areaNames());
  if (errors.length) return res.status(400).json({error: errors.join(' '), errors});
  try {
    return res.status(201).json({listing: toAdmin(await insertListing(v, req.user!.email))});
  } catch (e) {
    if (refTaken(e)) return res.status(409).json({error: REF_TAKEN});
    throw e;
  }
});

adminListings.put('/:id', requirePage('properties'), async (req, res) => {
  const old = await get(String(req.params.id));
  if (!old) return res.status(404).json({error: 'Listing not found.'});
  const {errors, value: v} = validate(req.body ?? {}, await areaNames());
  if (errors.length) return res.status(400).json({error: errors.join(' '), errors});
  let row;
  try {
    row = await one<Row>(
      `update listings set mode = $2, name = $3, area = $4, type = $5, beds = $6, sqm = $7, price = $8, own = $9,
              rent = $10, am = $11, ex = $12, hue = $13, line = $14, photo = $15, published = $16,
              ref_code = $17, land_sqm = $18, baths = $19, photos = $20, draft = $21, description = $22, living_sqm = $23,
              beds_max = $24, baths_max = $25, sqm_max = $26, living_max = $27, land_max = $28,
              updated_by = $29, ai = ${CLEAR_CHECKS_WHEN('$16')},
              updated_at = now()
        where id = $1
        returning ${LISTING_COLS}`,
      [old.id, ...values(v), req.user!.email]
    );
  } catch (e) {
    if (refTaken(e)) return res.status(409).json({error: REF_TAKEN});
    throw e;
  }
  await removePhotos(old.photos.filter(p => !v.photos.includes(p)));
  res.json({listing: toAdmin(row!)});
});

/* change the status of one or several listings without opening them: {status} or, for several, {ids, status} */
const SET_STATUS = `published = ($2::text = 'live'), draft = ($2::text = 'draft'),
  ai = ${CLEAR_CHECKS_WHEN(`($2::text = 'live')`)}, updated_by = $3, updated_at = now()`;
const BAD_STATUS = 'Choose live, draft or hidden.';

adminListings.patch('/:id/status', requirePage('properties'), async (req, res) => {
  const status = req.body?.status;
  if (!isStatus(status)) return res.status(400).json({error: BAD_STATUS});
  const row = await one<Row>(`update listings set ${SET_STATUS} where id = $1 returning ${LISTING_COLS}`, [
    String(req.params.id),
    status,
    req.user!.email
  ]);
  if (!row) return res.status(404).json({error: 'Listing not found.'});
  res.json({listing: toAdmin(row)});
});

adminListings.post('/status', requirePage('properties'), async (req, res) => {
  const {ids, status} = req.body ?? {};
  if (!isStatus(status)) return res.status(400).json({error: BAD_STATUS});
  if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(i => typeof i === 'string'))
    return res.status(400).json({error: 'Choose the properties to change.'});
  const {rows} = await query<Row>(`update listings set ${SET_STATUS} where id = any($1) returning ${LISTING_COLS}`, [
    ids,
    status,
    req.user!.email
  ]);
  res.json({listings: rows.map(toAdmin)});
});

/* older dashboards: published true → live, false → hidden */
adminListings.patch('/:id/published', requirePage('properties'), async (req, res) => {
  const row = await one<Row>(`update listings set ${SET_STATUS} where id = $1 returning ${LISTING_COLS}`, [
    String(req.params.id),
    req.body?.published ? 'live' : 'hidden',
    req.user!.email
  ]);
  if (!row) return res.status(404).json({error: 'Listing not found.'});
  res.json({listing: toAdmin(row)});
});

adminListings.delete('/:id', requirePage('properties'), async (req, res) => {
  const old = await one<Pick<Row, 'photos'>>('delete from listings where id = $1 returning photos', [
    String(req.params.id)
  ]);
  if (!old) return res.status(404).json({error: 'Listing not found.'});
  await removePhotos(old.photos);
  res.json({ok: true});
});

/* {ids: [...]} deletes those; {all: true} deletes every listing (Super Admins only) → {deleted} */
adminListings.post('/delete', requirePage('properties'), async (req, res) => {
  const {ids, all} = req.body ?? {};
  let deleted;
  if (all === true) {
    if (!req.user!.superAdmin)
      return res.status(403).json({error: 'Only a Super Admin can delete every property at once.'});
    deleted = await query<Pick<Row, 'photos'>>('delete from listings returning photos');
  } else if (Array.isArray(ids) && ids.length && ids.length <= 1000 && ids.every(i => typeof i === 'string'))
    deleted = await query<Pick<Row, 'photos'>>('delete from listings where id = any($1) returning photos', [ids]);
  else return res.status(400).json({error: 'Choose the properties to delete.'});
  await removePhotos(deleted.rows.flatMap(r => r.photos));
  res.json({deleted: deleted.rowCount ?? deleted.rows.length});
});

/* photo upload: jpg/png/webp up to UPLOAD_MAX_MB → Vercel Blob or UPLOAD_DIR (lib/photoStore.ts) */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {fileSize: env.limits.uploadMaxMb * 1024 * 1024, files: 1},
  fileFilter: (_req, f, cb) =>
    cb(null, /^image\/(jpeg|png|webp)$/.test(f.mimetype) && /\.(jpe?g|png|webp)$/i.test(f.originalname))
});
adminListings.post('/photo', requirePage('properties'), (req, res, next) => {
  if (!canStorePhotos())
    return res.status(503).json({error: 'Photo storage is not set up yet (BLOB_READ_WRITE_TOKEN).'});
  upload.single('photo')(req, res, err => {
    if (err)
      return res.status(400).json({
        error:
          err.code === 'LIMIT_FILE_SIZE' ? `Photo must be ${env.limits.uploadMaxMb} MB or smaller.` : 'Upload failed.'
      });
    const f = req.file;
    if (!f) return res.status(400).json({error: 'Choose a JPG, PNG or WebP photo.'});
    /* the bytes must really be a JPG, PNG or WebP image: nothing else gets stored and served from our address. A photo
       whose name says another of the three (e.g. a resized JPG still called .png) is stored as what it really is */
    const type = sniffImage(f.buffer);
    if (!type) return res.status(400).json({error: 'This file is not a valid JPG, PNG or WebP photo.'});
    const named = extname(f.originalname).toLowerCase();
    const ext = MEDIA_TYPE[named] === type ? named : EXT_OF[type];
    savePhoto(f.buffer, ext, type).then(url => res.status(201).json({url}), next);
  });
});
