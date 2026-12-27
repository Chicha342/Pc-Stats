import { describe, expect, it } from "vitest";
import mac from "../locales/mac.json";
import ru from "../locales/ru.json";
import uk from "../locales/uk.json";
import en from "../locales/en.json";
import { assetUrl } from "./platform";

/** Dotted paths of every string. */
const keys = (o: object, at = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "object" && v ? keys(v, `${at}${k}.`) : [`${at}${k}`]));

describe("macOS", () => {
  it("spells asset addresses per platform", () => {
    expect(assetUrl("appicon", 7, true)).toBe("appicon://localhost/7");
    expect(assetUrl("cover", 7, false)).toBe("http://cover.localhost/7");
  });

  it("overrides only strings that exist, the same ones in every language", () => {
    const base = { ru, uk, en };
    for (const lang of ["ru", "uk", "en"] as const) {
      const known = new Set(keys(base[lang]));
      expect(keys(mac[lang]).filter((k) => !known.has(k))).toEqual([]);
      expect(keys(mac[lang])).toEqual(keys(mac.ru));
      expect(JSON.stringify(mac[lang])).not.toContain("Windows");
    }
  });
});
