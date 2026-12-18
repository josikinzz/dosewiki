#!/usr/bin/env bun
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { geoCentroid, geoNaturalEarth1, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import countries from "i18n-iso-countries";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { presimplify, quantile, simplify } from "topojson-simplify";
import usStates10m from "us-atlas/states-10m.json";
import countries50m from "world-atlas/countries-50m.json";
import countries110m from "world-atlas/countries-110m.json";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const jsonOut = join(root, "src", "data", "geo", "worldMap.generated.json");
const svgOut = join(root, "public", "maps", "world-borders.svg");
const shapesOut = join(root, "public", "maps", "world-shapes.svg");

const WIDTH = 960;
const COUNTRY_KEEP = 0.5;
const STATE_KEEP = 0.03;
const COUNTRY_DOT_AREA = 18;
const STATE_DOT_AREA = 4;
const ANTARCTICA = "010";
const EXTRA_COUNTRY_POINTS: Record<string, [number, number]> = {
  // Small island states omitted from Natural Earth 50m (central Tuvalu archipelago)
  tv: [177.6, -7.47],
};
const STATE_NAME_ALIASES: Record<string, string> = {
  "Commonwealth of the Northern Mariana Islands": "Northern Mariana Islands",
};
const US_CITIES: Record<string, [number, number]> = {
  "California/Arcata": [-124.0828, 40.8665],
  "California/Berkeley": [-122.2727, 37.8716],
  "California/Oakland": [-122.2712, 37.8044],
  "California/San Diego": [-117.1611, 32.7157],
  "California/San Francisco": [-122.4194, 37.7749],
  "California/Santa Cruz": [-122.0308, 36.9741],
  "Colorado/Denver": [-104.9903, 39.7392],
  "Illinois/Chicago": [-87.6298, 41.8781],
  "Massachusetts/Cambridge": [-71.1097, 42.3736],
  "Massachusetts/Easthampton": [-72.6687, 42.2668],
  "Massachusetts/Medford": [-71.1062, 42.4184],
  "Massachusetts/Northampton": [-72.6412, 42.3251],
  "Massachusetts/Somerville": [-71.0995, 42.3876],
  "Michigan/Ann Arbor": [-83.743, 42.2808],
  "Michigan/Detroit": [-83.0458, 42.3314],
  "Michigan/Ferndale": [-83.1346, 42.4606],
  "Michigan/Hazel Park": [-83.1041, 42.4625],
  "Michigan/Ypsilanti": [-83.613, 42.2411],
  "Minnesota/Minneapolis": [-93.265, 44.9778],
  "Washington/Port Townsend": [-122.7604, 48.117],
  "Washington/Seattle": [-122.3321, 47.6062],
  "Wisconsin/Madison": [-89.4012, 43.0731],
};

type ShapeTopology<K extends string> = Topology<Record<K, GeometryCollection>>;
type Shape = { d?: string; dot?: [number, number] };
type ShapeEntry = { id?: string; dot?: [number, number] };

function load<K extends string>(raw: unknown, key: K, keep: number) {
  const pre = presimplify(raw as ShapeTopology<K>);
  const topology = simplify(pre, quantile(pre, keep)) as ShapeTopology<K>;
  topology.objects[key].geometries = topology.objects[key].geometries.filter(
    (item) => item.id !== ANTARCTICA,
  );
  const collection = feature(topology, topology.objects[key]) as FeatureCollection<Geometry>;
  return { topology, collection };
}

function alpha2(item: Feature) {
  return item.id == null ? undefined : countries.numericToAlpha2(String(item.id))?.toLowerCase();
}

const coarse = load(countries110m, "countries", COUNTRY_KEEP);
const fine = load(countries50m, "countries", COUNTRY_KEEP);
const states = load(usStates10m, "states", STATE_KEEP);
const projection = geoNaturalEarth1().precision(0).fitWidth(WIDTH, coarse.collection);
const top = geoPath(projection).bounds(coarse.collection)[0][1];
projection.translate([projection.translate()[0], projection.translate()[1] - top]);
const path = geoPath(projection).digits(1);
const height = Math.ceil(path.bounds(coarse.collection)[1][1]);

const round = (value: number) => Math.round(value * 10) / 10;
const point = (coordinates: [number, number]) => {
  const [x, y] = projection(coordinates) ?? [0, 0];
  return [round(x), round(y)] as [number, number];
};
const shape = (item: Feature, dotArea: number): Shape | undefined => {
  const d = path(item);
  if (!d) return undefined;
  return path.area(item) < dotArea ? { d, dot: point(geoCentroid(item)) } : { d };
};

const countryShapes: Record<string, Shape> = {};
for (const item of coarse.collection.features) {
  const code = alpha2(item);
  const value = shape(item, COUNTRY_DOT_AREA);
  if (code && value) countryShapes[code] = value;
}
for (const item of fine.collection.features) {
  const code = alpha2(item);
  if (code && !countryShapes[code]) countryShapes[code] = { dot: point(geoCentroid(item)) };
}
for (const [code, coordinates] of Object.entries(EXTRA_COUNTRY_POINTS)) {
  if (!countryShapes[code]) countryShapes[code] = { dot: point(coordinates) };
}

const stateShapes: Record<string, Shape> = {};
for (const item of states.collection.features) {
  const name = String(item.properties?.name ?? "");
  const value = shape(item, STATE_DOT_AREA);
  if (name && value) stateShapes[STATE_NAME_ALIASES[name] ?? name] = value;
}

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const symbols: string[] = [];
const usedIds = new Set<string>();
const entries = (shapes: Record<string, Shape>, prefix: string) =>
  Object.fromEntries(
    Object.entries(shapes).map(([key, { d, dot }]) => {
      const entry: ShapeEntry = {};
      if (d) {
        const id = `${prefix}-${slug(key)}`;
        if (usedIds.has(id)) throw new Error(`Duplicate world map shape id ${id}`);
        usedIds.add(id);
        symbols.push(`<path id="${id}" d="${d}"/>`);
        entry.id = id;
      }
      if (dot) entry.dot = dot;
      return [key, entry];
    }),
  );
const countryEntries = entries(countryShapes, "c");
const stateEntries = entries(stateShapes, "s");

const cityPoints = Object.fromEntries(
  Object.entries(US_CITIES).map(([key, coordinates]) => [key, point(coordinates)]),
);

const shapesSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}"><defs>${symbols.join("")}</defs></svg>\n`;
const shapesVersion = createHash("sha256").update(shapesSvg).digest("hex").slice(0, 12);

const json = JSON.stringify({
  width: WIDTH,
  height,
  shapesVersion,
  countries: countryEntries,
  usStates: stateEntries,
  usCities: cityPoints,
});
writeFileSync(jsonOut, `${json}\n`, "utf8");

const countryBorders = path(mesh(coarse.topology, coarse.topology.objects.countries));
const stateBorders = path(mesh(states.topology, states.topology.objects.states, (a, b) => a !== b));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}"><g fill="none" stroke="#000" stroke-linejoin="round"><path d="${countryBorders}" stroke-width="0.6"/><path d="${stateBorders}" stroke-width="0.35"/></g></svg>\n`;
writeFileSync(svgOut, svg, "utf8");
writeFileSync(shapesOut, shapesSvg, "utf8");

console.log(
  `Wrote ${jsonOut} (${(json.length / 1024).toFixed(1)} KB, ${Object.keys(countryShapes).length} countries, ${Object.keys(stateShapes).length} US states and territories, ${Object.keys(cityPoints).length} cities), ${svgOut} (${(svg.length / 1024).toFixed(1)} KB) and ${shapesOut} (${(shapesSvg.length / 1024).toFixed(1)} KB, ${symbols.length} shapes)`,
);
