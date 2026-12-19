// ============================================================================
// JARVIS AI - ULTRA-FAST & SELF-UPGRADING API v3.0 (PART 1 OF 3)
// Preserves: Gemini AI, Image Analysis, Crypto, Stocks, RSI, Indices, News, CSC
// Upgrades: 0ms In-Memory Cache, Persistent Self-Learning, Dual Stock Engine
// ============================================================================

const { GoogleGenAI } = require("@google/genai");
const https = require("https");
const fs = require("fs");
const path = require("path");

const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

// HTTP Keep-Alive Agent (Makes external API calls 3x faster)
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
  return {
    learnedRules: [],
    customStocks: {},
    userFacts: [],
    customShortcuts: {},
  };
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
// 3. SYSTEM INSTRUCTIONS (BASE + DYNAMIC SELF-UPGRADED RULES)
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

CODING AND SELF-UPGRADE:
Preserve existing features when editing code.
Suggest improvements and prepare proposed code when asked.
Never claim to have edited, saved, pushed, or deployed files unless that action actually occurred.
Always recommend backup, testing, and explicit user approval before production changes.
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
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) JARVIS-AI/3.0",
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

    request.setTimeout(timeout, () => {
      request.destroy(new Error("External request timed out."));
    });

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
  if (typeof image !== "string") {
    throw new Error("Invalid image data.");
  }

  const match = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  const mimeType = match?.[1] || body.mimeType || "image/jpeg";
  const base64 = (match?.[2] || image).replace(/\s/g, "");

  if (!/^image\/(jpeg|jpg|png|webp)$/i.test(mimeType)) {
    throw new Error("Unsupported image format. Use JPG, PNG or WEBP.");
  }
  if (!base64 || base64.length > 4 * 1024 * 1024) {
    throw new Error("Image is empty or too large. Try a smaller image.");
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new Error("Invalid image data.");
  }

  return [
    {
      type: "image",
      data: base64,
      mime_type: mimeType,
    },
  ];
}


// ----------------------------------------------------------------------------
// 5. FAST GEMINI + OPENROUTER FALLBACK ENGINE
// ----------------------------------------------------------------------------
async function askGemini(prompt, imageParts = [], history = []) {
  const apiKey = process.env.GEMINI_API_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const validHistory = sanitizeHistory(history);

  // 1. पहला प्रयास: Gemini API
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
          currentParts.push({
            inlineData: { data: img.data, mimeType: img.mime_type },
          });
        });
      }
      contents.push({ role: "user", parts: currentParts });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents,
        config: {
          systemInstruction: getDynamicSystemInstruction(),
        },
      });

      if (response && response.text) {
        return response.text;
      }
    } catch (geminiError) {
      console.warn("Gemini व्यस्त है, OpenRouter पर स्विच कर रहे हैं...", geminiError.message);
    }
  }

  // 2. दूसरा प्रयास (Fallback): OpenRouter Free Model
  if (openRouterKey) {
    try {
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
          model: "meta-llama/llama-3.3-70b-instruct:free",
          messages: orMessages,
        }),
      });

      if (!orRes.ok) {
        throw new Error(`OpenRouter HTTP ${orRes.status}`);
      }

      const orData = await orRes.json();
      if (orData.choices?.[0]?.message?.content) {
        return orData.choices[0].message.content;
      }
    } catch (orError) {
      console.error("OpenRouter भी फेल हो गया:", orError.message);
    }
  }

  throw new Error("अभी सभी AI सर्वर व्यस्त हैं। कृपया थोड़ी देर बाद प्रयास करें।");
}

// ----------------------------------------------------------------------------
// 6. CRYPTO LIVE PRICES (CACHED FOR 45 SECONDS)
// ----------------------------------------------------------------------------
function asksForCrypto(message) {
  const text = String(message || "").toLowerCase();
  const hasCrypto = /\b(bitcoin|btc|ethereum|eth|crypto|solana|sol|doge)\b/.test(text);
  const hasPrice =
    /\b(price|rate|value|live|current|latest|cost)\b/.test(text) ||
    /कीमत|भाव|दाम/.test(text);

  return hasCrypto && hasPrice;
}

