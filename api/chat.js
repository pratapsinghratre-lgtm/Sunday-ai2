// ============================================================================
// JARVIS AI - ULTRA-FAST & SELF-UPGRADING API v3.1 (FULL WORKING)
// Includes: Gemini + OpenRouter, Delta Exchange Fibonacci, Crypto, Stocks, News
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
// 1. ULTRA-FAST IN-MEMORY CACHE SYSTEM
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

TRADING:
Explain market concepts, candlesticks, RSI, support, resistance and indicators for education.
Distinguish historical data from live data and mention possible delays.
Never promise profits, predict guaranteed outcomes, or give personalized buy/sell instructions.

CSC (COMMON SERVICE CENTRE):
Explain general CSC services, Digital Seva Portal workflows, and required documents.
Requirements can change; recommend checking official portals (digitalseva.csc.gov.in).
Never claim an application was submitted. Never ask for OTPs, passwords, or sensitive credentials.

IMAGES:
Describe uploaded images carefully. Do not invent details that cannot be seen.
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
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) JARVIS-AI/3.1",
          Accept: "*/*",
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
            reject(new Error(`External service error: ${response.statusCode}`));
            return;
          }
          resolve(data);
        });
      }
    );
    request.setTimeout(timeout, () => request.destroy(new Error("External request timed out.")));
    request.on("error", reject);
  });
}

async function fetchJSON(url) {
  const text = await fetchText(url);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("External service returned invalid JSON.");
  }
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
      throw new Error("Request body contains invalid JSON.");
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
  if (!image) return [];
  if (typeof image !== "string") throw new Error("Invalid image data.");

  const match = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  const mimeType = match?.[1] || body.mimeType || "image/jpeg";
  const base64 = (match?.[2] || image).replace(/\s/g, "");

  if (!/^image\/(jpeg|jpg|png|webp)$/i.test(mimeType)) {
    throw new Error("Unsupported image format. Use JPG, PNG or WEBP.");
  }
  if (!base64 || base64.length > 4 * 1024 * 1024) {
    throw new Error("Image is empty or too large. Try a smaller image.");
  }
  return [{ type: "image", data: base64, mime_type: mimeType }];
}

// ----------------------------------------------------------------------------
// 5. FAST GEMINI + OPENROUTER FALLBACK ENGINE (FIXED URL)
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
      if (imageParts.length > 0) {
        imageParts.forEach((img) => {
          currentParts.push({ inlineData: { data: img.data, mimeType: img.mime_type } });
        });
      }
      contents.push({ role: "user", parts: currentParts });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents,
        config: { systemInstruction: getDynamicSystemInstruction() },
      });

      if (response && response.text) return response.text;
    } catch (geminiError) {
      console.warn("Gemini व्यस्त है, OpenRouter पर स्विच कर रहे हैं...", geminiError.message);
    }
  }

  if (openRouterKey) {
  // ----------------------------------------------------------------------------
// 7. STOCK SYMBOLS & RSI CALCULATOR (FIXED YAHOO & ALPHA VANTAGE URLS)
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
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=1mo&interval=1d`;
  const data = await fetchJSON(url);
  const result = data?.chart?.result?.[0];
  if (!result || !result.timestamp?.length) throw new Error("Yahoo Finance stock data unavailable.");

  const quote = result.indicators?.quote?.[0] || {};
  const rows = result.timestamp
    .map((ts, i) => ({
      date: new Date(ts * 1000).toISOString().slice(0, 10),
      close: Number(quote.close?.[i]),
      high: Number(quote.high?.[i]),
      low: Number(quote.low?.[i]),
      volume: Number(quote.volume?.[i]),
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
    previousClose: previous?.close ?? null,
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
// 8. COMPANY NEWS - GOOGLE NEWS RSS (FIXED URL)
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

  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(company + " when:7d")}&hl=en-IN&gl=IN&ceid=IN:en`;
  const xml = await fetchText(url);
  const blocks = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];
  const news = blocks.slice(0, 5).map((block) => ({
    title: getXMLTag(block, "title"),
    link: getXMLTag(block, "link"),
    published: getXMLTag(block, "pubDate"),
  })).filter((item) => item.title);

  setCache(cacheKey, news, 300);
  return news;
}

function buildNewsReply(company, news) {
  if (!Array.isArray(news) || news.length === 0) return `अभी ${company} की खबरें उपलब्ध नहीं हैं।`;
  return [`Latest news: ${company}`, "", ...news.map((item, i) => `${i + 1}. ${item.title}\n${item.link}`)].join("\n");
}

// ----------------------------------------------------------------------------
// 9. SELF-UPGRADE COMMAND ENGINE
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
      directReply: `🧠 **JARVIS Memory:** Rules: ${mem.learnedRules.length} | Facts: ${mem.userFacts.length} | Stocks: ${Object.keys(mem.customStocks).length} | Cache: ${responseCache.size}`,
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
// 10. MAIN VERCEL API HANDLER (COMPLETE & WORKING)
// ----------------------------------------------------------------------------
module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(200).end();
  }
