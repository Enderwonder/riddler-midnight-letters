"use strict";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const multipliers = [3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 25];
const morse = [".-", "-...", "-.-.", "-..", ".", "..-.", "--.", "....", "..", ".---", "-.-", ".-..", "--", "-.", "---", ".--.", "--.-", ".-.", "...", "-", "..-", "...-", ".--", "-..-", "-.--", "--.."];
const morseDigits = ["-----", ".----", "..---", "...--", "....-", ".....", "-....", "--...", "---..", "----."];
const base64Letters = [...alphabet].map((letter) => btoa(letter));
const otherAscii = Array.from({ length: 94 }, (_, index) => String.fromCharCode(index + 33)).filter((character) => !alphabet.includes(character));
const difficultyLevels = {
  baby: { label: "寶寶", count: 1, caption: "原本的地點填字" },
  easy: { label: "簡單", count: 1, caption: "短句 · 固定線索順序" },
  normal: { label: "普通", count: 2, caption: "一般口吻 · 線索順序可變" },
  hard: { label: "困難", count: 3, caption: "長信 · 模糊地點" },
  real: { label: "真實", count: 3, adjustable: true, caption: "不同口吻 · 部分姓名" },
  custom: { label: "自訂", count: 1, adjustable: true, caption: "自選文風和層數" },
};
const signaturePrefix = "Killer";
const killerNames = ["Mavren", "Orlix", "Virel", "Nocten", "Eldrix", "Nivor", "Velric", "Arven", "Noxley", "Sable", "Kestrel", "Orren", "Sivren", "Varnel", "Talvor", "Zerith"];
const letterLimits = { easy: [24, 100, 3], normal: [70, 190, 3], hard: [120, 260, 3], real: [95, 310, 6] };
const letterVoices = { dry: "冷淡譏諷", literary: "唯美優雅", coarse: "粗魯粗俗" };
const firstNames = ["Marena", "Corvin", "Liora", "Evren", "Anwen", "Ivara", "Tavin", "Riona", "Neris", "Soren", "Della", "Vesper"];
const lastNames = ["Vey", "Holloway", "Briar", "Alder", "Quill", "Ashford", "Vale", "Morrow", "Thorne", "Wren", "Fenn", "Reed"];
const fictionalSites = {
  restaurant: ["restaurant", "Lantern Table", "Silver Plum Kitchen", "Quiet Ember Diner", "Copper Finch Bistro"],
  cafe: ["cafe", "Juniper Glass Cafe", "Blue Kettle Cafe", "Soft Harbor Cafe", "Moss Paper Cafe"],
  store: ["shop", "Ivy Ledger Shop", "Moon Thread Books", "Paper Finch Store", "North Star Curios"],
  tourist_attraction: ["park", "Cedar Lantern Park", "Stillwater Garden", "Glass Willow Park", "Paper Moon Gardens"],
  museum: ["museum", "Silver Compass Museum", "Driftwood Archive", "Hollow Bell Museum", "Juniper Clock Gallery"],
};
const letterDrafts = {
  easy: [
    ["The cops are slow.", "I will be at [[PLACE]].", "[[VICTIM]] is next."],
    ["Nice try, detectives.", "Look at [[PLACE]].", "The next name is [[VICTIM]]."],
    ["The police missed it again.", "My next stop is [[PLACE]].", "Tell [[VICTIM]] to listen."],
  ],
  normal: [
    ["Tell [[VICTIM]] I have not forgotten.", "I will be waiting at [[PLACE]].", "The police can try to finish a file for once."],
    ["The detectives love a clean report.", "They should put [[VICTIM]] on the first page.", "I left the next address for them at [[PLACE]]."],
    ["The trail leads to [[PLACE]].", "The police will probably file this under bad luck.", "Make sure they remember the name [[VICTIM]]."],
  ],
  hard: [
    ["Tell [[VICTIM]] that an empty page can still be a promise.", "The police love a straight line almost as much as they love missing the point.", "Think about [[PLACE]] when the last shops close and the streets grow quiet."],
    ["I left you [[PLACE]] to think about while the city pretends to be asleep.", "The detectives will read this twice and still argue about which part matters.", "Keep the name [[VICTIM]] on a separate page from all the others."],
  ],
  real: {
    dry: ["All I am giving you is [[PLACE]].", "The report will look very tidy when the police are done with it.", "Put [[VICTIM]] in the margin.", "The rest belongs to someone who can read."],
    literary: ["Even the quiet places leave a little light behind.", "Think of [[PLACE]] with the evening folded over it.", "The detectives can keep their beautiful clean pages.", "[[VICTIM]] is written where the ink thins."],
    coarse: ["The name you want is [[VICTIM]].", "Damn it, detectives, read the damn thing before you file it.", "You get [[PLACE]] and that is plenty.", "Go on, pretend you solved it already."],
  },
};
const operators = { add: "+", subtract: "−", multiply: "×", divide: "÷" };
const permutations = [[2, 0, 3, 1], [1, 3, 0, 2], [3, 1, 0, 2]];
const locationTypes = {
  restaurant: { label: "餐廳" },
  cafe: { label: "咖啡廳" },
  store: { label: "商店" },
  tourist_attraction: { label: "觀光景點" },
  museum: { label: "博物館" },
};
const addressSections = [
  { id: "city", label: "縣市" },
  { id: "district", label: "行政區" },
  { id: "landmark", label: "取證地標" },
];