async function getCryptoPrices() {
  const cached = getCache("crypto_prices");
  if (cached) return cached;

  const url =
    "https://coingecko.com" +
    "?ids=bitcoin,ethereum,solana&vs_currencies=usd,inr&include_24hr_change=true";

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

    if (Number.isFinite(Number(item.inr))) {
      lines.push(`INR: ${formatINR(item.inr)}`);
    }

    if (Number.isFinite(Number(item.usd))) {
      lines.push(`USD: $${Number(item.usd).toLocaleString("en-US")}`);
    }

    if (Number.isFinite(Number(item.usd_24h_change))) {
      lines.push(`24-hour change: ${Number(item.usd_24h_change).toFixed(2)}%`);
    }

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
  ]
    .filter(Boolean)
    .join("\n");
}
// ----------------------------------------------------------------------------
// 6B. DELTA EXCHANGE LIVE FIBONACCI & 2.6 FORMULA ENGINE
// ----------------------------------------------------------------------------
function detectDeltaFibRequest(message) {
  const text = String(message || "").toLowerCase();
  const asksFib = /\b(fib|fibonacci|2\.6|retracement|swing|golden|लेवल|फिबोनाची)\b/.test(text);
  const asksDelta = /\b(delta|btc|bitcoin|eth|ethereum|sol|solana|xrp|doge|crypto)\b/.test(text);

  if (!asksFib && !asksDelta) return null;
  if (!asksFib) return null; // सिर्फ सामान्य कीमत पूछने पर पुराना CoinGecko चलेगा

  // कॉइन सिंबल पहचानना
  let symbol = "BTCUSD";
  if (/\b(eth|ethereum)\b/.test(text)) symbol = "ETHUSD";
  else if (/\b(sol|solana)\b/.test(text)) symbol = "SOLUSD";
  else if (/\b(xrp|ripple)\b/.test(text)) symbol = "XRPUSD";
  else if (/\b(doge|dogecoin)\b/.test(text)) symbol = "DOGEUSD";
  else {
    const customPair = text.match(/\b([a-z]{2,8}usd)\b/i);
    if (customPair) symbol = customPair[1].toUpperCase();
  }

  // टाइमफ्रेम (Resolution) पहचानना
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
  const url = `https://delta.exchange{encodeURIComponent(
    symbol
  )}&resolution=${encodeURIComponent(resolution)}&start=${startTime}&end=${endTime}`;

  const data = await fetchJSON(url);
  if (!data?.success || !Array.isArray(data.result) || data.result.length < 5) {
    throw new Error(`Delta Exchange पर ${symbol} का डेटा उपलब्ध नहीं है।`);
  }

  // Delta API नई कैंडल सबसे पहले भेजती है, इसलिए सीधा (reverse) करें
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
// 7. STOCK SYMBOLS & RSI CALCULATOR (BASE + SELF-UPGRADED CUSTOM STOCKS)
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

  const asksStock =
    /\b(stock|share|shares|price|chart|history|historical|rsi|support|resistance)\b/.test(
      text
    ) || /शेयर|स्टॉक|भाव|कीमत|सपोर्ट|रेजिस्टेंस/.test(text);

  return asksStock ? detectStockSymbol(message) : null;
}

function calculateRSI(closes, period = 14) {
  if (!Array.isArray(closes)) return null;

  const values = closes.map(Number);

  if (values.length <= period || !values.every(Number.isFinite)) {
    return null;
  }

  let gains = 0;
  let losses = 0;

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

  if (averageLoss === 0) {
    return averageGain === 0 ? 50 : 100;
  }

  const rs = averageGain / averageLoss;
  return 100 - 100 / (1 + rs);
}

// Primary Engine: Yahoo Finance (Free, Fast, No API Key Required)
async function getYahooStockData(symbol) {
  const yahooSymbol = symbol.replace(/\.BSE$/i, ".BO").replace(/\.NSE$/i, ".NS");
  const url =
    "https://yahoo.com" +
    encodeURIComponent(yahooSymbol) +
    "?range=1mo&interval=1d";

  const data = await fetchJSON(url);
  const result = data?.chart?.result?.[0];

  if (!result || !result.timestamp?.length) {
    throw new Error("Yahoo Finance stock data unavailable.");
  }

  const quote = result.indicators?.quote?.[0] || {};
  const closes = quote.close || [];
  const highs = quote.high || [];
  const lows = quote.low || [];
  const volumes = quote.volume || [];

  const rows = result.timestamp
    .map((ts, i) => ({
      date: new Date(ts * 1000).toISOString().slice(0, 10),
      close: Number(closes[i]),
      high: Number(highs[i]),
      low: Number(lows[i]),
      volume: Number(volumes[i]),
    }))
    .filter((row) => Number.isFinite(row.close));

  if (!rows.length) {
    throw new Error("No valid stock rows returned.");
  }

  const latest = rows[rows.length - 1];
  const previous = rows.length > 1 ? rows[rows.length - 2] : null;
  const allCloses = rows.map((r) => r.close);
  const recent14 = rows.slice(-14);

  const lows14 = recent14.map((r) => r.low).filter(Number.isFinite);
  const highs14 = recent14.map((r) => r.high).filter(Number.isFinite);

  return {
    symbol: yahooSymbol,
    date: latest.date,
    close: latest.close,
    previousClose: previous?.close ?? null,
    dailyChangePercent:
      previous && previous.close !== 0
        ? ((latest.close - previous.close) / previous.close) * 100
        : null,
    rsi14: calculateRSI(allCloses, 14),
    support: lows14.length ? Math.min(...lows14) : null,
    resistance: highs14.length ? Math.max(...highs14) : null,
    volume: latest.volume,
  };
}

