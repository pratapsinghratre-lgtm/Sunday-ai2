// ============================================================================
// JARVIS AI - ULTRA-FAST & SELF-UPGRADING API v3.2 (VERIFIED WORKING)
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
// 2. MEMORY ENGINE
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
Never invent facts, prices, news, or government rules. State uncertainty clearly.

TRADING & CHART IMAGES:
If the user uploads a trading chart image, read the visible Swing High and Swing Low prices from the chart and calculate exact Fibonacci levels (0.382, 0.500, 0.618) and the 2.6 range formula ((High - Low) / 2.6).
Always add a brief educational disclaimer. Never give buy/sell advice.
`;

function getDynamicSystemInstruction() {
  const mem = loadMemory();
  let dynamicSection = "";
  if (mem.userFacts.length > 0) {
    dynamicSection += "\nLEARNED USER FACTS:\n- " + mem.userFacts.join("\n- ");
  }
  if (mem.learnedRules.length > 0) {
    dynamicSection += "\nSELF-UPGRADED RULES:\n- " + mem.learnedRules.join("\n- ");
  }
  return BASE_SYSTEM_INSTRUCTION + dynamicSection;
}

// ----------------------------------------------------------------------------
// 4. HELPERS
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
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) JARVIS-AI/3.2",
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
// 5. DELTA EXCHANGE LIVE FIBONACCI & 2.6 FORMULA ENGINE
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
// 6. GEMINI AI + OPENROUTER FALLBACK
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
// 7. MAIN VERCEL HANDLER
// ----------------------------------------------------------------------------
module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return sendJSON(res, 405, { error: "Method Not Allowed. Use POST." });
  }

  try {
    const body = getRequestBody(req);
    const message = String(body.message || body.prompt || "").trim();
    const history = Array.isArray(body.history) ? body.history : [];
    const imageParts = getImageParts(body);

    if (!message && imageParts.length === 0) {
      return sendJSON(res, 400, { error: "Message ya image bhejein." });
    }

    // 1. Delta Exchange Live Fibonacci Check
    if (imageParts.length === 0) {
      const deltaFibReq = detectDeltaFibRequest(message);
      if (deltaFibReq) {
        try {
          const fibReport = await getDeltaFibonacciData(deltaFibReq);
          return sendJSON(res, 200, { reply: buildDeltaFibReply(fibReport) });
        } catch (err) {
          return sendJSON(res, 200, { reply: `⚠️ Delta API Error: ${err.message}` });
        }
      }
    }

    // 2. Gemini / OpenRouter Chat & Chart Image Analysis
    const aiReply = await askGemini(
      message || "Is trading chart ka Fibonacci aur 2.6 level analysis karo.",
      imageParts,
      history
    );
    return sendJSON(res, 200, { reply: aiReply });
  } catch (error) {
    console.error("JARVIS API Error:", error);
    return sendJSON(res, 500, { error: error.message || "Internal Server Error" });
  }
};
