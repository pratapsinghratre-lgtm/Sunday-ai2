// ============================================================================
// JARVIS AI - COMPLETE v3.3 (ALL FEATURES + SELF-UPGRADE + DELTA FIBONACCI)
// ============================================================================

const { GoogleGenAI } = require("@google/genai");
const https = require("https");
const fs = require("fs");
const path = require("path");

const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

const keepAliveAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 25,
  keepAliveMsecs: 10000,
});

// ----------------------------------------------------------------------------
// 1. IN-MEMORY CACHE
// ----------------------------------------------------------------------------
const responseCache = new Map();

function getCache(key) {
  const item = responseCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiry) {
    responseCache.delete(key);
    return null;
  }
  return item.data;
}

function setCache(key, data, ttlSeconds = 60) {
  if (responseCache.size > 500) {
    const firstKey = responseCache.keys().next().value;
    responseCache.delete(firstKey);
  }
  responseCache.set(key, {
    data,
    expiry: Date.now() + ttlSeconds * 1000,
  });
}

// ----------------------------------------------------------------------------
// 2. PERSISTENT SELF-UPGRADE & DYNAMIC MEMORY ENGINE
// ----------------------------------------------------------------------------
const MEMORY_FILE = process.env.VERCEL
  ? path.join("/tmp", "jarvis_memory.json")
  : path.join(__dirname, "jarvis_memory.json");

function loadMemory() {
  try {
    if (fs.existsSync(MEMORY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MEMORY_FILE, "utf8"));
      return {
        learnedRules: Array.isArray(parsed.learnedRules) ? parsed.learnedRules : [],
        customStocks: parsed.customStocks && typeof parsed.customStocks === "object" ? parsed.customStocks : {},
        userFacts: Array.isArray(parsed.userFacts) ? parsed.userFacts : [],
        customShortcuts: parsed.customShortcuts && typeof parsed.customShortcuts === "object" ? parsed.customShortcuts : {},
      };
    }
  } catch (error) {
    console.error("Memory read warning:", error.message);
  }
  return { learnedRules: [], customStocks: {}, userFacts: [], customShortcuts: {} };
}

function saveMemory(memData) {
  try {
    fs.writeFileSync(MEMORY_FILE, JSON.stringify(memData, null, 2), "utf8");
    return true;
  } catch (error) {
    console.error("Memory write warning:", error.message);
    return false;
  }
}

// ----------------------------------------------------------------------------
// 3. SYSTEM INSTRUCTIONS
// ----------------------------------------------------------------------------
const BASE_SYSTEM_INSTRUCTION = `
You are JARVIS AI, an ultra-fast, helpful, self-upgrading personal assistant.
Reply naturally in Hindi or Hinglish when appropriate.
Keep simple answers short, crisp, and fast. Explain complex tasks step by step.
Use supplied conversation history and learned memory. Never claim to remember chats not supplied.
Never invent facts, prices, news, or government rules. State uncertainty clearly.

TRADING & CHART IMAGES:
If the user uploads a trading chart image, read the visible Swing High and Swing Low prices from the chart and calculate exact Fibonacci levels (0.382, 0.500, 0.618) and the 2.6 range formula ((High - Low) / 2.6).
Explain market concepts, candlesticks, RSI, support, resistance and indicators for education.
Never promise profits, predict guaranteed outcomes, or give personalized buy/sell instructions.

CSC (COMMON SERVICE CENTRE):
Explain general CSC services, Digital Seva Portal workflows, and required documents.
Recommend checking official portals (digitalseva.csc.gov.in). Never ask for OTPs or passwords.
`;

function getDynamicSystemInstruction() {
  const mem = loadMemory();
  let dynamicSection = "";
  if (mem.userFacts.length > 0) {
    dynamicSection += "\nLEARNED USER FACTS:\n- " + mem.userFacts.join("\n- ");
  }
  if (mem.learnedRules.length > 0) {
    dynamicSection += "\nSELF-UPGRADED BEHAVIOR RULES (FOLLOW STRICTLY):\n- " + mem.learnedRules.join("\n- ");
  }
  return BASE_SYSTEM_INSTRUCTION + dynamicSection;
}

