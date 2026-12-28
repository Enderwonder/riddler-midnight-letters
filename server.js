"use strict";

const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const { normalizeCase, validPlaceId, osmPlacePath, localCases, locationTypes, pick, caseOptions, letterContext, writtenLetter,
  composeLetter, letterLimits, letterVoices } = require("./case-data.js");
const { lookupPlace } = require("./places.js");
const { searchOsmPlace, lookupOsmPlace } = require("./osm-places.js");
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
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid provider URL");
  }
  const pathname = url.pathname.replace(/\/+$/, "");
  url.pathname = pathname.endsWith("/chat/completions") ? pathname : `${pathname}/chat/completions`;
  return url;
}

function aiSettings() {
  const { AI_BASE_URL: base, AI_MODEL: model, AI_API_KEY: key } = process.env;
  if (!base || !model) return null;
  try {
    const endpoint = chatEndpoint(base);
    if (!key && !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)) return null;
    return { endpoint, model, key };
  } catch { return null; }
}

function readOptions(params) {
  return caseOptions({ difficulty: params.get("difficulty"), text: params.get("text"), layers: params.get("layers"), ai: params.get("ai") === "1" });
}

function readJsonOutput(content) {
  if (typeof content !== "string") return null;
  try { return JSON.parse(content.trim().replace(/^<think>[\s\S]*?<\/think>\s*/i, "").replace(/^```(?:json)?\s*|\s*```$/gi, "")); }
  catch { return null; }
}

function readFilters(params) {
  const city = params.get("city") || "";
  const district = params.get("district") || "";
  const type = params.get("type") || "";
  if ((city && !Object.hasOwn(taiwanAreas, city)) || (type && !Object.hasOwn(locationTypes, type))) return null;
  if (district && (!city || !Object.hasOwn(taiwanAreas[city].districts, district))) return null;
  return { city, district, type };
}

async function askModel(prompt, signal) {
  const config = aiSettings();
  if (!config || generating) return null;
  const { endpoint, model, key } = config;
  generating = true;
  try {
    const upstream = await fetch(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
      headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], max_tokens: 1800, stream: false }),
    });
    if (!upstream.ok) { await upstream.body?.cancel(); return null; }
    return readJsonOutput((await upstream.json()).choices?.[0]?.message?.content);
  } catch { return null; }
  finally { generating = false; }
}

const aiLetterInstructions = {
  easy: "Exactly 3 short sentences in this order: taunt the cops, state the exact fictional place using [[PLACE]], announce [[VICTIM]] is next. Keep each sentence simple.",
  normal: "Exactly 3 natural English sentences, in any order. Mention [[PLACE]] as the place, [[VICTIM]] as the next character, and lightly mock the detectives.",
  hard: "Exactly 3 fairly long English sentences. Weave [[PLACE]] in as a vague clue, mention [[VICTIM]], and mock the police. Make the sentences atmospheric, varying which sentence carries each clue.",
  real: "3 to 6 English sentences. Weave [[PLACE]] in as a deliberately vague clue, refer to [[VICTIM]] only by the provided slot, and taunt the cops. Vary sentence order and voice.",
};

async function writeCaseLetter(place, options, filters, params, signal) {
  const recent = (key) => params.getAll(key).slice(0, 12).filter((value) => value.length <= 60);
  const context = letterContext(options.text, filters.type, place, recent("victim"), recent("scene"));
  const [minimum, maximum] = letterLimits[context.text];
  const prompt = `${aiLetterInstructions[context.text]} Voice: ${letterVoices[context.voice]}. This is a fictional English cipher game. Use only the placeholders [[PLACE]] and [[VICTIM]] for names and places, exactly once each. Include the word cops, police, or detectives. The game adds the signature. No other location, person, address, time, graphic violence, or methods. Output JSON only: {"sentences":["First sentence.","Second sentence.","Third sentence."]}. Use ASCII letters, spaces, apostrophe, comma, dash, and a single sentence-ending period, question mark, or exclamation per sentence. Aim for ${minimum + 10} to ${maximum - 20} characters combined before slot substitution.`;
  const output = options.ai ? await askModel(prompt, signal) : null;
  return composeLetter(context, output?.sentences, "ai") || writtenLetter(context);
}

