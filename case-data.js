"use strict";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const multipliers = [3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 25];
const morse = [".-", "-...", "-.-.", "-..", ".", "..-.", "--.", "....", "..", ".---", "-.-", ".-..", "--", "-.", "---", ".--.", "--.-", ".-.", "...", "-", "..-", "...-", ".--", "-..-", "-.--", "--.."];
const morseDigits = ["-----", ".----", "..---", "...--", "....-", ".....", "-....", "--...", "---..", "----."];
const base64Letters = [...alphabet].map((letter) => btoa(letter));
const otherAscii = Array.from({ length: 94 }, (_, index) => String.fromCharCode(index + 33)).filter((character) => !alphabet.includes(character));
const difficultyLevels = {
  easy: { label: "簡單", count: 1 },
  normal: { label: "普通", count: 2 },
  hard: { label: "困難", count: 3 },
};
const operators = { add: "+", subtract: "−", multiply: "×", divide: "÷" };
const permutations = [[2, 0, 3, 1], [1, 3, 0, 2], [3, 1, 0, 2]];
const locationTypes = {
  restaurant: { label: "餐廳", query: "restaurants" },
  cafe: { label: "咖啡廳", query: "cafes" },
  store: { label: "商店", query: "stores" },
  tourist_attraction: { label: "觀光景點", query: "tourist attractions" },
  museum: { label: "博物館", query: "museums" },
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
    label: "摩斯密碼", caption: "每個大寫字母由一串點和線表示。可展開摩斯對照核對代碼。",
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
  if (!validPlaceId(place.id) || !["catalog", "google"].includes(place.source)) return null;
  if (![place.city, place.district].every((part) => typeof part === "string" && part.length > 0 && part.length <= 60)) return null;
  return { title, briefing, place: { ...place, name } };
}

function newStage(method) {
  if (method === "alphabet") return { method, multiplier: pick(multipliers), shift: 1 + Math.floor(Math.random() * 25) };
  if (method === "ascii") return { method, offset: 1 + Math.floor(Math.random() * 10) };
  if (method === "xor") return { method, mask: 1 + Math.floor(Math.random() * 31) };
  if (method === "position") return { method, operator: pick(Object.keys(operators)) };
  if (method === "shuffle") return { method, permutation: pick(permutations) };
  return { method };
}

function newScheme(difficulty) {
  const available = Object.keys(modes);
  const stages = Array.from({ length: difficultyLevels[difficulty].count }, () => {
    const [method] = available.splice(Math.floor(Math.random() * available.length), 1);
    return newStage(method);
  });
  return { difficulty, stages };
}

function schemeStages(scheme) {
  if (Array.isArray(scheme.stages)) return scheme.stages;
  // Saved cases from the earlier format keep their original order and values.
  const stages = [{ ...scheme, method: scheme.mode }];
  if (scheme.difficulty !== "easy") stages.push({ method: "position", operator: scheme.operator, baseMode: scheme.mode });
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
  return stages.length === difficultyLevels[scheme.difficulty].count &&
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

function buildBoard(place, scheme, fullAddress = false) {
  let position = 0;
  const stages = schemeStages(scheme);
  const contextDependent = usesCellPositions(stages);
  const words = puzzleSections(place, fullAddress).flatMap((section) => section.name.split(" ").map((word) => ({ word, section })));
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
    for (const cell of letterCells) cell.key = contextDependent ? String(cell.position) : `code:${cell.code.token}`;
    return { word, section, cells };
  });
}

if (typeof module !== "undefined") module.exports = { normalizeCase, normalizeName, validPlaceId, placeAnswer, localCases, locationTypes, pick };