// ----------------------------------------------------------------------------
// 4. NETWORK & FORMATTING HELPERS
// ----------------------------------------------------------------------------
function sendJSON(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.end(JSON.stringify(data));
}

function fetchText(url, timeout = REQUEST_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        agent: keepAliveAgent,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) JARVIS-AI/3.3",
          Accept: "application/json, text/plain, */*",
        },
      },
      (response) => {
        let data = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          data += chunk;
          if (Buffer.byteLength(data, "utf8") > MAX_RESPONSE_BYTES) {
            request.destroy(new Error("External response too large."));
          }
        });
        response.on("end", () => {
          if (response.statusCode < 200 || response.statusCode >= 300) {
            reject(new Error(`HTTP ${response.statusCode}`));
            return;
          }
          resolve(data);
        });
      }
    );
    request.setTimeout(timeout, () => request.destroy(new Error("Request timed out.")));
    request.on("error", reject);
  });
}

async function fetchJSON(url) {
  const text = await fetchText(url);
  return JSON.parse(text);
}

function formatINR(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "Unavailable";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(number);
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function safeNumber(value, digits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : "Unavailable";
}

function getRequestBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  const items = history
    .filter(
      (item) =>
        item &&
        typeof item === "object" &&
        ["user", "assistant", "model"].includes(item.role) &&
        typeof item.content === "string" &&
        item.content.trim()
    )
    .slice(-14)
    .map((item) => ({
      role: item.role === "assistant" ? "model" : item.role,
      content: item.content.trim().slice(0, 4500),
    }));

  const result = [];
  for (const item of items) {
    const previous = result[result.length - 1];
    if (previous && previous.role === item.role) {
      previous.content += "\n" + item.content;
    } else {
      result.push({ ...item });
    }
  }
  while (result.length && result[0].role !== "user") {
    result.shift();
  }
  return result;
}

function getImageParts(body) {
  const image = body.image || body.imageBase64 || body.imageData;
  if (!image || typeof image !== "string") return [];
  const match = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  const mimeType = match ? match[1] : body.mimeType || "image/jpeg";
  const base64 = (match ? match[2] : image).replace(/\s/g, "");
  if (!base64) return [];
  return [{ type: "image", data: base64, mime_type: mimeType }];
}
// ----------------------------------------------------------------------------
// 5. FAST GEMINI + OPENROUTER FALLBACK ENGINE
// ----------------------------------------------------------------------------
async function askGemini(prompt, imageParts = [], history = []) {
  const apiKey = process.env.GEMINI_API_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const validHistory = sanitizeHistory(history);

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const contents = validHistory.map((item) => ({
        role: item.role,
        parts: [{ text: item.content }],
      }));

      const currentParts = [{ text: prompt }];
      imageParts.forEach((img) => {
        currentParts.push({ inlineData: { data: img.data, mimeType: img.mime_type } });
      });
      contents.push({ role: "user", parts: currentParts });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents,
        config: { systemInstruction: getDynamicSystemInstruction() },
      });

      if (response && response.text) return response.text;
    } catch (geminiError) {
      console.warn("Gemini fallback:", geminiError.message);
    }
  }

  if (openRouterKey) {
    const orMessages = [
      { role: "system", content: getDynamicSystemInstruction() },
      ...validHistory.map((item) => ({
        role: item.role === "model" ? "assistant" : "user",
        content: item.content,
      })),
      { role: "user", content: prompt },
    ];

    const orRes = await fetch("https://openrouter.ai", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openRouterKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: orMessages,
      }),
    });

    if (orRes.ok) {
      const orData = await orRes.json();
      const text = orData && orData.choices && orData.choices[0] && orData.choices[0].message && orData.choices[0].message.content;
      if (text) return text;
    }
  }

  throw new Error("AI सर्वर अभी व्यस्त है। कृपया थोड़ी देर बाद प्रयास करें।");
}

// ----------------------------------------------------------------------------
// 6. CRYPTO LIVE PRICES (COINGECKO)
// ----------------------------------------------------------------------------
function asksForCrypto(message) {
  const text = String(message || "").toLowerCase();
  const hasCrypto = /\b(bitcoin|btc|ethereum|eth|crypto|solana|sol|doge)\b/.test(text);
  const hasPrice = /\b(price|rate|value|live|current|latest|cost)\b/.test(text) || /कीमत|भाव|दाम/.test(text);
  return hasCrypto && hasPrice;
}

