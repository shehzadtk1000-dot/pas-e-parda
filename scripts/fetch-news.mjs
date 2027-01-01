// Pas-e-Parda feed fetcher — GitHub Actions har 30 minute chalata hai.
// Feeds server-side parh kar news.json banata hai; site sirf apni file parhti hai.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const G = q => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=ur&gl=PK&ceid=PK:ur`;
const SOURCES = [
  { source: 'ARY News Urdu', cat: 'Pakistan', url: 'https://urdu.arynews.tv/feed/' },
  { source: 'Express News', cat: 'Pakistan', url: 'https://www.express.pk/feed/' },
  { source: 'Geo News Urdu', cat: 'Pakistan', url: G('site:geonewsurdu.tv') },
  { source: 'Dunya News Urdu', cat: 'Pakistan', url: G('site:urdu.dunyanews.tv') },
  { source: 'UrduPoint', cat: 'Pakistan', url: G('site:urdupoint.com') },
  { source: 'Ilaqai Khabrain', cat: 'Tank District', url: G('ٹانک Tank district Khyber Pakhtunkhwa') },
  { source: 'Ilaqai Khabrain', cat: 'South Waziristan', url: G('جنوبی وزیرستان South Waziristan') },
  { source: 'Ilaqai Khabrain', cat: 'North Waziristan', url: G('شمالی وزیرستان North Waziristan') },
  { source: 'Ilaqai Khabrain', cat: 'D.I. Khan Division', url: G('ڈیرہ اسماعیل خان Dera Ismail Khan') },
];

const decode = s => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
const strip = s => decode(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const pick = (xml, tag) => { const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i')); return m ? m[1] : ''; };

function parseItems(xml, meta) {
  const items = [];
  for (const m of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)) {
    const x = m[1];
    const title = strip(pick(x, 'title'));
    const link = strip(pick(x, 'link'));
    if (!title || !link) continue;
    const descRaw = pick(x, 'description');
    const contentRaw = pick(x, 'content:encoded');
    let img = (x.match(/<media:content[^>]+url="([^"]+)"/i) || x.match(/<enclosure[^>]+url="([^"]+)"/i) ||
               decode(descRaw + contentRaw).match(/<img[^>]+src="([^"]+)"/i) || [])[1] || '';
    const date = strip(pick(x, 'pubDate'));
    items.push({
      title, link, date,
      ts: Date.parse(date) || 0,
      img: decode(img),
      text: strip(descRaw).slice(0, 400),
      source: meta.source, cat: meta.cat,
    });
  }
  return items;
}

const all = [];
for (const s of SOURCES) {
  try {
    let r = await fetch(s.url, { headers: { 'User-Agent': 'Mozilla/5.0 Pas-e-Parda feed fetcher' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) { await new Promise(res => setTimeout(res, 5000));
      r = await fetch(s.url, { headers: { 'User-Agent': 'Mozilla/5.0 Pas-e-Parda feed fetcher' }, signal: AbortSignal.timeout(20000) }); }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const items = parseItems(await r.text(), s).slice(0, 15);
    console.log(s.source, s.cat, items.length);
    all.push(...items);
  } catch (e) { console.warn('FEED FAIL', s.source, s.cat, e.message); }
}

const seen = new Set();
const items = all
  .sort((a, b) => b.ts - a.ts)
  .filter(n => { const k = n.link.split('?')[0] + '|' + n.title; if (seen.has(k)) return false; seen.add(k); return true; })
  .slice(0, 120);

if (items.length) {
  writeFileSync('news.json', JSON.stringify({ updatedAt: new Date().toISOString(), items }, null, 1));
  console.log('news.json likh diya:', items.length, 'khabrain');
} else {
  console.warn('Koi feed nahi mili — purani news.json rehne di');
}

// Admin news: 48 ghante se purani entries file se bhi saaf kar do (auto-erase)
const H48 = 48 * 60 * 60 * 1000;
if (existsSync('admin-news.json')) {
  try {
    const list = JSON.parse(readFileSync('admin-news.json', 'utf8'));
    if (Array.isArray(list)) {
      const fresh = list.filter(n => n && Number.isFinite(n.createdAt) && Date.now() - n.createdAt <= H48);
      if (fresh.length !== list.length) {
        writeFileSync('admin-news.json', JSON.stringify(fresh, null, 1));
        console.log('admin-news saaf:', list.length - fresh.length, 'purani entries hatayin');
      }
    }
  } catch (e) { console.warn('admin-news.json parha nahi gaya:', e.message); }
}
