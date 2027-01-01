// The COTS catalog (CATALOG.md, phase C). Reads the FRC vendors' public product lists into
// `cots_items`, one row per buyable item, and the Bank of Israel dollar rate into `fx_rates`.
//
//  - Shopify stores (WCP, AndyMark, ThriftyBot, CTRE, Redux, Limelight, Luma, Last Anvil): the public
//    `/products.json`, 250 a page, one request a second, with a plain user agent (a browser one gets
//    a bot check).
//  - Swyft: its products page carries the whole list in the page data.
//  - REV: a product sitemap and the product data on each page, 60 pages a run, every night until it's
//    through, then it waits for the week.
//  - pg_cron calls `catalog_kick()` weekly, which calls this once per vendor; `{ "fx": true }` reads
//    the rate on weekdays. Nobody signs in: it only reads public pages and writes the catalog.
//  - Hidden on the way in: FTC, FLL, field and game elements, merch, gift cards, the "Ships from
//    Sydney" copies, electronics the wiring planner doesn't have (electronics.ts). A hand choice (hidden_by a person) is never undone by the sync.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { sortElectronics } from './electronics.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const UA = { 'user-agent': 'curl/8.0', accept: '*/*' }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Row = {
  key: string
  vendor: string
  sku: string | null
  title: string
  variant: string | null
  category: string
  vendor_type: string | null
  tags: string[]
  price_usd: number | null
  price_from: boolean
  image: string | null
  url: string | null
  grams: number | null
  available: boolean | null
  discontinued: boolean
  hidden: string | null
  hidden_by: string | null
  seen_at: string
  gone_at: null
}

async function get(url: string, tries = 3): Promise<Response> {
  let last: Response | null = null
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: UA })
      if (r.ok || r.status === 404) return r
      last = r
    } catch (_) {
      /* network blip: try again */
    }
    await sleep(2000 * (i + 1))
  }
  return last ?? new Response('', { status: 599 })
}

// ---------- Sorting into Steamhub's categories ----------