async function getCryptoPrices() {
  const cached = getCache("crypto_prices");
  if (cached) return cached;

  const url = "https://coingecko.com";
  const data = await fetchJSON(url);
  setCache("crypto_prices", data, 45);
  return data;
}

function buildCryptoReply(data) {
  if (!data || (!data.bitcoin && !data.ethereum)) {
    return "अभी crypto prices उपलब्ध नहीं हैं। बाद में कोशिश करें।";
  }
  function describe(name, item) {
    if (!item) return `${name}: unavailable`;
    const lines = [`${name}:`];
    if (Number.isFinite(Number(item.inr))) lines.push(`INR: ${formatINR(item.inr)}`);
    if (Number.isFinite(Number(item.usd))) lines.push(`USD: $${Number(item.usd).toLocaleString("en-US")}`);
    if (Number.isFinite(Number(item.usd_24h_change))) lines.push(`24-hour change: ${Number(item.usd_24h_change).toFixed(2)}%`);
    return lines.join("\n");
  }
  return [
    "Crypto price information:",
    describe("Bitcoin (BTC)", data.bitcoin),
    describe("Ethereum (ETH)", data.ethereum),
    data.solana ? describe("Solana (SOL)", data.solana) : "",
    `Checked: ${formatTime(new Date())}`,
    "",
    "Prices can change quickly and may be delayed. This is information, not a trading recommendation.",
  ].filter(Boolean).join("\n");
}

// ----------------------------------------------------------------------------
// 6B. DELTA EXCHANGE LIVE FIBONACCI & 2.6 FORMULA ENGINE
// ----------------------------------------------------------------------------
function detectDeltaFibRequest(message) {
  const text = String(message || "").toLowerCase();
  const asksFib = /\b(fib|fibonacci|2\.6|retracement|swing|golden|लेवल|फिबोनाची)\b/.test(text);
  if (!asksFib) return null;

  let symbol = "BTCUSD";
  if (/\b(eth|ethereum)\b/.test(text)) symbol = "ETHUSD";
  else if (/\b(sol|solana)\b/.test(text)) symbol = "SOLUSD";
  else if (/\b(xrp|ripple)\b/.test(text)) symbol = "XRPUSD";
  else if (/\b(doge|dogecoin)\b/.test(text)) symbol = "DOGEUSD";
  else {
    const customPair = text.match(/\b([a-z]{2,8}usd)\b/i);
    if (customPair) symbol = customPair[1].toUpperCase();
  }

  let resolution = "1h";
  let lookbackHours = 72;
  if (/\b(5m|5 min|5 मिनट)\b/.test(text)) { resolution = "5m"; lookbackHours = 12; }
  else if (/\b(15m|15 min|15 मिनट)\b/.test(text)) { resolution = "15m"; lookbackHours = 24; }
  else if (/\b(4h|4 hour|4 घंटे)\b/.test(text)) { resolution = "4h"; lookbackHours = 168; }
  else if (/\b(1d|daily|day|1 दिन)\b/.test(text)) { resolution = "1d"; lookbackHours = 720; }

  return { symbol, resolution, lookbackHours };
}

