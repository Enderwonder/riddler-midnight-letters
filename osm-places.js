"use strict";

const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const { locationTypes, normalizeName, osmPlacePath, pick, placeAnswer } = require("./case-data.js");
const taiwanAreas = require("./taiwan-areas.js");

let catalog;

function loadCatalog() {
  catalog ??= readFile(join(__dirname, "data", "taiwan-osm.json"), "utf8").then((content) => {
    const data = JSON.parse(content);
    const byId = new Map();
    for (const [id, englishName, cityZh, districtZh, types] of data.places) {
      const name = normalizeName(englishName);
      const area = Object.hasOwn(taiwanAreas, cityZh) && taiwanAreas[cityZh];
      const district = area && Object.hasOwn(area.districts, districtZh) && area.districts[districtZh];
      if (!osmPlacePath(id) || !name || !district || !types.length || !types.every((type) => Object.hasOwn(locationTypes, type))) continue;
      const place = { id, name, city: area.name, district, cityZh, districtZh, source: "osm" };
      byId.set(id, { place, types, answer: placeAnswer(place) });
    }
    if (!byId.size) throw new Error("Taiwan OSM catalog is empty");
    return byId;
  }).catch((error) => {
    catalog = undefined;
    throw error;
  });
  return catalog;
}

async function searchOsmPlace({ city, district, type, current, currentAnswer, recent = [] }) {
  const byId = await loadCatalog();
  const currentCatalogAnswer = byId.get(current)?.answer;
  const recentAnswers = new Set(recent.map((id) => byId.get(id)?.answer));
  const candidates = new Map();
  const unseen = new Map();
  for (const { place, types, answer } of byId.values()) {
    if ((city && place.cityZh !== city) || (district && place.districtZh !== district) || (type && !types.includes(type))) continue;
    if (place.id === current || answer === currentAnswer || answer === currentCatalogAnswer) continue;
    candidates.set(answer, place);
    if (!recentAnswers.has(answer)) unseen.set(answer, place);
  }
  // Starting a case requires a second distinct answer so the first wrong guess can advance the story.
  if (!current && candidates.size < 2) return null;
  return pick([...(unseen.size ? unseen : candidates).values()]) ?? null;
}

async function lookupOsmPlace(id) {
  return (await loadCatalog()).get(id)?.place ?? null;
}

module.exports = { searchOsmPlace, lookupOsmPlace };
