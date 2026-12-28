"use strict";

const { createReadStream } = require("node:fs");
const { mkdir, rename, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { pipeline } = require("node:stream/promises");
const { BlobParser, BlobDecompressor, PrimitivesParser } = require("osm-pbf-parser");
const osmToGeoJson = require("osmtogeojson");
const { bbox } = require("@turf/bbox");
const { booleanPointInPolygon } = require("@turf/boolean-point-in-polygon");
const { pointOnFeature } = require("@turf/point-on-feature");
const { normalizeName } = require("../case-data.js");
const areas = require("../taiwan-areas.js");

const outputDir = join(__dirname, "..", "data");
const districtParents = new Map();
for (const [city, { districts }] of Object.entries(areas)) {
  for (const district of Object.keys(districts)) {
    if (!districtParents.has(district)) districtParents.set(district, []);
    districtParents.get(district).push(city);
  }
}
const attractions = new Set(["attraction", "viewpoint", "theme_park", "zoo", "aquarium"]);
const closedShops = new Set(["no", "vacant", "closed", "disused", "abandoned"]);

async function scan(source, visit) {
  const primitives = new PrimitivesParser();
  await pipeline(createReadStream(source), new BlobParser(), new BlobDecompressor(), primitives, async (batches) => {
    for await (const batch of batches) {
      for (const element of batch) visit(element);
    }
  });
  return primitives._osmheader?.osmosis_replication_timestamp;
}

function placeTypes(tags) {
  if (tags.disused === "yes" || tags.abandoned === "yes" || tags.opening_hours === "closed") return [];
  const types = [];
  if (tags.amenity === "restaurant" || tags.amenity === "cafe") types.push(tags.amenity);
  if (tags.shop && !closedShops.has(tags.shop)) types.push("store");
  if (tags.tourism === "museum") types.push("museum");
  if (attractions.has(tags.tourism)) types.push("tourist_attraction");
  return types;
}

function getBoundary(tags) {
  if (tags.boundary !== "administrative") return null;
  const name = (tags["name:zh-Hant"] || tags["name:zh"] || tags.name || "").trim().replaceAll("台", "臺");
  if (tags.admin_level === "4" && Object.hasOwn(areas, name)) return { name, level: "county" };
  if ((tags.admin_level === "7" || tags.admin_level === "8") && districtParents.has(name)) return { name, level: "district" };
  return null;
}

function contains(zone, point) {
  const [x, y] = point.coordinates;
  const [west, south, east, north] = zone.bounds;
  return x >= west && x <= east && y >= south && y <= north && booleanPointInPolygon(point, zone.feature);
}

async function readExtract(source) {
  const targets = new Map();
  const relations = [];
  const ways = new Map();
  const placePoints = [];
  const timestamp = await scan(source, (element) => {
    const { type, id, lat, lon, refs, members, tags } = element;
    const key = `${type}/${id}`;
    const boundary = type === "relation" && getBoundary(tags);
    const english = tags["official_name:en"] || tags["name:en"];
    const name = english && normalizeName(english);
    const categories = name ? placeTypes(tags) : [];
    if (boundary) targets.set(key, boundary);
    else if (categories.length) targets.set(key, { name, categories });
    else return;

    if (type === "node") {
      placePoints.push([key, { type: "Point", coordinates: [lon, lat] }]);
    } else if (type === "way" && refs.length >= 4 && refs[0] === refs.at(-1) && tags.area !== "no") {
      ways.set(id, { type, id, nodes: refs, tags: { area: "yes" } });
    } else if (type === "relation" && (tags.type === "multipolygon" || tags.type === "boundary")) {
      relations.push({ type, id, tags: { type: tags.type, name: boundary?.name || name },
        members: members.map(({ type: roleType, id: ref, role }) => ({ type: roleType, ref, role })) });
    }
  });

  // Administrative polygons reference component ways, which in turn reference nodes.
  const relationWays = new Set(relations.flatMap(({ members }) => members.filter(({ type }) => type === "way").map(({ ref }) => ref)));
  await scan(source, ({ type, id, refs }) => {
    if (type === "way" && relationWays.has(id) && !ways.has(id)) ways.set(id, { type, id, nodes: refs });
  });
  const neededNodes = new Set([...ways.values()].flatMap(({ nodes }) => nodes));
  const nodes = [];
  await scan(source, ({ type, id, lat, lon }) => {
    if (type === "node" && neededNodes.has(id)) nodes.push({ type, id, lat, lon });
  });

  const counties = [];
  const districts = [];
  osmToGeoJson({ elements: [...nodes, ...ways.values(), ...relations] }, { flatProperties: false }, (feature) => {
    const target = targets.get(feature.id);
    const shape = feature.geometry.type;
    if (!target || feature.properties.tainted || (shape !== "Polygon" && shape !== "MultiPolygon")) return;
    if (target.level) {
      const zones = target.level === "county" ? counties : districts;
      zones.push({ name: target.name, feature, bounds: bbox(feature) });
    } else {
      placePoints.push([feature.id, pointOnFeature(feature).geometry]);
    }
  });

  const boundaries = districts.flatMap((zone) => {
    const possibleParents = districtParents.get(zone.name);
    if (possibleParents.length === 1) return [{ ...zone, city: possibleParents[0] }];
    const point = pointOnFeature(zone.feature).geometry;
    const parents = new Set(counties.filter((city) => possibleParents.includes(city.name) && contains(city, point)).map(({ name }) => name));
    return parents.size === 1 ? [{ ...zone, city: parents.values().next().value }] : [];
  });

  const places = new Map();
  for (const [key, geometry] of placePoints) {
    const matches = boundaries.filter((zone) => contains(zone, geometry));
    if (!matches.length) continue;
    const { city, name: district } = matches[0];
    if (matches.some((zone) => zone.city !== city || zone.name !== district)) continue;
    const { name, categories } = targets.get(key);
    const id = `osm-${key.replace("/", "-")}`;
    places.set(id, [id, name, city, district, categories]);
  }
  return { timestamp, places };
}

async function buildCatalog(source) {
  if (!source) throw new Error("Usage: node scripts/import-taiwan-osm.js <taiwan.osm.pbf>");
  const { timestamp, places } = await readExtract(source);
  if (places.size < 2) throw new Error("The OSM extract did not yield enough playable places.");
  const metadata = {
    source: "https://download.geofabrik.de/asia/taiwan/",
    timestamp: timestamp ? new Date(timestamp * 1000).toISOString() : null,
    license: "ODbL-1.0",
    attribution: "https://www.openstreetmap.org/copyright",
  };
  const lines = [...places.keys()].sort().map((id) => JSON.stringify(places.get(id)));
  await mkdir(outputDir, { recursive: true });
  const pending = join(outputDir, `taiwan-osm-${process.pid}.tmp`);
  await writeFile(pending, `${JSON.stringify(metadata).slice(0, -1)},\n"places": [\n${lines.join(",\n")}\n]}\n`, { flag: "wx" });
  await rename(pending, join(outputDir, "taiwan-osm.json"));
  const coveredDistricts = new Set([...places.values()].map(([, , city, district]) => city + district));
  console.log(`Imported ${places.size} places in ${coveredDistricts.size} districts from ${metadata.timestamp}.`);
}

buildCatalog(process.argv[2]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