// Secondary Backup Engine: Alpha Vantage (If API key is configured)
async function getAlphaVantageStockData(symbol) {
  const apiKey = process.env.ALPHA_VANTAGE_API_KEY;
  if (!apiKey) {
    throw new Error("ALPHA_VANTAGE_API_KEY is not configured.");
  }

  const avSymbol = symbol.replace(/\.NS$/i, ".BSE").replace(/\.BO$/i, ".BSE");
  const url =
    "https://alphavantage.co" +
    "?function=TIME_SERIES_DAILY" +
    `&symbol=${encodeURIComponent(avSymbol)}` +
    "&outputsize=compact" +
    `&apikey=${encodeURIComponent(apiKey)}`;

  const data = await fetchJSON(url);

  if (data.Note || data.Information) {
    throw new Error("Stock data limit reached. Try later.");
  }
  if (data["Error Message"]) {
    throw new Error("Stock symbol was not accepted by Alpha Vantage.");
  }

  const series = data["Time Series (Daily)"];
  if (!series) {
    throw new Error("Stock history is unavailable.");
  }

  const dates = Object.keys(series).sort().reverse();
  const validRows = dates
    .map((date) => ({
      date,
      close: Number(series[date]["4. close"]),
      high: Number(series[date]["2. high"]),
      low: Number(series[date]["3. low"]),
      volume: Number(series[date]["5. volume"]),
    }))
    .filter((row) => Number.isFinite(row.close));

  if (!validRows.length) {
    throw new Error("No valid stock data returned.");
  }

  const latest = validRows[0];
  const previous = validRows[1] || null;
  const closes = validRows.map((row) => row.close).reverse();
  const recent = validRows.slice(0, 14);
  const lows = recent.map((row) => row.low).filter(Number.isFinite);
  const highs = recent.map((row) => row.high).filter(Number.isFinite);

  return {
    symbol: avSymbol,
    date: latest.date,
    close: latest.close,
    previousClose: previous?.close ?? null,
    dailyChangePercent:
      previous && previous.close !== 0
        ? ((latest.close - previous.close) / previous.close) * 100
        : null,
    rsi14: calculateRSI(closes, 14),
    support: lows.length ? Math.min(...lows) : null,
    resistance: highs.length ? Math.max(...highs) : null,
    volume: latest.volume,
  };
}

