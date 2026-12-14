// JARVIS AI - ULTRA-FAST & SELF-UPGRADING API v2.0
// Features: Smart Caching, Dual Stock/RSI Engine (No Key Backup), Dynamic Self-Learning Memory

const { GoogleGenAI } = require("@google/genai");
const https = require("https");
const fs = require("fs");
const path = require("path");

const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-2.5-flash"; // Fast & Reliable default
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

// Keep-Alive Agent for Faster External API Calls
const keepAliveAgent = new https.Agent({ keepAlive: true, maxSockets: 20 });

// ⚡ 1. ULTRA-FAST IN-MEMORY CACHE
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
  responseCache.set(key, { data, expiry: Date.now() + ttlSeconds * 1000 });
}

// 🧠 2. SELF-UPGRADE & DYNAMIC MEMORY STORAGE
// Note: Vercel par '/tmp' writable hota hai, local server par project folder use hoga
const MEMORY_FILE = process.env.VERCEL
  ? path.join("/tmp", "jarvis_memory.json")
  : path.join(__dirname, "jarvis_memory.json");

function loadMemory() {
  try {
    if (fs.existsSync(MEMORY_FILE)) {
      return JSON.parse(fs.readFileSync(MEMORY_FILE, "utf8"));
    }
  } catch (e) {
    console.error("Memory read warning:", e.message);
  }
  return {
    learnedRules: [],
    customStocks: {},
    userFacts: [],
  };
}

function saveMemory(memData) {
  try {
    fs.writeFileSync(MEMORY_FILE, JSON.stringify(memData, null, 2), "utf8");
    return true;
  } catch (e) {
    console.error("Memory write warning:", e.message);
    return false;
  }
}

const BASE_SYSTEM_INSTRUCTION = `
You are JARVIS AI, an ultra-fast, self-upgrading personal assistant.
Reply naturally in Hindi or Hinglish when appropriate.
Be crisp, direct, and fast. Keep simple answers short and explain complex tasks step by step.
Never invent facts, prices, news, or government rules. State uncertainty clearly.

TRADING:
Explain market concepts, candlesticks, RSI, support, resistance and indicators for education.
Distinguish historical data from live data and mention possible delays.
Never promise profits, predict guaranteed outcomes, or give personalized buy/sell instructions.

CSC:
Explain general CSC services and processes. Requirements can change; recommend checking official portals.
Never claim an application was submitted. Never ask for OTPs, passwords, or sensitive credentials.

IMAGES:
Describe uploaded images carefully. Do not invent details that cannot be seen.
`;

function getDynamicSystemInstruction() {
  const mem = loadMemory();
  let extra = "";
  if (mem.userFacts.length > 0) {
    extra += "\nUSER PROFILE & FACTS:\n- " + mem.userFacts.join("\n- ");
  }
  if (mem.learnedRules.length > 0) {
    extra += "\nSELF-UPGRADED RULES (FOLLOW STRICTLY):\n- " + mem.learnedRules.join("\n- ");
  }
  return BASE_SYSTEM_INSTRUCTION + extra;
}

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
          "User-Agent": "Mozilla/5.0 (JARVIS-AI/2.0)",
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
    .slice(-12) // Reduced from 20 to 12 for faster processing
    .map((item) => ({
      role: item.role === "assistant" ? "model" : item.role,
      content: item.content.trim().slice(0, 4000),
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

// ⚡ FAST GEMINI CALL
async function askGemini(prompt, imageParts = [], history = []) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured.");

  const validHistory = sanitizeHistory(history);
  const historyText = validHistory
    .map((item) => `${item.role === "model" ? "Assistant" : "User"}: ${item.content}`)
    .join("\n\n");

  const currentPrompt = String(prompt || "Please describe the uploaded image.");
  const fullPrompt = [
    historyText ? "Conversation history:\n" + historyText : "",
    "Current user message:\n" + currentPrompt,
  ]
    .filter(Boolean)
    .join("\n\n");

  const input = [{ type: "text", text: fullPrompt }, ...imageParts];
  const client = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });

  const interaction = await client.interactions.create({
    model: MODEL_NAME,
    input,
    system_instruction: getDynamicSystemInstruction(),
    generation_config: {
      temperature: 0.5,
      max_output_tokens: 1500, // Faster generation
    },
  });

  const steps = interaction.steps || [];
  const answer = steps
    .filter((step) => step.type === "model_output")
    .flatMap((step) => step.content || [])
    .filter((item) => item.type === "text")
    .map((item) => item.text || "")
    .join("\n")
    .trim();

  if (!answer) throw new Error("Gemini returned an empty response.");
  return answer;
}

// 🧠 HANDLE SELF-UPGRADE COMMANDS DIRECTLY
function handleSelfUpgradeCommand(message) {
  const text = String(message || "").trim();

  // 1. Teach a new rule or fact: "Jarvis sikho: ..." or "Learn: ..." or "Yaad rakho: ..."
  const learnMatch = text.match(/^(?:jarvis\s+)?(?:sikho|learn|yaad rakho|remember|rule jodo)\s*[:\-]\s*(.+)$/i);
  if (learnMatch) {
    const newInfo = learnMatch[1].trim();
    const mem = loadMemory();
    if (/rule|hamesha|always|never|kabhi/i.test(newInfo)) {
      mem.learnedRules.push(newInfo);
    } else {
      mem.userFacts.push(newInfo);
    }
    saveMemory(mem);
    return `✅ **Self-Upgrade Complete!** Maine yeh nayi baat/rule apne system mein save kar li hai:\n> "${newInfo}"\n\nAb main aage se iska dhyan rakhunga.`;
  }

  // 2. Teach a new stock alias: "Stock jodo: zomato = ZOMATO.NS"
  const stockMatch = text.match(/^(?:jarvis\s+)?(?:stock jodo|add stock)\s*[:\-]\s*([a-zA-Z0-9\s]+)\s*=\s*([a-zA-Z0-9._-]+)$/i);
  if (stockMatch) {
    const name = stockMatch[1].trim().toLowerCase();
    const symbol = stockMatch[2].trim().toUpperCase();
    const mem = loadMemory();
    mem.customStocks[name] = symbol;
    saveMemory(mem);
    return `✅ **Stock Module Upgraded!** Ab aap jab bhi **"${name}"** puchenge, main sidhe **${symbol}** ka live data aur RSI nikalunga.`;
  }

  // 3. Show current upgrades/memory: "Jarvis memory dikhao" or "Show upgrades"
  if (/^(?:jarvis\s+)?(?:memory dikhao|show memory|show upgrades|kya sikha hai)$/i.test(text)) {
    const mem = loadMemory();
