const http = require("http");
const jarvisHandler = require("./api/chat");

const PORT = process.env.PORT || 3000;
const MAX_BODY_SIZE = 8 * 1024 * 1024;

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }

  const pathname = new URL(
    req.url,
    `http://${req.headers.host || "localhost"}`
  ).pathname.replace(/\/+$/, "") || "/";

  // Server health check
  if (pathname === "/" && req.method === "GET") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({
      status: "online",
      message: "JARVIS AI server is running."
    }));
  }

  if (pathname !== "/api/chat") {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({
      error: "Route not found"
    }));
  }

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST, OPTIONS");
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({
      error: "Use POST for the chat API."
    }));
  }

  try {
    let rawBody = "";
    let bodySize = 0;

    for await (const chunk of req) {
      bodySize += chunk.length;

      if (bodySize > MAX_BODY_SIZE) {
        res.statusCode = 413;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({
          error: "Request is too large."
        }));
      }

      rawBody += chunk.toString("utf8");
    }

    let body;

    try {
      body = JSON.parse(rawBody || "{}");
    } catch {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({
        error: "Invalid JSON request."
      }));
    }

    req.body = body;

    const responseAdapter = {
      statusCode: 200,

      setHeader(name, value) {
        res.setHeader(name, value);
      },

      end(data) {
        if (!res.writableEnded) {
          res.statusCode = this.statusCode;
          res.end(data);
        }
      }
    };

    await jarvisHandler(req, responseAdapter);

  } catch (error) {
    console.error("JARVIS server error:", error);

    if (!res.writableEnded) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({
        error: "JARVIS server failed."
      }));
    }
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`JARVIS AI running on port ${PORT}`);
});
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