function allowedRequest(request) {
  const allowedOrigin = `http://${request.headers.host}`;
  return (!request.headers.origin || request.headers.origin === allowedOrigin) && request.headers["sec-fetch-site"] !== "cross-site";
}

async function requestCase(request, response, params) {
  if (!allowedRequest(request)) {
    sendJson(response, 403, { message: "請從遊戲頁面啟動出題。" });
    return;
  }
  const filters = readFilters(params);
  if (!filters) {
    sendJson(response, 400, { message: "出題條件不正確，請重新選擇縣市、行政區與地點類型。" });
    return;
  }
  const options = readOptions(params);
  const local = params.has("local") ? localCases[Number(params.get("local"))] : null;
  if (params.has("local") && !local) { sendJson(response, 400, { message: "找不到這個內建案件。" }); return; }
  let place;
  try {
    place = local?.place ?? await searchOsmPlace(filters);
  } catch {
    sendJson(response, 503, { message: "臺灣 OSM 地點資料目前無法讀取。你可以先玩內建案件。" });
    return;
  }
  if (response.destroyed) return;
  if (!place) {
    sendJson(response, 404, { message: "這組條件沒有足夠的英文地標供換信使用。請放寬行政區或地點類型。" });
    return;
  }
  const fallback = { ...(local ?? pick(localCases)), place };
  const controller = new AbortController();
  response.once("close", () => controller.abort());
  if (options.text !== "baby") {
    const letter = await writeCaseLetter(place, options, filters, params, controller.signal);
    if (response.destroyed) return;
    const puzzle = normalizeCase({ title: "午夜來信", briefing: "謎語人寄來了新的加密信件。從信中找出下一個目標與場景線索。", place, letter });
    if (!puzzle?.letter) { sendJson(response, 500, { message: "來信格式無法使用，請再試一次。" }); return; }
    sendJson(response, 200, { case: puzzle, story: letter.source, notice: options.ai && letter.source !== "ai" ? "AI 來信暫時無法使用，這封信採用內建內容。" : "" });
    return;
  }
  const prompt = "為臺灣背景的虛構填字推理遊戲寫簡短開場。回覆 JSON 物件，包含 title 和 briefing。title 為 12 個繁體中文字內，briefing 為 40 到 100 字的繁體中文。描寫收到一封告知取證地點的代碼字條。不要加入地名、真實人物、暴力行動、時間表、座標或地址。";
  const output = options.ai ? await askModel(prompt, controller.signal) : null;
  const puzzle = output ? normalizeCase({ title: output.title, briefing: output.briefing, place }) : null;
  if (response.destroyed) return;
  if (puzzle) sendJson(response, 200, { case: puzzle, story: "ai" });
  else sendJson(response, 200, { case: fallback, notice: options.ai ? "AI 開場暫時無法使用，本案採用內建敘事。" : "" });
}

async function requestPlace(request, response, id) {
  if (!allowedRequest(request)) {
    sendJson(response, 403, { message: "請從遊戲頁面查詢案件地標。" });
    return;
  }
  if (!validPlaceId(id)) {
    sendJson(response, 400, { message: "地標識別碼不正確。" });
    return;
  }
  try {
    const key = process.env.GOOGLE_MAPS_API_KEY;
    const place = osmPlacePath(id) ? await lookupOsmPlace(id) : key ? await lookupPlace(id, key, AbortSignal.timeout(10000)) : null;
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
  try {
    const localIndex = localCases.findIndex((entry) => entry.place.id === current);
    const place = localIndex >= 0 ? localCases[(localIndex + 1) % localCases.length].place : await searchOsmPlace({ ...filters, current, currentAnswer, recent });
    if (response.destroyed) return;
    if (!place) { sendJson(response, 404, { message: "目前找不到符合條件的另一個取證地點。請稍後再試。" }); return; }
    const options = readOptions(params);
    const controller = new AbortController();
    response.once("close", () => controller.abort());
    const letter = options.text === "baby" ? null : await writeCaseLetter(place, options, filters, params, controller.signal);
    if (!response.destroyed) sendJson(response, 200, { place, letter, notice: options.ai && letter && letter.source !== "ai" ? "AI 暫時無法撰寫新信，已採用內建內容。" : "" });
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
  if (url.pathname === "/api/letter-options" && request.method === "GET") {
    sendJson(response, 200, { ai: Boolean(aiSettings()) });
    return;
  }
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