const RULES: [string, RegExp][] = [
  ['vision', /limelight|\bluma\b|luma p\d|thrifty ?cam|thriftiest cam|\bcamera|photonvision|\bvision\b|hailo|targeting light/],
  ['pneumatics', /pneumatic|solenoid|air cylinder|\bcylinder|compressor|air tank|push.?to.?connect|\bpcm\b|\bph\b pneumatic/],
  ['sensors', /sensor|encoder|cancoder|canand(mag|color|gyro)|\bgyro|\bimu\b|pigeon|limit switch|beam ?break|time.of.flight|\btof\b|navx/],
  ['electronics', /talon|spark ?(max|flex|mini)|motor controller|\bcontroller|roborio|systemcore|\bradio\b|\bpdh\b|\bpdp\b|power distribution|breaker|\bfuse|battery|batteries|charger|canivore|candle|\bled\b|\bleds\b|\bvrm\b|regulator|lumaswitch|switch 2|\bpoe\b|power ?tap|zinc-v|canbus|can bus|mpm|\bmph\b|\bpdb\b|thrifty nova|\bnova\b|victor|canifier|\bhero\b|powerhub|canjunction|mitocandria|software|signal light|button board|resistor/],
  ['wiring', /cable|\bwire|connector|powerpole|anderson|\bwago|molex|terminal|crimp|ferrule|heat ?shrink|\bjst\b|harness|lever nut|\bxt\d0|\bsb50|ring term/],
  ['gearboxes', /gearbox|maxplanetary|versaplanetary|ultraplanetary|planetary|cartridge|gear ?set|ratio set|toughbox|sport gearbox/],
  ['swerve', /swerve|\bmk4|\bmk5|\bx2s?i?\b|\bx2st|module/],
  ['mechanisms', /telescope|elevator|turret|shooter system|climber|cascade|in a box|lift system|arm joint|stage kit|ratchet|friction brake|roller system/],
  ['motors', /\bmotor|kraken|falcon|\bneo\b|neo 550|vortex|minion|\bcim\b|\b775|\bbag motor|servo/],
  ['pulleys', /pulley/],
  ['sprockets', /sprocket/],
  ['belts', /\bbelt|\bhtd\b.*\d+t|\bgt2\b.*belt|timing belt|belting/],
  ['chain', /\bchain\b|master link|connecting link|#\d\dh? [\d.]+ link|\bhalf link/],
  ['gears', /\bgear|pinion|bevel/],
  ['bearings', /bearing|bushing|sleeve/],
  ['wheels', /wheel|\bomni\b|mecanum|tread|colson|stealth|compliant|grip roller|roller(s)?\b/],
  ['hubs & spacers', /\bhub|spacer|collar|adapter|standoff|insert|shim/],
  ['shafts', /shaft|hex stock|\baxle|spline|thunderhex|rounded hex|hex bar|maxspline/],
  ['structure', /tube|tubing|extrusion|\bplate|\bsheet|gusset|bracket|\bangle\b|channel|polycarb|panel|\bplug|composite|\bmaxtube|chassis|\bframe\b|am14u|nutstrip|motion block|hinge/],
  ['hardware', /screw|\bbolt|\bnut\b|\bnuts\b|washer|rivet|\bpin\b|\bpins\b|retaining|clip|zip tie|cable tie|fastener|\bkey\b|keys\b|spring|\bshcs|\bbhcs|\bfhcs|snap ?ring|e-clip|\brope\b|dyneema|turnbuckle|latch|magnet|hook and loop|velcro|lift point|hook|coupler/],
  ['tools', /\btool|wrench|driver|drill|\bbit\b|\bbits\b|end ?mill|reamer|broach|\btap\b|cutter|\bsaw\b|clamp|3d print|filament|crimper|caliper|\bvise|router|laser|cnc|countersink|deburr|glasses|gloves|robot cart|mouse pad|tensioning cam|loctite|threadlock|adhesive|epoxy|\bpla\b|petg|spool|superpit|table kit/],
  ['bumpers', /bumper|pool noodle|fabric/],
]

function categorize(text: string): string {
  const t = text.toLowerCase()
  for (const [cat, re] of RULES) if (re.test(t)) return cat
  return 'other'
}

const FTC_TAGS = /first® tech challenge|first tech challenge|ftc motors|ftc sensors|ftc accessories|release - ftc|ftc robot build|ftc kickoff/i
function whyHidden(title: string, variant: string | null, type: string | null, tags: string[], extra = ''): string | null {
  const t = `${title} ${variant ?? ''}`.toLowerCase()
  const meta = `${type ?? ''} | ${tags.join(' | ')} | ${extra}`
  if (/^ships from sydney/i.test(title)) return 'duplicate'
  if (/gift ?card/i.test(t) || /giftcard/i.test(meta)) return 'gift'
  if (/lego league|\bfll\b/i.test(t + meta)) return 'fll'
  if (/\bftc\b|tetrix|\brobits\b/i.test(t) || FTC_TAGS.test(meta) || /\brobits\b|rev duo|\bftc\b/i.test(type ?? '') || /rev duo|\bftc\b/i.test(extra)) return 'ftc'
  if (/merchandise|apparel/i.test(meta) || /t-shirt|\bshirt|hoodie|sweatshirt|beanie|panel hat|(?<!sensor )\bhat\b|sticker|lanyard|\bmug\b|water bottle|keychain|\bposter|\bsocks\b|wrist ?band|drawstring bag/i.test(t)) return 'merch'
  if (/perimeter/i.test(meta) || /field (element|kit|tape|perimeter|carpet)|full field|half field|scoring element|scoring post|biocore|reefscape|rebuilt™|biobuzz|decode™|\bpollen\b|crescendo|charged up|rapid react|field carpet|guardrail/i.test(t)) return 'field'
  if (/game (piece|element)/i.test(t) && !/wheel|intake|roller/i.test(t)) return 'field'
  if (/\bcnc machine|laser cutter|omio cnc/i.test(t)) return 'machine'
  return null
}

// ---------- Readers ----------

type ShopifyVariant = { id: number; title: string; sku: string | null; price: string; available: boolean; grams: number; featured_image?: { src: string } | null }
type ShopifyProduct = { id: number; title: string; handle: string; product_type: string; tags: string[]; variants: ShopifyVariant[]; images: { src: string }[] }

/**
 * The pages the database fetched a few minutes ago (catalog_fetch), since most stores turn the edge
 * servers away; straight from the store when there are none. Returns each page's products, and
 * how many pages had products (the next fetch asks for one more than that).
 */
// deno-lint-ignore no-explicit-any
async function shopifyPages(db: any, vendor: string, site: string): Promise<ShopifyProduct[][]> {
  const { data: fetched } = await db.rpc('catalog_pages', { p_vendor: vendor })
  const rows = (fetched ?? []) as { page: number; status: number | null; body: string | null }[]
  if (rows.length) {
    const pages: ShopifyProduct[][] = []
    for (const r of rows.sort((a, b) => a.page - b.page)) {
      if (r.status !== 200 || !r.body) throw new Error(`${site} page ${r.page}: ${r.status ?? 'no answer yet'}`)
      const products = (JSON.parse(r.body) as { products: ShopifyProduct[] }).products ?? []
      if (!products.length) return pages
      pages.push(products)
    }
    // Every fetched page was full: the store has grown past what was fetched.
    await db.from('cots_vendors').update({ pages: rows.length + 2 }).eq('vendor', vendor)
    throw new Error(`${site}: more pages than were fetched (${rows.length}); the next run asks for more`)
  }
  const pages: ShopifyProduct[][] = []
  for (let page = 1; page <= 40; page++) {
    const r = await get(`https://${site}/products.json?limit=250&page=${page}`)
    if (!r.ok) throw new Error(`${site} page ${page}: ${r.status}`)
    const { products } = (await r.json()) as { products: ShopifyProduct[] }
    if (!products?.length) break
    pages.push(products)
    if (products.length < 250) break
    await sleep(1100)
  }
  return pages
}

// deno-lint-ignore no-explicit-any
async function readShopify(db: any, vendor: string, site: string, now: string): Promise<Row[]> {
  const out: Row[] = []
  const pages = await shopifyPages(db, vendor, site)
  await db.from('cots_vendors').update({ pages: Math.max(1, pages.length) }).eq('vendor', vendor)
  for (const products of pages) {
    for (const p of products) {
      const tags = Array.isArray(p.tags) ? p.tags : String(p.tags ?? '').split(',').map((x) => x.trim()).filter(Boolean)
      for (const v of p.variants ?? []) {
        const sku = (v.sku ?? '').trim() || null
        // WCP's grouped pages are landing pages without SKUs; its real items are the per-SKU pages.
        if (vendor === 'WCP' && !sku) continue
        const variant = !v.title || v.title === 'Default Title' ? null : v.title
        const price = Number(v.price)
        out.push({
          key: `${vendor}:${sku ? sku.toLowerCase() : `v${v.id}`}`,
          vendor,
          sku,
          title: p.title.trim(),
          variant,
          category: categorize(`${p.title} ${variant ?? ''} ${p.product_type ?? ''}`),
          vendor_type: p.product_type || null,
          tags: tags.filter((t) => !/^(ignore|migrated product|view all|parent page|searchanise_ignore|stoq-|syncca|combinedlisting)/i.test(t)).slice(0, 12),
          price_usd: Number.isFinite(price) && price > 0 ? price : null,
          price_from: false,
          image: v.featured_image?.src ?? p.images?.[0]?.src ?? null,
          url: `https://${site}/products/${p.handle}${p.variants.length > 1 ? `?variant=${v.id}` : ''}`,
          grams: v.grams > 0 ? Math.round(v.grams) : null,
          available: typeof v.available === 'boolean' ? v.available : null,
          discontinued: tags.some((t) => /^discontinued$/i.test(t)),
          hidden: whyHidden(p.title, variant, p.product_type, tags),
          hidden_by: 'sync',
          seen_at: now,
          gone_at: null,
        })
      }
    }
  }
  return out
}

/** Swyft's site is built on Shopify but has no public list; its products page carries them in the page data. */
async function readSwyft(now: string): Promise<Row[]> {
  const r = await get('https://swyftrobotics.com/products')
  if (!r.ok) throw new Error(`swyftrobotics.com: ${r.status}`)
  const html = await r.text()
  let flight = ''
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) flight += JSON.parse(m[1])
  const i = flight.indexOf('"products":[')
  if (i < 0) throw new Error('Swyft: no product list on the page')
  let d = 0
  let j = i + 11
  for (; j < flight.length; j++) {
    const c = flight[j]
    if (c === '[' || c === '{') d++
    else if (c === ']' || c === '}') {
      d--
      if (!d) break
    } else if (c === '"') {
      j++
      while (flight[j] !== '"') {
        if (flight[j] === '\\') j++
        j++
      }
    }
  }
  type SV = { label?: string; priceCents?: number; sku?: string; availableForSale?: boolean; image?: string; shopifyVariantId?: string; weightLabel?: string }
  type SP = { slug: string; sku?: string; name: string; category?: string; priceCents?: number; variants?: SV[]; tags?: string[]; productType?: string; image?: string; availableForSale?: boolean }
  const list = JSON.parse(flight.slice(i + 11, j + 1)) as SP[]
  const out: Row[] = []
  const path: Record<string, string> = { kit: 'kits', material: 'machines', cnc: 'machines', laser: 'machines', giftcard: 'gift-cards' }
  for (const p of list) {
    const vs: SV[] = p.variants?.length ? p.variants : [{ label: undefined, priceCents: p.priceCents, sku: p.sku, availableForSale: p.availableForSale, image: p.image }]
    const tags = (p.tags ?? []).filter((t) => typeof t === 'string')
    for (const v of vs) {
      const sku = (v.sku ?? '').trim() || null
      const variant = v.label && v.label !== '$undefined' ? v.label : null
      const g = /([\d.]+)\s*g\b/.exec(v.weightLabel ?? '')
      out.push({
        key: `Swyft:${sku ? sku.toLowerCase() : `${p.slug}:${variant ?? ''}`}`,
        vendor: 'Swyft',
        sku,
        title: p.name.trim(),
        variant,
        category: categorize(`${p.name} ${variant ?? ''} ${p.productType ?? ''}`),
        vendor_type: p.category ?? null,
        tags: tags.slice(0, 12),
        price_usd: v.priceCents ? v.priceCents / 100 : null,
        price_from: false,
        image: typeof v.image === 'string' ? v.image : typeof p.image === 'string' ? p.image : null,
        url: `https://swyftrobotics.com/${path[p.category ?? ''] ?? p.category ?? 'products'}/${p.slug}`,
        grams: g ? Math.round(Number(g[1])) : null,
        available: typeof v.availableForSale === 'boolean' ? v.availableForSale : null,
        discontinued: false,
        hidden: whyHidden(p.name, variant, p.productType ?? null, tags, p.category === 'giftcard' ? 'giftcard' : ''),
        hidden_by: 'sync',
        seen_at: now,
        gone_at: null,
      })
    }
  }
  return out
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()

/** One REV product page: the family, and each SKU listed in its description ("REV-41-1717 15 Tooth Metal #25 Sprocket"). */
async function readRevPage(url: string, now: string): Promise<Row[]> {
  const r = await get(url, 2)
  if (!r.ok) return []
  const html = await r.text()
  // deno-lint-ignore no-explicit-any
  let product: any = null
  let crumbs = ''
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1])
      if (j['@type'] === 'Product') product = j
      if (j['@type'] === 'BreadcrumbList') crumbs = (j.itemListElement ?? []).map((x: { item?: { name?: string } }) => x.item?.name ?? '').join(' > ')
    } catch (_) {
      /* a broken block: skip it */
    }
  }
  if (!product?.name) return []
  const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers
  const min = Number(offer?.minPrice ?? offer?.price)
  const max = Number(offer?.maxPrice ?? offer?.price)
  const available = offer?.availability ? /InStock|PreOrder/i.test(offer.availability) : null
  const image = typeof product.image === 'string' ? product.image : Array.isArray(product.image) ? product.image[0] : null
  const family = decode(String(product.name))
  const desc = decode(String(product.description ?? ''))
  const extra = crumbs
  const base = {
    vendor: 'REV',
    vendor_type: crumbs.split(' > ').slice(1, -1).join(' > ') || null,
    tags: [] as string[],
    price_usd: Number.isFinite(min) && min > 0 ? min : null,
    price_from: Number.isFinite(min) && Number.isFinite(max) && max > min,
    image,
    url: String(product.url ?? url),
    grams: null,
    available,
    discontinued: /discontinued/i.test(family),
    hidden_by: 'sync',
    seen_at: now,
    gone_at: null as null,
  }
  const out: Row[] = []
  const seen = new Set<string>()
  // "REV-41-1717 15 Tooth Metal #25 Sprocket STEP FILE ONSHAPE DRAWING REV-41-1720 ..."
  for (const m of desc.matchAll(/\b(REV-\d{2}-\d{4}(?:-[A-Z0-9]+)?)\s+(.+?)(?=\s+(?:STEP FILE|ONSHAPE|DRAWING|CAD|REV-\d{2}-\d{4})|$)/g)) {
    const sku = m[1]
    // "QTY 4" rows are what's inside a kit, not things sold on their own (they have their own pages).
    if (/\bQTY\b/.test(m[2])) continue
    let name = m[2].replace(/\s*(STEP|PDF|ONSHAPE|CAD|DRAWING|Documentation|Overview|Specifications)\b.*$/i, '').replace(/\s+\d+(\.\d+)?g \[[\d.]+lb\]/, '').trim().slice(0, 160)
    // Belt and chain tables list only teeth and length ("88 22.00in [558.8mm]"): the family name goes first.
    if (/^\d/.test(name)) name = `${family} ${name}`
    // A row whose only words were its CAD links: the family's name.
    if (!name) name = family
    if (seen.has(sku) || !name || name.length < 3) continue
    seen.add(sku)
    out.push({
      ...base,
      key: `REV:${sku.toLowerCase()}`,
      sku,
      title: name,
      variant: null,
      category: categorize(`${name} ${family} ${crumbs}`),
      // One price for the whole family: the lowest, marked "from" when they differ.
      hidden: whyHidden(name, null, null, [], extra),
    })
  }
  if (!out.length) {
    // A single product: its SKU is in the page (data-product-sku) or the title.
    const sku = /data-product-sku[^>]*>\s*(REV-[\w-]+)/.exec(html)?.[1] ?? /\b(REV-\d{2}-\d{4}(?:-[A-Z0-9]+)?)\b/.exec(desc)?.[1] ?? null
    out.push({
      ...base,
      key: `REV:${sku ? sku.toLowerCase() : `p${product.sku ?? url}`}`,
      sku,
      title: family,
      variant: null,
      category: categorize(`${family} ${crumbs}`),
      hidden: whyHidden(family, null, null, [], extra),
    })
  }
  return out
}