const localCases = [
  { title: "午夜來信", briefing: "騎樓外大雨未停。謎語人留下了一張取證字條，下一份證物的地點就藏在這串代碼裡。", place: { id: "dali-art", name: "Dali Art Plaza", mapName: "大里藝術廣場", city: "Taichung City", district: "Dali District", cityZh: "臺中市", districtZh: "大里區", source: "catalog", reference: "https://travel.taichung.gov.tw/en/attractions/intro/1550" } },
  { title: "退潮之後", briefing: "海風把信紙吹到老街轉角。整點一過，值班員才發現那不是一張空白的傳單。", place: { id: "anping-tree", name: "Anping Tree House", mapName: "安平樹屋", city: "Tainan City", district: "Anping District", cityZh: "臺南市", districtZh: "安平區", source: "catalog", reference: "https://www.twtainan.net/en/attractions/detail/4486/" } },
  { title: "港霧裡的回聲", briefing: "雨點敲著鐵皮屋頂。電報紙在窗邊擱了一整夜，天亮前才有人發現邊角寫著一串代碼。", place: { id: "heping-island", name: "Heping Island Geopark", mapName: "和平島地質公園", city: "Keelung City", district: "Zhongzheng District", cityZh: "基隆市", districtZh: "中正區", source: "catalog", reference: "https://travel.klcg.gov.tw/en/TourContent.aspx?n=8887&s=735&sms=12799" } },
  { title: "末班渡船", briefing: "渡輪靠岸後，有人在騎樓下撿到一封信。信紙上沒有地址，只有一排排代碼。", place: { id: "pier-two", name: "The Pier-2 Art Center", mapName: "駁二藝術特區", city: "Kaohsiung City", district: "Yancheng District", cityZh: "高雄市", districtZh: "鹽埕區", source: "catalog", reference: "https://khh.travel/en/attractions/detail/489/" } },
  { title: "最後一杯茶", briefing: "收攤的燈一盞盞熄了。值班員拿起桌上的空茶杯，看見底下夾著一張寫滿代碼的字條。", place: { id: "spring-tea", name: "Chun Shui Tang Original Store", mapName: "春水堂 創始店", city: "Taichung City", district: "West District", cityZh: "臺中市", districtZh: "西區", source: "catalog", reference: "https://www.chunshuitang.com.tw/en/location-detail/original_store/" } },
];

