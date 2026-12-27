import { describe, expect, it } from "vitest";
import { MAP_LAYERS, pickInfo, pickMap } from "./contract";

const map = () => ({
  v: 1,
  w: 720,
  h: 441,
  metres: 1600,
  center: { lat: 43.8069, lon: 11.2928 },
  paths: Object.fromEntries(MAP_LAYERS.map((layer) => [layer, "M10 20l3.5 -4 2 1z"])),
  labels: [{ text: "Via delle Querce", x: 40, y: 20, r: -12, kind: "street", phone: true }],
});
const image = { stamp: "a1b2c3d4", w: 2000, h: 1333 };
const full = () => ({
  cover: image,
  place: {
    address: "Via delle Querce 12, Fiesole",
    note: "Il parcheggio è lungo il viale.",
    lat: 43.8069,
    lon: 11.2928,
    map: map(),
  },
  story: { text: "Ci siamo conosciuti a una cena.", photo: image },
  dress: { text: "Elegante.", colours: [{ name: "Papavero", hex: "#A62D02" }] },
});
const nothing = { cover: null, place: null, story: null, dress: null };

describe("pickInfo", () => {
  it("keeps a complete page as it is", () => {
    expect(pickInfo(full())).toEqual(full());
  });

  it("lets no other key through", () => {
    const raw = {
      ...full(),
      ceremony: "16.00",
      place: { ...full().place, budget: 1, map: { ...map(), extra: "x" } },
    };
    expect(pickInfo(raw)).toEqual(full());
  });

  it.each([null, undefined, "x", 3, [], {}, nothing])("%j is an empty page", (raw) => {
    expect(pickInfo(raw)).toEqual(nothing);
  });

  it("drops only the part that is odd", () => {
    const raw = { ...full(), cover: { ...image, stamp: "../../x" }, story: { text: "  " } };
    expect(pickInfo(raw)).toEqual({ ...full(), cover: null, story: null });
  });

  it("keeps the address when the point or the drawing is odd", () => {
    const place = full().place;
    expect(pickInfo({ place: { ...place, lat: 143 } }).place).toEqual({
      ...place,
      lat: null,
      lon: null,
      map: null,
    });
    expect(pickInfo({ place: { ...place, map: { v: 2 } } }).place).toEqual({ ...place, map: null });
  });

  it("keeps clothes made of colours only, and drops a colour that is not one", () => {
    const colours = [
      { name: "Cachi", hex: "#e07b2c" },
      { name: "Pesca", hex: "red;background:url(//example.test)" },
      { name: "", hex: "#ffffff" },
    ];
    expect(pickInfo({ dress: { text: null, colours } }).dress).toEqual({
      text: "",
      colours: [colours[0]],
    });
  });
});

describe("pickMap", () => {
  it.each([
    ["another version", { v: 2 }],
    ["another frame", { w: 700 }],
    ["a centre off the earth", { center: { lat: 91, lon: 0 } }],
    ["a missing layer", { paths: { green: "" } }],
    ["a path with something else inside", { paths: { ...map().paths, main: 'M0 0"/><script>' } }],
    ["labels that are not a list", { labels: "x" }],
    ["a label outside the frame", { labels: [{ ...map().labels[0], x: 140 }] }],
  ])("refuses %s", (_name, change) => {
    expect(pickMap({ ...map(), ...change })).toBeNull();
  });
});