// ---------- Saving ----------

// deno-lint-ignore no-explicit-any
async function save(db: any, vendor: string, rows: Row[]) {
  // One row per key: the shown copy wins over a hidden one ("Ships from Sydney" shares SKUs).
  const byKey = new Map<string, Row>()
  for (const r of rows) {
    const had = byKey.get(r.key)
    if (!had || (had.hidden && !r.hidden)) byKey.set(r.key, r)
  }
  const all = [...byKey.values()]
  // Electronics keeps only what the team's wiring planner has; cables, mounts and tools go to their own section.
  for (const r of all) {
    const e = sortElectronics(r.title, r.variant, r.category)
    r.category = e.category
    r.hidden ??= e.hidden
  }
  // Someone hid or showed these by hand: keep their choice.
  const { data: hand } = await db.from('cots_items').select('key').eq('vendor', vendor).not('hidden_by', 'is', null).neq('hidden_by', 'sync')
  const keep = new Set((hand ?? []).map((x: { key: string }) => x.key))
  // CTRE resells WCP items under WCP's own SKUs: WCP's row is the one to show.
  if (vendor === 'CTRE') {
    const wcp = all.filter((r) => r.sku && /^WCP-/i.test(r.sku)).map((r) => `WCP:${r.sku!.toLowerCase()}`)
    const have = new Set<string>()
    for (let i = 0; i < wcp.length; i += 200) {
      const { data } = await db.from('cots_items').select('key').in('key', wcp.slice(i, i + 200)).is('gone_at', null)
      for (const x of data ?? []) have.add(x.key)
    }
    for (const r of all) if (!r.hidden && r.sku && have.has(`WCP:${r.sku.toLowerCase()}`)) r.hidden = 'duplicate'
  }
  const auto = all.filter((r) => !keep.has(r.key))
  const manual = all.filter((r) => keep.has(r.key)).map(({ hidden: _h, hidden_by: _b, ...r }) => r)
  for (const [list, i] of [auto, manual].flatMap((l) => Array.from({ length: Math.ceil(l.length / 500) }, (_, k) => [l, k] as const))) {
    const { error } = await db.from('cots_items').upsert(list.slice(i * 500, i * 500 + 500), { onConflict: 'key' })
    if (error) throw new Error(`saving ${vendor}: ${error.message}`)
  }
  return all.length
}

