"use strict";

const { locationTypes, normalizeName, validPlaceId, placeAnswer, pick } = require("./case-data.js");
const taiwanAreas = require("./taiwan-areas.js");

const endpoint = "https://places.googleapis.com/v1/places";
const placeFields = ["id", "displayName", "addressComponents", "businessStatus", "attributions", "types"];
const randomCities = ["臺中市", "臺南市", "基隆市", "高雄市", "臺北市", "新北市"];
const areas = Object.entries(taiwanAreas);
const cityAliases = { "臺北市": ["Taipei"], "桃園市": ["Taoyuan"] };
const districtAliases = { "臺南市中西區": ["West Central District", "Zhongxi District"], "臺中市后里區": ["Houli District"] };

function areaKey(value) {
  return typeof value === "string" ? value.toLowerCase().replaceAll("台", "臺").replace(/[^\p{L}\p{N}]/gu, "") : "";
}

function matchArea(components, aliases) {
  const keys = aliases.map(areaKey);
  return components.some(({ longText, shortText }) => keys.includes(areaKey(longText)) || keys.includes(areaKey(shortText)));
}

function placeFromGoogle(result, filters = {}) {
  const name = normalizeName(result?.displayName?.text);
  const components = Array.isArray(result?.addressComponents) ? result.addressComponents : [];
  const inTaiwan = components.some((part) => part.types?.includes("country") && part.shortText === "TW");
  if (!name || !inTaiwan || !validPlaceId(result.id) ||
      (result.businessStatus && result.businessStatus !== "OPERATIONAL")) return null;
  if (filters.type && (!Array.isArray(result.types) || !result.types.includes(filters.type))) return null;

  const administrative = components.filter((part) => part.types?.some((type) => /^(?:administrative_area_level_\d+|locality|sublocality(?:_level_\d+)?)$/.test(type)));
  const cityScope = filters.city ? [[filters.city, taiwanAreas[filters.city]]] : areas;
  const cityMatch = cityScope.find(([zh, area]) => matchArea(administrative, [zh, area.name, ...(cityAliases[zh] || [])]));
  if (!cityMatch) return null;

  const [cityZh, area] = cityMatch;
  const { name: city, districts } = area;
  const districtScope = filters.district ? [[filters.district, districts[filters.district]]] : Object.entries(districts);
  const districtMatch = districtScope.find(([zh, name]) => matchArea(administrative, [zh, name, ...(districtAliases[cityZh + zh] || [])]));
  if (!districtMatch) return null;
  const [districtZh, district] = districtMatch;
  const attributions = (Array.isArray(result.attributions) ? result.attributions : []).flatMap((item) => {
    if (typeof item?.provider !== "string" || !item.provider.trim()) return [];
    return [{ name: item.provider.trim(), href: /^https:\/\//i.test(item.providerUri) ? item.providerUri : "" }];
  });
  return { id: result.id, name, city, district, cityZh, districtZh, source: "google", attributions };
}

async function searchPlace(key, filters, signal, request = fetch) {
  const chosenType = filters.type || pick(Object.keys(locationTypes));
  const area = taiwanAreas[filters.city || pick(randomCities)];
  const district = area.districts[filters.district];
  const region = [district, area.name, "Taiwan"].filter(Boolean).join(", ");
  const response = await request(`${endpoint}:searchText`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": placeFields.map((field) => `places.${field}`).join(","),
    },
    body: JSON.stringify({
      textQuery: `${locationTypes[chosenType].query} in ${region}`,
      languageCode: "en",
      regionCode: "TW",
      includedType: chosenType,
      strictTypeFiltering: true,
      pageSize: 15,
    }),
    redirect: "error",
    signal,
  });
  if (!response.ok) throw new Error(`Places search HTTP ${response.status}`);
  const data = await response.json();
  const candidates = (data.places || [])
    .map((result) => placeFromGoogle(result, { ...filters, type: chosenType }))
    .filter((place) => place && place.id !== filters.current && placeAnswer(place) !== filters.currentAnswer);
  const recent = new Set(filters.recent || []);
  const unseen = candidates.filter((place) => !recent.has(place.id));
  return pick(unseen.length ? unseen : candidates) ?? null;
}

async function lookupPlace(id, key, signal, request = fetch) {
  if (!validPlaceId(id)) return null;
  const url = `${endpoint}/${encodeURIComponent(id)}?languageCode=en&regionCode=TW`;
  const response = await request(url, {
    headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": placeFields.join(",") },
    redirect: "error",
    signal,
  });
  if (!response.ok) return null;
  const place = placeFromGoogle(await response.json());
  return place?.id === id ? place : null;
}

module.exports = { searchPlace, lookupPlace };