// Unified Stock Fetcher with 2-Minute Cache & Automatic Fallback
async function getDailyStockData(symbol) {
  const cacheKey = `stock_${symbol}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  let report;
  try {
    report = await getYahooStockData(symbol);
  } catch (yahooError) {
    console.warn("Yahoo stock fallback to Alpha Vantage:", yahooError.message);
    report = await getAlphaVantageStockData(symbol);
  }

  setCache(cacheKey, report, 120);
  return report;
}

function buildStockReply(report) {
  const money = (value) =>
    Number.isFinite(Number(value)) ? Number(value).toFixed(2) : "Unavailable";

  const percent = (value) =>
    Number.isFinite(Number(value)) ? `${Number(value).toFixed(2)}%` : "Unavailable";

  return [
    `Stock: ${report.symbol}`,
    `Latest available date: ${report.date}`,
    `Close: ₹${money(report.close)}`,
    `Previous close: ₹${money(report.previousClose)}`,
    `Daily change: ${percent(report.dailyChangePercent)}`,
    `RSI (14): ${money(report.rsi14)}`,
    `14-day low reference: ₹${money(report.support)}`,
    `14-day high reference: ₹${money(report.resistance)}`,
// ============================================================================
// JARVIS AI - PART 3 OF 3: COMPANY NEWS, SELF-UPGRADE ENGINE & MAIN HANDLER
// ============================================================================

// Ensure full API endpoints work seamlessly across all modules
const ORIGINAL_FETCH_JSON = fetchJSON;
fetchJSON = async function (url) {
  let fixedUrl = String(url);
  if (fixedUrl.startsWith("https://coingecko.com?")) {
    fixedUrl = fixedUrl.replace(
      "https://coingecko.com?",
      "https://coingecko.com?"
    );
  } else if (fixedUrl.startsWith("https://yahoo.com")) {
    fixedUrl = fixedUrl.replace(
      "https://yahoo.com",
      "https://yahoo.com"
    );
  } else if (fixedUrl.startsWith("yahoo.com")) {
    fixedUrl = fixedUrl.replace(
      "yahoo.com",
      "https://yahoo.com"
    );
  } else if (fixedUrl.startsWith("https://alphavantage.co?")) {
    fixedUrl = fixedUrl.replace(
      "https://alphavantage.co?",
      "https://alphavantage.co?"
    );
  }
  return ORIGINAL_FETCH_JSON(fixedUrl);
};

// ----------------------------------------------------------------------------
// 9. COMPANY NEWS - GOOGLE NEWS RSS (CACHED FOR 5 MINUTES)
// ----------------------------------------------------------------------------
function decodeXML(value = "") {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function getXMLTag(block, tag) {
  const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(
    `<${escapedTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTag}>`,
    "i"
  );
  const match = String(block).match(regex);
  return match ? decodeXML(match[1].trim()) : "";
}

function asksForCompanyNews(message) {
  const text = String(message || "").toLowerCase();
  return (
    /\b(news|latest news|company update|headlines|announcement)\b/.test(text) ||
    /समाचार|खबर|ताज़ा खबर/.test(text)
  );
}

function detectNewsCompany(message) {
  const text = String(message || "").toLowerCase();
  const aliases = getAllCompanyAliases();

  for (const name of Object.keys(aliases)) {
    if (text.includes(name)) return name;
  }

  return null;
}

async function getGoogleNewsRSS(company) {
  const cacheKey = `news_${company}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const query = encodeURIComponent(`${company} when:7d`);
  const url =
    "https://google.com" +
    query +
    "&hl=en-IN&gl=IN&ceid=IN:en";

  const xml = await fetchText(url);
  const blocks = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];

  const news = blocks
    .slice(0, 5)
    .map((block) => ({
      title: getXMLTag(block, "title"),
      link: getXMLTag(block, "link"),
      published: getXMLTag(block, "pubDate"),
    }))
    .filter((item) => item.title);

  setCache(cacheKey, news, 300);
  return news;
}

function buildNewsReply(company, news) {
  if (!Array.isArray(news) || news.length === 0) {
    return `अभी ${company} की खबरें उपलब्ध नहीं हैं।`;
  }

  return [
    `Latest available news: ${company}`,
    "",
    ...news.map(
      (item, index) =>
        `${index + 1}. ${item.title}\n${item.published || "Date unavailable"}\n${item.link || ""}`
    ),
    "",
    "खबर की पूरी जानकारी के लिए मूल स्रोत खोलकर जाँचें।",
  ].join("\n");
}