const modes = {
  alphabet: {
    label: "字母轉位", caption: "A 到 Z 依序編號 0 到 25。乘上固定倍率、加上固定值，再取除以 26 的餘數轉回字母。",
    sequence: alphabet,
    encode: (token, stage) => [...token].map((character) => {
      const index = alphabet.indexOf(character);
      if (index >= 0) return alphabet[(index * stage.multiplier + stage.shift) % 26];
      return otherAscii[(otherAscii.indexOf(character) + stage.shift) % otherAscii.length];
    }).join(""),
  },
  ascii: {
    label: "ASCII 數字碼", caption: "取字元的十進位 ASCII 編號，再加上固定值。A 原本是 65，B 原本是 66。",
    encode: (token, stage) => [...token].map((character) => character.charCodeAt(0) + stage.offset).join(","),
  },
  morse: {
    label: "摩斯密碼", caption: "每個大寫字母由一串點和線表示，依國際摩斯碼解讀。",
    sequence: morse, reference: "摩斯",
    encode: (token) => [...token].map((character) => {
      if (alphabet.includes(character)) return morse[alphabet.indexOf(character)];
      if (/^[0-9]$/.test(character)) return morseDigits[Number(character)];
      return `@${character.charCodeAt(0)}`;
    }).join("/"),
  },
  hex: {
    label: "十六進位", caption: "把每個字元的 ASCII 數值寫成兩位十六進位。A 是 41，B 是 42。",
    radix: 16,
    encode: (token) => [...token].map((character) => character.charCodeAt(0).toString(16).toUpperCase()).join(""),
  },
  base64: {
    label: "Base64", caption: "將每格收到的字元轉成 Base64。代碼區分大小寫，末尾的等號也屬於代碼。",
    sequence: base64Letters, reference: "Base64",
    encode: (token) => btoa(token),
  },
  xor: {
    label: "XOR", caption: "把每個字元的 ASCII 數值與本題公布的遮罩做 XOR，結果以十進位表示。",
    encode: (token, stage) => [...token].map((character) => character.charCodeAt(0) ^ stage.mask).join(","),
  },
  position: { label: "位置運算" },
  shuffle: { label: "四格分組換位" },
};

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function newKillerName(previous) {
  return pick(killerNames.filter((name) => name !== previous));
}

function normalizeKillerName(value) {
  return killerNames.includes(value) ? value : "";
}

function caseOptions(value = {}) {
  const difficulty = Object.hasOwn(difficultyLevels, value.difficulty) ? value.difficulty : "baby";
  const level = difficultyLevels[difficulty];
  const text = difficulty === "custom" && Object.hasOwn(difficultyLevels, value.text) && value.text !== "custom" ? value.text : difficulty === "custom" ? "normal" : difficulty;
  const count = Number(value.layers);
  const layers = level.adjustable && Number.isInteger(count) && count >= 1 && count <= Object.keys(modes).length ? count : level.count;
  return { difficulty, text, layers, ai: value.ai === true };
}

function letterContext(text, type, place, priorVictims = [], priorScenes = []) {
  const unusedNames = firstNames.flatMap((first) => lastNames.map((last) => `${first} ${last}`)).filter((name) => !priorVictims.includes(name));
  const victim = pick(unusedNames) ?? `${pick(firstNames)} ${pick(lastNames)}`;
  const [category, ...locations] = fictionalSites[type] || pick(Object.values(fictionalSites));
  const scene = pick(locations.filter((name) => !priorScenes.includes(name))) ?? pick(locations.filter((name) => name !== priorScenes[0]));
  const location = text === "real" || text === "hard" ? pick([`a ${category}`, place.city]) : scene;
  const alias = text === "real" ? pick(victim.split(" ")) : victim;
  return { text, victim, alias, scene, location, voice: text === "real" ? pick(Object.keys(letterVoices)) : "dry" };
}