async function getDeltaFibonacciData({ symbol, resolution, lookbackHours }) {
  const cacheKey = `delta_fib_${symbol}_${resolution}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const endTime = Math.floor(Date.now() / 1000);
  const startTime = endTime - lookbackHours * 3600;
  const query = `symbol=${encodeURIComponent(symbol)}&resolution=${encodeURIComponent(resolution)}&start=${startTime}&end=${endTime}`;

  let data = null;
  try {
    data = await fetchJSON(`https://delta.exchange{query}`);
  } catch (e) {
    data = await fetchJSON(`https://delta.exchange{query}`);
  }

  if (!data || !data.success || !Array.isArray(data.result) || data.result.length < 5) {
    throw new Error(`Delta Exchange पर ${symbol} का लाइव डेटा नहीं मिला।`);
  }

  const candles = [...data.result].reverse();
  let swingHigh = -Infinity;
  let swingLow = Infinity;
  let highIdx = 0;
  let lowIdx = 0;

  candles.forEach((c, idx) => {
    const h = Number(c.high);
    const l = Number(c.low);
    if (Number.isFinite(h) && h > swingHigh) { swingHigh = h; highIdx = idx; }
    if (Number.isFinite(l) && l < swingLow) { swingLow = l; lowIdx = idx; }
  });

  const currentPrice = Number(candles[candles.length - 1].close);
  const diff = swingHigh - swingLow;

  let trend, fib382, fib500, fib618;
  if (highIdx > lowIdx) {
    trend = "Uptrend (तेज़ी के बाद नीचे के सपोर्ट लेवल्स)";
    fib382 = swingHigh - diff * 0.382;
    fib500 = swingHigh - diff * 0.500;
    fib618 = swingHigh - diff * 0.618;
  } else {
    trend = "Downtrend (गिरावट के बाद ऊपर के रेजिस्टेंस लेवल्स)";
    fib382 = swingLow + diff * 0.382;
    fib500 = swingLow + diff * 0.500;
    fib618 = swingLow + diff * 0.618;
  }

  const report = {
    symbol,
    resolution,
    trend,
    currentPrice,
    swingHigh,
    swingLow,
    rangeDiff: diff,
    formula26Target: diff / 2.6,
    fib382,
    fib500,
    fib618,
  };

  setCache(cacheKey, report, 45);
  return report;
}

function buildDeltaFibReply(r) {
  return [
    `📊 **Delta Exchange Live Fibonacci (${r.symbol} | ${r.resolution})**`,
    `• **मार्केट ट्रेंड:** ${r.trend}`,
    `• **Current Price:** $${safeNumber(r.currentPrice, 2)}`,
    `• **Swing High:** $${safeNumber(r.swingHigh, 2)}`,
    `• **Swing Low:** $${safeNumber(r.swingLow, 2)}`,
    "",
    `🎯 **मुख्य Fibonacci लेवल्स:**`,
    `• **0.382 (2.6 Formula लेवल):** $${safeNumber(r.fib382, 2)}`,
    `• **0.500 (50% मिड लेवल):** $${safeNumber(r.fib500, 2)}`,
    `• **0.618 (Golden Zone):** $${safeNumber(r.fib618, 2)}`,
    "",
    `🧮 **2.6 Maths कैलकुलेशन:** कुल रेंज $${safeNumber(r.rangeDiff, 2)} ÷ 2.6 = **$${safeNumber(r.formula26Target, 2)}** पॉइंट्स का मूव।`,
    `🕒 *Checked: ${formatTime(new Date())} (यह केवल शैक्षणिक जानकारी है, बिना Stop-Loss ट्रेड न लें।)*`,
  ].join("\n");
}
// ----------------------------------------------------------------------------
// 7. INDIAN STOCKS & RSI CALCULATOR
// ----------------------------------------------------------------------------
const BASE_COMPANY_ALIASES = {
  reliance: "RELIANCE.NS",
  "reliance industries": "RELIANCE.NS",
  tcs: "TCS.NS",
  infosys: "INFY.NS",
  infy: "INFY.NS",
  itc: "ITC.NS",
  "tata motors": "TATAMOTORS.NS",
  "hdfc bank": "HDFCBANK.NS",
  "icici bank": "ICICIBANK.NS",
  sbi: "SBIN.NS",
  "state bank": "SBIN.NS",
  wipro: "WIPRO.NS",
  bharti: "BHARTIARTL.NS",
  airtel: "BHARTIARTL.NS",
  "bajaj finance": "BAJFINANCE.NS",
  "adani enterprises": "ADANIENT.NS",
};

function getAllCompanyAliases() {
  const mem = loadMemory();
  return { ...BASE_COMPANY_ALIASES, ...(mem.customStocks || {}) };
}

function detectStockSymbol(message) {
  const text = String(message || "").toLowerCase();
  const aliases = getAllCompanyAliases();
  for (const [name, symbol] of Object.entries(aliases)) {
    if (text.includes(name)) return symbol;
  }
  const explicit = String(message || "").match(/\b([A-Z]{2,12})\.(BSE|NSE|NS|BO)\b/i);
  if (!explicit) return null;
  let suffix = explicit[2].toUpperCase();
  if (suffix === "NSE") suffix = "NS";
  if (suffix === "BSE") suffix = "BO";
  return `${explicit[1].toUpperCase()}.${suffix}`;
}

