"use strict";

const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const { normalizeCase, validPlaceId, localCases, locationTypes, pick } = require("./case-data.js");
const { searchPlace, lookupPlace } = require("./places.js");
const taiwanAreas = require("./taiwan-areas.js");

try {
  process.loadEnvFile(join(__dirname, ".env"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const port = Number(process.env.PORT || 4173);
const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/taiwan-areas.js", ["taiwan-areas.js", "text/javascript; charset=utf-8"]],
  ["/case-data.js", ["case-data.js", "text/javascript; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/assets/night-harbor.jpg", ["assets/night-harbor.jpg", "image/jpeg"]],
]);

let generating = false;

function send(response, status, type, payload) {
  response.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(payload);
}

function sendJson(response, status, payload) {
  send(response, status, "application/json; charset=utf-8", JSON.stringify(payload));
}

function chatEndpoint(base) {
  const url = new URL(base);
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid provider URL");
  }
  const pathname = url.pathname.replace(/\/+$/, "");
  url.pathname = pathname.endsWith("/chat/completions") ? pathname : `${pathname}/chat/completions`;
  return url;
}

function readCase(content, place) {
  if (typeof content !== "string") return null;
  const json = content.trim().replace(/^<think>[\s\S]*?<\/think>\s*/i, "").replace(/^```(?:json)?\s*|\s*```$/gi, "");
  try {
    return normalizeCase({ ...JSON.parse(json), place });
  } catch {
    return null;
  }
}

function readFilters(params) {
  const city = params.get("city") || "";
  const district = params.get("district") || "";
  const type = params.get("type") || "";
  if ((city && !Object.hasOwn(taiwanAreas, city)) || (type && !Object.hasOwn(locationTypes, type))) return null;
  if (district && (!city || !Object.hasOwn(taiwanAreas[city].districts, district))) return null;
  return { city, district, type };
}

async function generate(response, endpoint, model, key, filters, signal) {
  const fallback = pick(localCases);
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY;
  const filtered = Boolean(filters.city || filters.district || filters.type);
  if (filtered && !mapsKey) {
    sendJson(response, 503, { message: "指定出題需要 Google Places API 金鑰。" });
    return;
  }
  let mapPlace = null;
  if (mapsKey) {
    try {
      mapPlace = await searchPlace(mapsKey, filters, AbortSignal.any([signal, AbortSignal.timeout(10000)]));
    } catch {
      if (filtered && !signal.aborted) {
        sendJson(response, 502, { message: "目前無法查詢 Google Maps。請稍後再試。" });
        return;
      }
    }
  }
  if (signal.aborted) return;
  if (filtered && !mapPlace) {
    sendJson(response, 404, { message: "找不到符合條件、具英文名稱的地點。可以放寬行政區或地點類型。" });
    return;
  }
  const place = mapPlace ?? fallback.place;
  const notice = mapPlace ? "" : mapsKey ? "地圖查詢未取得可用的地標。本題採用已查證的地標。" : "本題採用已查證的地標。";
  const prompt = `為臺灣背景的虛構填字推理遊戲寫一段開場。回覆單一 JSON 物件，只包含 title、briefing 兩個字串。title 用繁體中文，最多 12 個字。briefing 用台灣慣用繁體中文，40 到 100 字，只描寫地方氣氛及收到一封告知取證地點的代碼來信。不得提供地名、真實人物、暴力行動、時間表、座標或地址。可取材於騎樓、雨聲、海風、老街或茶攤。範例格式為 {"title":"散場以後","briefing":"騎樓下的紙袋被雨打濕，裡面有一封只寫著代碼的信。值班員小心收起信紙，等人來逐格辨認。"}。請創作新的標題與敘述。`;
  const upstream = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 2048,
      stream: false,
    }),
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
  });

  if (!upstream.ok) {
    await upstream.body?.cancel();
    const status = upstream.status;
    const message = status === 401 || status === 403 ? "出題服務的金鑰或模型權限未通過驗證。" :
      status === 429 ? "出題服務目前忙碌，請稍後重試。" : `出題服務回傳 HTTP ${status}。可重試或繼續玩內建案件。`;
    sendJson(response, 502, { message });
    return;
  }

  const result = await upstream.json();
  const puzzle = readCase(result.choices?.[0]?.message?.content, place);
  if (!puzzle) {
    sendJson(response, 502, { message: "AI 回傳的案件格式不完整，請再試一次。" });
    return;
  }
  sendJson(response, 200, { case: puzzle, notice });
}

function allowedRequest(request) {
  const allowedOrigin = `http://${request.headers.host}`;
  return (!request.headers.origin || request.headers.origin === allowedOrigin) && request.headers["sec-fetch-site"] !== "cross-site";
}