function normalizeLetter(letter) {
  if (!letter || !Object.hasOwn(letterLimits, letter.text) || !Object.hasOwn(letterVoices, letter.voice)) return null;
  const [min, max, sentences] = letterLimits[letter.text];
  if (typeof letter.victim !== "string" || !/^[A-Za-z]{2,16} [A-Za-z]{2,16}$/.test(letter.victim) ||
      typeof letter.scene !== "string" || !/^[A-Za-z ]{4,48}$/.test(letter.scene) ||
      typeof letter.alias !== "string" || (letter.text === "real" ? !letter.victim.split(" ").includes(letter.alias) : letter.alias !== letter.victim) ||
      typeof letter.location !== "string" || !/^[A-Za-z '-]{3,55}$/.test(letter.location) ||
      !Array.isArray(letter.sentences) || letter.sentences.length < 3 || letter.sentences.length > sentences ||
      !letter.sentences.every((line) => typeof line === "string" && /^[A-Za-z0-9,' -]+[.!?]$/.test(line) && /[A-Za-z]/.test(line))) return null;
  const body = letter.sentences.join(" ");
  if (body.length < min || body.length > max || !/\b(cops|police|detectives)\b/i.test(body) ||
      !body.includes(letter.alias) || !body.includes(letter.location) || /killer morty/i.test(body) ||
      (letter.text === "real" && body.includes(letter.victim)) ||
      (letter.text === "easy" && (!/\b(cops|police|detectives)\b/i.test(letter.sentences[0]) || !letter.sentences[1].includes(letter.location) || !letter.sentences[2].includes(letter.alias)))) return null;
  const { text, victim, alias, scene, location, voice } = letter;
  return { text, victim, alias, scene, location, voice, sentences: [...letter.sentences], source: letter.source === "ai" ? "ai" : "written" };
}

function composeLetter(context, draft, source = "written") {
  if (!Array.isArray(draft) || !draft.every((line) => typeof line === "string")) return null;
  const joined = draft.join(" ");
  if ((joined.match(/\[\[PLACE\]\]/g) || []).length !== 1 || (joined.match(/\[\[VICTIM\]\]/g) || []).length !== 1) return null;
  const sentences = draft.map((line) => line.trim().replaceAll("[[PLACE]]", context.location).replaceAll("[[VICTIM]]", context.alias));
  return normalizeLetter({ ...context, sentences, source });
}

function writtenLetter(context) {
  const drafts = letterDrafts[context.text];
  const draft = context.text === "real" ? drafts[context.voice] : pick(drafts);
  return composeLetter(context, draft);
}

function normalizeName(name) {
  if (typeof name !== "string") return null;
  const value = name.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[’‘]/g, "'").replace(/[‐–—]/g, "-").trim().replace(/\s+/g, " ");
  const count = (value.match(/[A-Za-z]/g) || []).length;
  if (count < 5 || count > 48 || !/^[A-Za-z0-9'&.-]{1,16}(?: [A-Za-z0-9'&.-]{1,16}){0,8}$/.test(value)) return null;
  return value;
}

function validPlaceId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,384}$/.test(id);
}

function osmPlacePath(id) {
  const match = typeof id === "string" && /^osm-(node|way|relation)-([1-9][0-9]{0,15})$/.exec(id);
  return match ? `/${match[1]}/${match[2]}` : "";
}

function placeAnswer(place) {
  return [place.city, place.district, place.name].map((part) => part.trim().toUpperCase()).join(" · ");
}

