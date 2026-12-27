import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MapDrawing } from "@/domain/page/contract";
import { MapView } from "./MapView";

const drawing: MapDrawing = {
  v: 1,
  w: 720,
  h: 441,
  metres: 1600,
  center: { lat: 43.8069, lon: 11.2932 },
  paths: { green: "", water: "", river: "", buildings: "", minor: "M0 0l720 441", main: "" },
  labels: [{ text: "<script>Fiesole", x: 20, y: 20, r: 0, kind: "place", phone: true }],
};

const render = (pin: { lat: number; lon: number } | null) =>
  renderToStaticMarkup(<MapView drawing={drawing} pin={pin} placeName="Villa dei Cipressi" />);

describe("MapView", () => {
  it("has a name, the attribution link and names as plain text", () => {
    const html = render(drawing.center);
    expect(html).toContain('role="img" aria-label="Mappa della zona: Villa dei Cipressi"');
    expect(html).toContain('href="https://www.openstreetmap.org/copyright" rel="noreferrer"');
    expect(html).toContain("© OpenStreetMap");
    expect(html).toContain("&lt;script&gt;Fiesole");
    expect(html).toContain("left:50%;top:50%");
  });

  it("draws no pin without a point, or with one outside the frame", () => {
    for (const html of [render(null), render({ lat: 45, lon: 9 })]) {
      expect(html).not.toContain("left:50%;top:50%");
      expect(html.match(/<svg/g)).toHaveLength(1);
    }
  });
});