async function requestCase(request, response, params) {
  if (!allowedRequest(request)) {
    sendJson(response, 403, { message: "請從遊戲頁面啟動 AI 出題。" });
    return;
  }
  const filters = readFilters(params);
  if (!filters) {
    sendJson(response, 400, { message: "出題條件不正確，請重新選擇縣市、行政區與地點類型。" });
    return;
  }
  const { AI_BASE_URL: base, AI_MODEL: model, AI_API_KEY: key } = process.env;
  if (!base || !model || !key) {
    sendJson(response, 503, { message: "請在遊戲資料夾的 .env 填寫 AI_BASE_URL、AI_MODEL 和 AI_API_KEY，然後重新啟動伺服器。" });
    return;
  }
  let endpoint;
  try {
    endpoint = chatEndpoint(base);
  } catch {
    sendJson(response, 503, { message: "AI_BASE_URL 格式無法使用，請確認服務的 API 網址。" });
    return;
  }
  if (generating) {
    sendJson(response, 409, { message: "正在處理另一個出題請求，請稍後重試。" });
    return;
  }
  const controller = new AbortController();
  response.once("close", () => controller.abort());
  generating = true;
  try {
    await generate(response, endpoint, model, key, filters, controller.signal);
  } catch (error) {
    if (!response.destroyed) {
      sendJson(response, 502, { message: error.name === "TimeoutError" ? "出題等候逾時。可以重試，或選擇內建案件。" : "無法取得 AI 出題回應。可以重試，或選擇內建案件。" });
    }
  } finally {
    generating = false;
  }
}

async function requestPlace(request, response, id) {
  if (!allowedRequest(request)) {
    sendJson(response, 403, { message: "請從遊戲頁面查詢案件地標。" });
    return;
  }
  if (!process.env.GOOGLE_MAPS_API_KEY) {
    sendJson(response, 503, { message: "本機未設定 Places API 金鑰。" });
    return;
  }
  try {
    const place = await lookupPlace(id, process.env.GOOGLE_MAPS_API_KEY, AbortSignal.timeout(10000));
    if (place) sendJson(response, 200, { place });
    else sendJson(response, 404, { message: "找不到可用的地標。" });
  } catch {
    sendJson(response, 502, { message: "無法取得地標資料。" });
  }
}

async function requestNextLetter(request, response, params) {
  if (!allowedRequest(request)) {
    sendJson(response, 403, { message: "請從遊戲頁面等待新信。" });
    return;
  }
  const filters = readFilters(params);
  const current = params.get("current");
  const currentAnswer = params.get("answer") || "";
  const recent = params.getAll("recent").slice(0, 6);
  if (!filters || !validPlaceId(current) || currentAnswer.length > 220 || recent.some((id) => !validPlaceId(id))) {
    sendJson(response, 400, { message: "新信的案件條件不正確。" });
    return;
  }
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) {
    sendJson(response, 503, { message: "本機未設定 Places API 金鑰。" });
    return;
  }
  const controller = new AbortController();
  response.once("close", () => controller.abort());
  try {
    const place = await searchPlace(key, { ...filters, current, currentAnswer, recent }, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]));
    if (place) sendJson(response, 200, { place });
    else sendJson(response, 404, { message: "目前找不到符合條件的另一個取證地點。請稍後再試。" });
  } catch {
    if (!response.destroyed) sendJson(response, 502, { message: "目前無法取得新信的取證地點。請稍後再試。" });
  }
}

const server = createServer(async (request, response) => {
  const activePort = server.address().port;
  const host = request.headers.host;
  if (host !== `127.0.0.1:${activePort}` && host !== `localhost:${activePort}`) {
    sendJson(response, 403, { message: "請透過本機網址開啟遊戲。" });
    return;
  }
  const url = new URL(request.url, `http://${host}`);
  if (url.pathname === "/api/case" && request.method === "POST") {
    await requestCase(request, response, url.searchParams);
    return;
  }
  if (url.pathname === "/api/letters/next" && request.method === "POST") {
    await requestNextLetter(request, response, url.searchParams);
    return;
  }
  if (url.pathname === "/api/place" && request.method === "GET") {
    await requestPlace(request, response, url.searchParams.get("id"));
    return;
  }
  const asset = files.get(request.url);
  if (request.method !== "GET" || !asset) {
    sendJson(response, 404, { message: "找不到這個頁面。" });
    return;
  }
  try {
    const [file, type] = asset;
    send(response, 200, type, await readFile(join(__dirname, file)));
  } catch {
    sendJson(response, 500, { message: "無法讀取遊戲檔案。" });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`謎語人 http://127.0.0.1:${server.address().port}`);
});