function normalizeCase(value) {
  if (typeof value?.title !== "string" || typeof value.briefing !== "string" || !value.place) return null;
  const { place } = value;
  const title = value.title.trim();
  const briefing = value.briefing.trim();
  const name = normalizeName(place.name);
  if (!title || title.length > 24 || !briefing || briefing.length > 140 || !name) return null;
  if (!validPlaceId(place.id) || !["catalog", "google", "osm"].includes(place.source)) return null;
  if (place.source === "osm" && !osmPlacePath(place.id)) return null;
  if (![place.city, place.district].every((part) => typeof part === "string" && part.length > 0 && part.length <= 60)) return null;
  const letter = value.letter ? normalizeLetter(value.letter) : null;
  if (value.letter && !letter) return null;
  return { title, briefing, place: { ...place, name }, ...(letter ? { letter } : {}) };
}

function newStage(method) {
  if (method === "alphabet") return { method, multiplier: pick(multipliers), shift: 1 + Math.floor(Math.random() * 25) };
  if (method === "ascii") return { method, offset: 1 + Math.floor(Math.random() * 10) };
  if (method === "xor") return { method, mask: 1 + Math.floor(Math.random() * 31) };
  if (method === "position") return { method, operator: pick(Object.keys(operators)) };
  if (method === "shuffle") return { method, permutation: pick(permutations) };
  return { method };
}

function newScheme(difficulty, count = difficultyLevels[difficulty].count) {
  const available = Object.keys(modes);
  const stages = Array.from({ length: count }, () => {
    const [method] = available.splice(Math.floor(Math.random() * available.length), 1);
    return newStage(method);
  });
  return { difficulty, stages };
}

function schemeStages(scheme) {
  if (Array.isArray(scheme.stages)) return scheme.stages;
  // Saved cases from the earlier format keep their original order and values.
  const stages = [{ ...scheme, method: scheme.mode }];
  if (scheme.difficulty === "normal" || scheme.difficulty === "hard") stages.push({ method: "position", operator: scheme.operator, baseMode: scheme.mode });
  if (scheme.difficulty === "hard") stages.push({ method: "shuffle", permutation: scheme.permutation });
  return stages;
}

function validStage(stage) {
  if (!Object.hasOwn(modes, stage?.method)) return false;
  const { method, multiplier, shift, offset, mask, operator, permutation } = stage;
  if (method === "alphabet") return multipliers.includes(multiplier) && Number.isInteger(shift) && shift >= 1 && shift <= 25;
  if (method === "ascii") return Number.isInteger(offset) && offset >= 1 && offset <= 10;
  if (method === "xor") return Number.isInteger(mask) && mask >= 1 && mask <= 31;
  if (method === "position") return Object.hasOwn(operators, operator);
  if (method === "shuffle") return Array.isArray(permutation) && permutations.some((order) => order.join() === permutation.join());
  return true;
}

function validScheme(scheme) {
  if (!Object.hasOwn(difficultyLevels, scheme?.difficulty)) return false;
  if (!Array.isArray(scheme.stages) && !modes[scheme.mode]?.encode) return false;
  const stages = schemeStages(scheme);
  const level = difficultyLevels[scheme.difficulty];
  const validCount = level.adjustable ? stages.length >= 1 && stages.length <= Object.keys(modes).length : stages.length === level.count;
  return validCount &&
    (!scheme.stages || stages.every((stage) => stage?.baseMode === undefined)) && stages.every(validStage) &&
    new Set(stages.map((stage) => stage.method)).size === stages.length;
}

function usesCellPositions(stages) {
  return stages.some(({ method }) => method === "position" || method === "shuffle");
}

function tokenLabel(token, kind) {
  return kind === "morse" ? token.replaceAll(".", "·").replaceAll("-", "−") : token;
}

function moveInSequence(sequence, token, delta) {
  return sequence[((sequence.indexOf(token) + delta) % sequence.length + sequence.length) % sequence.length];
}

function calculatePosition(value, position, operator) {
  if (operator === "add") return String(value + position);
  if (operator === "subtract") return String(value - position);
  if (operator === "multiply") return String(value * position);
  return value % position === 0 ? String(value / position) : `${value}/${position}`;
}