function detectStockRequest(message) {
  const text = String(message || "").toLowerCase();
  const asksStock = /\b(stock|share|shares|price|chart|history|historical|rsi|support|resistance)\b/.test(text) || /शेयर|स्टॉक|भाव|कीमत|सपोर्ट|रेजिस्टेंस/.test(text);
  return asksStock ? detectStockSymbol(message) : null;
}

function calculateRSI(closes, period = 14) {
  if (!Array.isArray(closes)) return null;
  const values = closes.map(Number);
  if (values.length <= period || !values.every(Number.isFinite)) return null;

  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) gains += change;
    if (change < 0) losses -= change;
  }
  let averageGain = gains / period;
  let averageLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
  }
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  const rs = averageGain / averageLoss;
  return 100 - 100 / (1 + rs);
}

async function getYahooStockData(symbol) {
  const yahooSymbol = symbol.replace(/\.BSE$/i, ".BO").replace(/\.NSE$/i, ".NS");
  const url = `https://yahoo.com{encodeURIComponent(yahooSymbol)}?range=1mo&interval=1d`;
  const data = await fetchJSON(url);
  const result = data && data.chart && data.chart.result && data.chart.result[0];
  if (!result || !result.timestamp || !result.timestamp.length) throw new Error("Yahoo Finance stock data unavailable.");

  const quote = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
  const rows = result.timestamp
    .map((ts, i) => ({
      date: new Date(ts * 1000).toISOString().slice(0, 10),
      close: Number(quote.close && quote.close[i]),
      high: Number(quote.high && quote.high[i]),
      low: Number(quote.low && quote.low[i]),
    }))
    .filter((row) => Number.isFinite(row.close));

  if (!rows.length) throw new Error("No valid stock rows returned.");
  const latest = rows[rows.length - 1];
  const previous = rows.length > 1 ? rows[rows.length - 2] : null;
  const recent14 = rows.slice(-14);
  const lows14 = recent14.map((r) => r.low).filter(Number.isFinite);
  const highs14 = recent14.map((r) => r.high).filter(Number.isFinite);

  return {
    symbol: yahooSymbol,
    date: latest.date,
    close: latest.close,
    previousClose: previous ? previous.close : null,
    dailyChangePercent: previous && previous.close !== 0 ? ((latest.close - previous.close) / previous.close) * 100 : null,
    rsi14: calculateRSI(rows.map((r) => r.close), 14),
    support: lows14.length ? Math.min(...lows14) : null,
    resistance: highs14.length ? Math.max(...highs14) : null,
  };
}

async function getDailyStockData(symbol) {
  const cacheKey = `stock_${symbol}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;
  const report = await getYahooStockData(symbol);
  setCache(cacheKey, report, 120);
  return report;
}

function buildStockReply(report) {
  const money = (v) => (Number.isFinite(Number(v)) ? Number(v).toFixed(2) : "Unavailable");
  const percent = (v) => (Number.isFinite(Number(v)) ? `${Number(v).toFixed(2)}%` : "Unavailable");
  return [
    `Stock: ${report.symbol} (${report.date})`,
    `Close: ₹${money(report.close)} | Change: ${percent(report.dailyChangePercent)}`,
    `RSI (14): ${money(report.rsi14)}`,
    `14-day Support: ₹${money(report.support)} | Resistance: ₹${money(report.resistance)}`,
    "Note: Informational data only, not investment advice.",
  ].join("\n");
}

// ----------------------------------------------------------------------------
// 8. COMPANY NEWS - GOOGLE NEWS RSS
// ----------------------------------------------------------------------------
function decodeXML(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
}

function getXMLTag(block, tag) {
  const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = String(block).match(regex);
  return match ? decodeXML(match[1].trim()) : "";
}

function asksForCompanyNews(message) {
  const text = String(message || "").toLowerCase();
  return /\b(news|latest news|company update|headlines|announcement)\b/.test(text) || /समाचार|खबर|ताज़ा खबर/.test(text);
}

function detectNewsCompany(message) {
  const text = String(message || "").toLowerCase();
  for (const name of Object.keys(getAllCompanyAliases())) {
    if (text.includes(name)) return name;
  }
  return null;
}

async function getGoogleNewsRSS(company) {
  const cacheKey = `news_${company}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const url = `https://google.com{encodeURIComponent(company + " when:7d")}&hl=en-IN&gl=IN&ceid=IN:en`;
  const xml = await fetchText(url);
  const blocks = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];
  const news = blocks.slice(0, 5).map((block) => ({
    title: getXMLTag(block, "title"),
    link: getXMLTag(block, "link"),
  })).filter((item) => item.title);

  setCache(cacheKey, news, 300);
  return news;
}

