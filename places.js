"use strict";

const { normalizeName, validPlaceId } = require("./case-data.js");
const taiwanAreas = require("./taiwan-areas.js");

const endpoint = "https://places.googleapis.com/v1/places";
const placeFields = ["id", "displayName", "addressComponents", "businessStatus", "attributions"];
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

function placeFromGoogle(result) {
  const name = normalizeName(result?.displayName?.text);
  const components = Array.isArray(result?.addressComponents) ? result.addressComponents : [];
  const inTaiwan = components.some((part) => part.types?.includes("country") && part.shortText === "TW");
  if (!name || !inTaiwan || !validPlaceId(result.id) ||
      (result.businessStatus && result.businessStatus !== "OPERATIONAL")) return null;

  const administrative = components.filter((part) => part.types?.some((type) => /^(?:administrative_area_level_\d+|locality|sublocality(?:_level_\d+)?)$/.test(type)));
  const cityMatch = areas.find(([zh, area]) => matchArea(administrative, [zh, area.name, ...(cityAliases[zh] || [])]));
  if (!cityMatch) return null;

  const [cityZh, area] = cityMatch;
  const { name: city, districts } = area;
  const districtMatch = Object.entries(districts).find(([zh, name]) => matchArea(administrative, [zh, name, ...(districtAliases[cityZh + zh] || [])]));
  if (!districtMatch) return null;
  const [districtZh, district] = districtMatch;
  const attributions = (Array.isArray(result.attributions) ? result.attributions : []).flatMap((item) => {
    if (typeof item?.provider !== "string" || !item.provider.trim()) return [];
    return [{ name: item.provider.trim(), href: /^https:\/\//i.test(item.providerUri) ? item.providerUri : "" }];
  });
  return { id: result.id, name, city, district, cityZh, districtZh, source: "google", attributions };
}

// Existing Google cases only store identifiers. Keep their details route for saved letters.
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

module.exports = { lookupPlace };