// ----------------------------------------------------------------------------
// 10. REAL SELF-UPGRADE COMMAND ENGINE (0ms INSTANT EXECUTION)
// ----------------------------------------------------------------------------
function handleSelfUpgradeCommand(message) {
  const text = String(message || "").trim();
  if (!text) return null;

  const mem = loadMemory();

  // A. Check Custom Shortcuts first (e.g., user taught "morn" -> "Nifty aur Bitcoin ka rate batao")
  const lowerText = text.toLowerCase();
  if (mem.customShortcuts && mem.customShortcuts[lowerText]) {
    return { expandedPrompt: mem.customShortcuts[lowerText] };
  }

  // B. Teach a new rule or personal fact:
  // Example: "Jarvis sikho: mera naam Pratap hai" or "Rule jodo: hamesha short jawab do"
  const learnMatch = text.match(
    /^(?:jarvis\s+)?(?:sikho|learn|yaad rakho|remember|rule jodo|add rule)\s*[:\-]\s*(.+)$/i
  );
  if (learnMatch) {
    const newInfo = learnMatch[1].trim();
    if (/rule|hamesha|always|never|kabhi|short|point/i.test(newInfo)) {
      if (!mem.learnedRules.includes(newInfo)) mem.learnedRules.push(newInfo);
    } else {
      if (!mem.userFacts.includes(newInfo)) mem.userFacts.push(newInfo);
    }
    saveMemory(mem);
    return {
      directReply: [
        "✅ **Self-Upgrade Complete!** Maine yeh nayi jankari apne core system mein save kar li hai:",
        `> "${newInfo}"`,
        "",
        "Ab main har jawab mein iska dhyan rakhunga.",
      ].join("\n"),
    };
  }

  // C. Teach a new custom stock symbol dynamically:
  // Example: "Stock jodo: zomato = ZOMATO.NS"
  const stockMatch = text.match(
    /^(?:jarvis\s+)?(?:stock jodo|add stock)\s*[:\-]\s*([a-zA-Z0-9\s]+)\s*=\s*([a-zA-Z0-9._-]+)$/i
  );
  if (stockMatch) {
    const name = stockMatch[1].trim().toLowerCase();
    const symbol = stockMatch[2].trim().toUpperCase();
    mem.customStocks[name] = symbol;
    saveMemory(mem);
    return {
      directReply: `✅ **Stock Module Upgraded!** Ab aap jab bhi **"${name}"** puchenge, main sidhe **${symbol}** ka live data aur RSI nikalunga.`,
    };
  }

  // D. Teach a custom command shortcut:
  // Example: "Shortcut jodo: subah = Nifty 50 ka rate batao"
  const shortcutMatch = text.match(
    /^(?:jarvis\s+)?(?:shortcut jodo|add shortcut)\s*[:\-]\s*([^=]+)\s*=\s*(.+)$/i
  );
  if (shortcutMatch) {
    const trigger = shortcutMatch[1].trim().toLowerCase();
    const action = shortcutMatch[2].trim();
    mem.customShortcuts[trigger] = action;
    saveMemory(mem);
    return {
      directReply: `✅ **Command Shortcut Upgraded!** Ab aap jab bhi sirf **"${trigger}"** likhenge, main apne aap **"${action}"** chala dunga.`,
    };
  }

  // E. Inspect all learned upgrades & memory:
  // Example: "Jarvis memory dikhao" or "Show upgrades"
  if (/^(?:jarvis\s+)?(?:memory dikhao|show memory|show upgrades|kya sikha hai|status)$/i.test(text)) {
    return {
      directReply: [
        "🧠 **JARVIS AI Self-Upgrade & Memory Report:**",
        `• **Learned Rules (${mem.learnedRules.length}):** ${mem.learnedRules.join(" | ") || "None"}`,
        `• **User Facts (${mem.userFacts.length}):** ${mem.userFacts.join(" | ") || "None"}`,
        `• **Custom Stocks (${Object.keys(mem.customStocks).length}):** ${JSON.stringify(mem.customStocks)}`,
        `• **Custom Shortcuts (${Object.keys(mem.customShortcuts).length}):** ${JSON.stringify(mem.customShortcuts)}`,
        `• **Active Cache Items:** ${responseCache.size}`,
        "",
        "💡 **Upgrade Commands:**",
        "1. `Sikho: mera naam Pratap hai`",
        "2. `Rule jodo: hamesha short jawab do`",
        "3. `Stock jodo: tata power = TATAPOWER.NS`",
        "4. `Shortcut jodo: market = Nifty 50 ka rate batao`",
      ].join("\n"),
    };
  }

  // F. Reset memory if requested
  if (/^(?:jarvis\s+)?(?:memory clear|reset memory|memory bhulo)$/i.test(text)) {
    saveMemory({ learnedRules: [], customStocks: {}, userFacts: [], customShortcuts: {} });
    responseCache.clear();
    return {
      directReply: "🧹 **System Reset:** JARVIS ki memory aur cache saaf kar di gayi hai.",
    };
  }

  return null;
}

// Safe Self-Upgrade Architecture Planning (When user asks for code improvements)
function asksForSelfUpgradePlan(message) {
  const text = String(message || "").toLowerCase();
  return (
    /\b(self[- ]?upgrade|auto[- ]?upgrade|self[- ]?improve|upgrade yourself|improve yourself)\b/.test(
      text
    ) || /खुद को अपग्रेड|अपने आप अपग्रेड|खुद में सुधार|नया फीचर जोड़/.test(text)
  );
}