function buildNewsReply(company, news) {
  if (!Array.isArray(news) || news.length === 0) return `अभी ${company} की खबरें उपलब्ध नहीं हैं।`;
  return [`Latest news: ${company}`, "", ...news.map((item, i) => `${i + 1}. ${item.title}\n${item.link}`)].join("\n");
}

// ----------------------------------------------------------------------------
// 9. SELF-UPGRADE COMMAND ENGINE (RESTORED)
// ----------------------------------------------------------------------------
function handleSelfUpgradeCommand(message) {
  const text = String(message || "").trim();
  if (!text) return null;
  const mem = loadMemory();

  const lowerText = text.toLowerCase();
  if (mem.customShortcuts && mem.customShortcuts[lowerText]) {
    return { expandedPrompt: mem.customShortcuts[lowerText] };
  }

  const learnMatch = text.match(/^(?:jarvis\s+)?(?:sikho|learn|yaad rakho|remember|rule jodo|add rule)\s*[:\-]\s*(.+)$/i);
  if (learnMatch) {
    const newInfo = learnMatch[1].trim();
    if (/rule|hamesha|always|never|kabhi|short|point/i.test(newInfo)) {
      if (!mem.learnedRules.includes(newInfo)) mem.learnedRules.push(newInfo);
    } else {
      if (!mem.userFacts.includes(newInfo)) mem.userFacts.push(newInfo);
    }
    saveMemory(mem);
    return { directReply: `✅ **Self-Upgrade Complete!** Saved: "${newInfo}"` };
  }

  const stockMatch = text.match(/^(?:jarvis\s+)?(?:stock jodo|add stock)\s*[:\-]\s*([a-zA-Z0-9\s]+)\s*=\s*([a-zA-Z0-9._-]+)$/i);
  if (stockMatch) {
    mem.customStocks[stockMatch[1].trim().toLowerCase()] = stockMatch[2].trim().toUpperCase();
    saveMemory(mem);
    return { directReply: `✅ **Stock Added:** ${stockMatch[1].trim()} -> ${stockMatch[2].trim().toUpperCase()}` };
  }

  const shortcutMatch = text.match(/^(?:jarvis\s+)?(?:shortcut jodo|add shortcut)\s*[:\-]\s*([^=]+)\s*=\s*(.+)$/i);
  if (shortcutMatch) {
    mem.customShortcuts[shortcutMatch[1].trim().toLowerCase()] = shortcutMatch[2].trim();
    saveMemory(mem);
    return { directReply: `✅ **Shortcut Added:** "${shortcutMatch[1].trim()}"` };
  }

  if (/^(?:jarvis\s+)?(?:memory dikhao|show memory|show upgrades|status)$/i.test(text)) {
    return {
      directReply: `🧠 **JARVIS Memory:** Rules: ${mem.learnedRules.length} | Facts: ${mem.userFacts.length} | Stocks: ${Object.keys(mem.customStocks).length} | Shortcuts: ${Object.keys(mem.customShortcuts).length} | Cache: ${responseCache.size}`,
    };
  }

  if (/^(?:jarvis\s+)?(?:memory clear|reset memory|memory bhulo)$/i.test(text)) {
    saveMemory({ learnedRules: [], customStocks: {}, userFacts: [], customShortcuts: {} });
    responseCache.clear();
    return { directReply: "🧹 **System Reset:** Memory aur cache saaf kar di gayi hai." };
  }
  return null;
}

// ----------------------------------------------------------------------------
// 10. MAIN VERCEL API HANDLER
// ----------------------------------------------------------------------------
module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(200).end();
  }

  if (req.method !== "POST") {
