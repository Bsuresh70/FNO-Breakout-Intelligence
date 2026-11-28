const cache = new Map();
const reply = (statusCode, obj) => ({
  statusCode,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=300",
    "access-control-allow-origin": "*"
  },
  body: JSON.stringify(obj)
});
const decode = s => String(s || "")
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/<[^>]*>/g, "").trim();
const field = (block, name) => decode((block.match(new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i")) || [])[1] || "");
const positive = [
  ["order win", /\\b(wins? (a |an )?(major |large )?order|bags? (a |an )?order|secures? (a |an )?contract|landed? (a |an )?contract)\\b/i, 3],
  ["earnings growth", /\\b(profit|revenue|ebitda|earnings) (jumps?|surges?|rises?|grows?|growth|up)\\b|\\b(net profit|revenue) (doubles?|triples?|beats? estimates?)\\b/i, 2],
  ["positive results", /\\b(strong|record|robust|better-than-expected) (quarter|q[1-4]|results?|earnings|growth)\\b|\\b(results? beat|beats? estimates?|margin expansion)\\b/i, 2],
  ["regulatory approval", /\\b(approval|clearance|nod) (from|by) (sebi|dgca|fda|government|regulator)|\\b(gets? (regulatory )?approval|receives? approval)\\b/i, 2],
  ["business expansion", /\\b(expands?|expansion|new plant|capacity addition|commercial production|launches? new|strategic partnership)\\b/i, 1],
  ["upgrade or dividend", /\\b(upgraded? to buy|buy rating|target price raised|dividend|buyback|share repurchase)\\b/i, 2]
];
const negative = [
  ["fraud or investigation", /\\b(fraud|scam|accounting irregularit|raids?|investigation|probe|chargesheet|money laundering)\\b/i, 3],
  ["regulatory action", /\\b(sebi action|regulatory action|show-cause notice|penalt(y|ies)|fined|ban(ned)?|license suspended|non-compliance)\\b/i, 2],
  ["order loss or cancellation", /\\b(order cancelled|contract terminated|loses? (a |the )?(major )?order|contract cancelled|project scrapped)\\b/i, 3],
  ["earnings weakness", /\\b(loss widens?|posts? loss|profit falls?|profit declines?|revenue falls?|weak results?|misses? estimates?|margin contraction)\\b/i, 2],
  ["debt or default", /\\b(default|insolvency|bankruptcy|debt restructuring|loan fraud|credit downgrade|rating downgraded|interest payment default)\\b/i, 3],
  ["management or promoter risk", /\\b(promoter pledge|promoter resigns?|auditor resigns?|ceo resigns?|cfo resigns?|governance concerns)\\b/i, 2],
  ["operations or litigation", /\\b(plant shutdown|production halt|fire at|major accident|fatal accident|lawsuit|court rejects?|tax demand|ed attaches?)\\b/i, 2],
  ["negative outlook", /\\b(downgraded to sell|sell rating|target price cut|outlook negative|guidance cut|downgrade)\\b/i, 2]
];
function sentiment(items) {
  let p = 0, n = 0, reasons = [];
  for (const item of items) {
    const text = item.title + " " + item.description;
    for (const [label, re, weight] of positive) if (re.test(text)) { p += weight; reasons.push("Positive: " + label); }
    for (const [label, re, weight] of negative) if (re.test(text)) { n += weight; reasons.push("Negative: " + label); }
  }
  let label = "NEUTRAL";
  if (p > 0 && n === 0) label = "POSITIVE";
  else if (n > 0 && p === 0) label = "NEGATIVE";
  else if (p > 0 && n > 0) label = "MIXED";
  return { sentiment: label, positiveScore: p, negativeScore: n, reasons: [...new Set(reasons)].slice(0, 5) };
}
async function getNews(symbol) {
  const key = symbol.toUpperCase(), cached = cache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.value;
  const query = encodeURIComponent('"' + key + '" NSE stock');
  const url = "https://news.google.com/rss/search?q=" + query + "&hl=en-IN&gl=IN&ceid=IN:en";
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 FNO-Breakout-Intelligence/1.6", "Accept": "application/rss+xml, application/xml, text/xml" } });
  if (!response.ok) throw new Error("Google News HTTP " + response.status);
  const xml = await response.text(), now = Date.now(), cutoff = now - 7 * 86400000;
  const items = (xml.match(/<item[\\s>][\\s\\S]*?<\\/item>/gi) || []).map(block => {
    const title = field(block, "title"), description = field(block, "description");
    const pubDate = field(block, "pubDate"), link = field(block, "link"), source = field(block, "source");
    const time = Date.parse(pubDate);
    return { title, description, publishedAt: Number.isFinite(time) ? new Date(time).toISOString() : null, link, source, _time: time };
  }).filter(x => x.title && Number.isFinite(x._time) && x._time >= cutoff && x._time <= now + 86400000)
    .sort((a, b) => b._time - a._time).slice(0, 8)
    .map(({ _time, ...item }) => item);
  const result = { symbol: key, checkedAt: new Date().toISOString(), windowDays: 7, articles: items, ...sentiment(items) };
  cache.set(key, { at: now, value: result });
  return result;
}
export const handler = async event => {
  const raw = event.queryStringParameters?.symbols || event.queryStringParameters?.symbol || "";
  const symbols = [...new Set(raw.split(",").map(x => x.trim().toUpperCase()).filter(x => /^[A-Z0-9&-]{1,25}$/.test(x)))].slice(0, 30);
  if (!symbols.length) return reply(400, { error: "Provide one or more comma-separated NSE symbols." });
  const results = {};
  let cursor = 0;
  const workers = Array.from({ length: Math.min(5, symbols.length) }, async () => {
    while (cursor < symbols.length) {
      const symbol = symbols[cursor++];
      try { results[symbol] = await getNews(symbol); }
      catch (error) { results[symbol] = { symbol, sentiment: "UNAVAILABLE", articles: [], error: error.message, checkedAt: new Date().toISOString() }; }
    }
  });
  await Promise.all(workers);
  return reply(200, { results, source: "Google News RSS", generatedAt: new Date().toISOString() });
};