function buildUpgradePrompt(message) {
  return [
    "SELF-UPGRADE PLANNING REQUEST:",
    "Prepare a safe improvement proposal for this JARVIS AI project.",
    "Do not claim to have edited, saved, pushed, or deployed anything.",
    "Do not remove existing features.",
    "Include: proposed improvement, benefits, affected files, backup plan, test plan, risks, rollback plan, and approval needed.",
    "Do not ask for API keys, passwords, or OTPs.",
    "",
    "User request:",
    String(message || ""),
  ].join("\n");
}

// ----------------------------------------------------------------------------
// 11. MAIN API HANDLER (FAST ROUTING + ALL FEATURES PRESERVED)
// ----------------------------------------------------------------------------
module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJSON(res, 405, {
      error: "Method not allowed. Use POST.",
    });
  }

  try {
    const body = getRequestBody(req);
    let message = String(body.message || body.prompt || "").trim();
    const hasImage = Boolean(body.image || body.imageBase64 || body.imageData);

    if (!message && !hasImage) {
      return sendJSON(res, 400, {
        error: "Please enter a message or upload an image.",
      });
    }

    // Step 1: Check Self-Upgrade / Memory / Shortcuts (0ms Instant Execution)
    const upgradeAction = handleSelfUpgradeCommand(message);
    if (upgradeAction) {
      if (upgradeAction.directReply) {
        return sendJSON(res, 200, {
          reply: upgradeAction.directReply,
          memorySupported: true,
        });
      }
      if (upgradeAction.expandedPrompt) {
        message = upgradeAction.expandedPrompt;
      }
    }

    const history = sanitizeHistory(body.history || body.messages || []);

    // Step 2: Crypto Prices (Cached)
    if (asksForCrypto(message)) {
      try {
   // Delta Exchange India से लाइव कैंडल डेटा लाकर Fibonacci निकालने वाला फंक्शन
async function getDeltaFibonacci(symbol = "BTCUSD", resolution = "1h", lookbackHours = 72) {
  const endTime = Math.floor(Date.now() / 1000);
  const startTime = endTime - (lookbackHours * 3600);
  const url = `https://delta.exchange{symbol.toUpperCase()}&resolution=${resolution}&start=${startTime}&end=${endTime}`;

  try {
    const res = await fetch(url);
    const data = await res.json();

    if (!data.success || !data.result || data.result.length === 0) {
      return JSON.stringify({ error: `Delta Exchange से डेटा नहीं मिला: ${symbol}` });
    }

    // API नई कैंडल पहले भेजती है, इसलिए सीधा (reverse) करें
    const candles = data.result.reverse();

    let swingHigh = -Infinity;
    let swingLow = Infinity;
    let highIdx = 0;
    let lowIdx = 0;

    candles.forEach((c, idx) => {
      const h = parseFloat(c.high);
      const l = parseFloat(c.low);
      if (h > swingHigh) { swingHigh = h; highIdx = idx; }
      if (l < swingLow) { swingLow = l; lowIdx = idx; }
    });

    const currentPrice = parseFloat(candles[candles.length - 1].close);
    const diff = swingHigh - swingLow;

    let trend, fib382, fib500, fib618;
    if (highIdx > lowIdx) {
      trend = "Uptrend (तेज़ी के बाद पुलबैक)";
      fib382 = swingHigh - (diff * 0.382);
      fib500 = swingHigh - (diff * 0.500);
      fib618 = swingHigh - (diff * 0.618);
    } else {
      trend = "Downtrend (गिरावट के बाद उछाल)";
      fib382 = swingLow + (diff * 0.382);
      fib500 = swingLow + (diff * 0.500);
      fib618 = swingLow + (diff * 0.618);
    }

    return JSON.stringify({
      symbol: symbol.toUpperCase(),
      timeframe: resolution,
      trend: trend,
      current_price: currentPrice.toFixed(2),
      swing_high: swingHigh.toFixed(2),
      swing_low: swingLow.toFixed(2),
      fib_0_382_or_2_6_level: fib382.toFixed(2),
      fib_0_500: fib500.toFixed(2),
      fib_0_618_golden_zone: fib618.toFixed(2)
    });
  } catch (err) {
    return JSON.stringify({ error: err.message });
  }
}
// Delta Exchange Fibonacci चेक (इसे asksForCrypto से ऊपर रखें)
const deltaFibReq = detectDeltaFibRequest(message);
if (deltaFibReq) {
  try {
    const fibReport = await getDeltaFibonacciData(deltaFibReq);
    return sendJSON(res, 200, { reply: buildDeltaFibReply(fibReport) });
  } catch (err) {
    return sendJSON(res, 200, { reply: `⚠️ ${err.message}` });
  }
}