// ---------- The dollar ----------

// deno-lint-ignore no-explicit-any
async function readFx(db: any) {
  const r = await get('https://boi.org.il/PublicApi/GetExchangeRate?key=USD')
  if (!r.ok) throw new Error(`Bank of Israel: ${r.status}`)
  const j = (await r.json()) as { currentExchangeRate?: number; lastUpdate?: string }
  const rate = Number(j.currentExchangeRate)
  if (!(rate > 2 && rate < 10)) throw new Error(`Bank of Israel: odd rate ${j.currentExchangeRate}`)
  const day = new Date(j.lastUpdate ?? Date.now()).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })
  const { error } = await db.from('fx_rates').upsert({ day, usd_ils: rate, at: new Date().toISOString() }, { onConflict: 'day' })
  if (error) throw new Error(error.message)
  return { day, rate }
}

// ---------- The run ----------

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const body = (await req.json().catch(() => ({}))) as { vendor?: string; fx?: boolean }

  if (body.fx) {
    try {
      return json(await readFx(db))
    } catch (e) {
      return json({ error: String((e as Error).message ?? e) }, 502)
    }
  }

  const { data: v } = await db.from('cots_vendors').select('*').eq('vendor', body.vendor ?? '').maybeSingle()
  if (!v) return json({ error: 'Name a vendor from cots_vendors' }, 400)
  const now = new Date().toISOString()
  const hours = (t: string | null) => (t ? (Date.now() - new Date(t).getTime()) / 3600000 : Infinity)

  try {
    if (v.how === 'rev') {
      // Through the sitemap 60 pages a run; a finished pass waits six days.
      if (v.cursor === 0 && hours(v.last_ok) < 24 * 6) return json({ skipped: 'REV was read this week' })
      const sm = await get('https://www.revrobotics.com/xmlsitemap.php?type=products&page=1')
      const urls = [...(await sm.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim())
      if (!urls.length) throw new Error('REV: empty sitemap')
      const start = v.cursor >= urls.length ? 0 : v.cursor
      const batch = urls.slice(start, start + 60)
      const rows: Row[] = []
      for (let k = 0; k < batch.length; k += 3) {
        const got = await Promise.all(batch.slice(k, k + 3).map((u) => readRevPage(u, now)))
        rows.push(...got.flat())
        await sleep(800)
      }
      const n = await save(db, 'REV', rows)
      const next = start + batch.length
      const done = next >= urls.length
      // A whole pass done: what REV stopped listing since the pass began is gone.
      const passStart = start === 0 ? now : v.last_run
      if (done && passStart) await db.from('cots_items').update({ gone_at: now }).eq('vendor', 'REV').lt('seen_at', passStart).is('gone_at', null)
      const { count } = await db.from('cots_items').select('key', { count: 'exact', head: true }).eq('vendor', 'REV').is('gone_at', null)
      await db
        .from('cots_vendors')
        .update({ cursor: done ? 0 : next, last_run: start === 0 ? now : v.last_run, last_ok: done ? now : v.last_ok, items: count ?? 0, error: null })
        .eq('vendor', 'REV')
      return json({ vendor: 'REV', pages: batch.length, items: n, next: done ? 'done' : `${next} of ${urls.length}` })
    }

    if (hours(v.last_run) < 1) return json({ skipped: `${v.vendor} was read in the last hour` })
    await db.from('cots_vendors').update({ last_run: now }).eq('vendor', v.vendor)
    const rows = v.how === 'swyft' ? await readSwyft(now) : await readShopify(db, v.vendor, v.site, now)
    if (!rows.length) throw new Error(`${v.vendor}: no products came back`)
    const n = await save(db, v.vendor, rows)
    // What the vendor no longer lists is marked gone (kept, since bought parts may point at it).
    await db.from('cots_items').update({ gone_at: now }).eq('vendor', v.vendor).lt('seen_at', now).is('gone_at', null)
    await db.from('cots_vendors').update({ last_ok: now, items: n, error: null }).eq('vendor', v.vendor)
    return json({ vendor: v.vendor, items: n, hidden: rows.filter((r) => r.hidden).length })
  } catch (e) {
    const msg = String((e as Error).message ?? e).slice(0, 400)
    await db.from('cots_vendors').update({ error: msg, last_run: now }).eq('vendor', v.vendor)
    return json({ error: msg }, 502)
  }
})
