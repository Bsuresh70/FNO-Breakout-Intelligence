// Server-side Upstox connectivity check. Never returns or logs the access token.
const json = (statusCode, body) => ({
  statusCode,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  },
  body: JSON.stringify(body)
});

export const handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return json(405, { ok: false, error: "Method not allowed" });
  }

  const token = process.env.UPSTOX_ACCESS_TOKEN;
  if (!token || !token.trim()) {
    return json(503, {
      ok: false, provider: "Upstox", configured: false,
      error: "UPSTOX_ACCESS_TOKEN is not configured"
    });
  }

  try {
    const instrumentKey = "NSE_INDEX|Nifty 50";
    const url = new URL("https://api.upstox.com/v2/market-quote/quotes");
    url.searchParams.set("instrument_key", instrumentKey);
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: "Bearer " + token.trim(),
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      const status = response.status;
      return json(status === 401 || status === 403 ? 502 : 503, {
        ok: false, provider: "Upstox", configured: true,
        authenticated: status !== 401 && status !== 403,
        error: status === 401 || status === 403
          ? "Upstox rejected the configured token"
          : "Upstox market-data request failed (HTTP " + status + ")"
      });
    }

    const payload = await response.json();
    const quoteMap = payload && payload.data ? payload.data : {};
    const quote = Object.values(quoteMap)[0] || null;
    if (!quote) {
      return json(502, {
        ok: false, provider: "Upstox", configured: true,
        authenticated: true,
        error: "Authentication succeeded but no index quote was returned"
      });
    }

    return json(200, {
      ok: true, provider: "Upstox", configured: true,
      authenticated: true, marketData: "available",
      instrument: "NIFTY 50",
      lastPrice: Number.isFinite(Number(quote.last_price)) ? Number(quote.last_price) : null,
      quoteTimestamp: quote.last_trade_time || quote.timestamp || null,
      checkedAt: new Date().toISOString()
    });
  } catch (error) {
    return json(503, {
      ok: false, provider: "Upstox", configured: true,
      error: error && error.name === "TimeoutError"
        ? "Upstox request timed out"
        : "Unable to reach Upstox market-data service"
    });
  }
};