function positionedToken(token, position, stage) {
  const { baseMode, operator } = stage;
  const shift = operator === "add" || operator === "subtract";
  const delta = operator === "add" ? position : -position;
  if (baseMode) {
    const { sequence, radix = 10 } = modes[baseMode];
    if (shift && sequence) return { token: moveInSequence(sequence, token, delta), kind: baseMode };
    const value = sequence ? sequence.indexOf(token) + 1 : Number.parseInt(token, radix);
    return { token: calculatePosition(value, position, operator), kind: "number" };
  }

  const singleLetter = /^[A-Z]$/.test(token);
  if (singleLetter && shift) return { token: moveInSequence(alphabet, token, delta), kind: "alphabet" };
  const values = singleLetter ? [alphabet.indexOf(token) + 1] : [...token].map((character) => character.charCodeAt(0));
  return { token: values.map((value) => calculatePosition(value, position, operator)).join(","), kind: "number" };
}

function encodeCell(token, position, stage) {
  const { method } = stage;
  if (method === "position") return positionedToken(token, position, stage);
  return { token: modes[method].encode(token, stage), kind: method };
}

function puzzleSections(place, fullAddress) {
  return addressSections.filter(({ id }) => fullAddress || id === "landmark").map((section) => {
    if (section.id === "landmark") return { ...section, name: place.name, suffix: "" };
    const area = place[section.id];
    const suffix = area.match(/\s(City|County|District|Township|Town)$/i)?.[1] || "";
    return { ...section, name: suffix ? area.slice(0, -(suffix.length + 1)) : area, suffix };
  });
}

function buildBoard(place, scheme, fullAddress = false, letter = null, killerName = "") {
  let position = 0;
  const stages = schemeStages(scheme);
  const contextDependent = usesCellPositions(stages);
  const sections = letter ? letter.sentences.map((name, index) => ({ id: `sentence-${index + 1}`, label: `第 ${index + 1} 句`, name })) : puzzleSections(place, fullAddress);
  if (killerName) sections.push({ id: "signature", label: "署名", name: killerName });
  const words = sections.flatMap((section) => section.name.split(" ").map((word) => ({ word, section })));
  const longKeys = new Map();
  return words.map(({ word, section }) => {
    const cells = [...word].map((character) => {
      if (!/[A-Za-z]/.test(character)) return { character };
      position += 1;
      const letter = character.toUpperCase();
      return { letter, position, code: { token: letter, kind: "alphabet", origin: position } };
    });
    const letterCells = cells.filter((cell) => cell.letter);
    for (const stage of stages) {
      if (stage.method === "shuffle") {
        for (let start = 0; start < letterCells.length; start += 4) {
          const block = letterCells.slice(start, start + 4);
          if (start > 0) block[0].startsBlock = true;
          const reordered = stage.permutation.filter((index) => index < block.length).map((index) => block[index].code);
          block.forEach((cell, index) => { cell.code = reordered[index]; });
        }
      } else {
        for (const cell of letterCells) {
          const encoded = encodeCell(cell.code.token, cell.position, stage);
          cell.code = { ...encoded, origin: cell.code.origin };
        }
      }
    }
    for (const cell of letterCells) {
      const token = cell.code.token;
      if (contextDependent) cell.key = String(cell.position);
      else if (token.length <= 48) cell.key = `code:${token}`;
      else {
        if (!longKeys.has(token)) longKeys.set(token, `long:${longKeys.size}`);
        cell.key = longKeys.get(token);
      }
    }
    return { word, section, cells };
  });
}

if (typeof module !== "undefined") module.exports = { normalizeCase, normalizeName, validPlaceId, osmPlacePath, placeAnswer, localCases, locationTypes, pick,
  difficultyLevels, letterLimits, letterVoices, caseOptions, letterContext, writtenLetter, composeLetter, buildBoard, newScheme, validScheme, newKillerName, normalizeKillerName };
