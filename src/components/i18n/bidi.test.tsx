import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isolateLatinNames } from "./bidi";

const html = (locale: string, text: string) => renderToStaticMarkup(<>{isolateLatinNames(locale, text)}</>);

describe("isolateLatinNames", () => {
  it("isolates only names that contain a digit, without changing the text", () => {
    const text = "گیرنده 5-HT2A و LSD، دوز 20 و 106°F (4-AcO-MET fumarate).";
    expect(html("fa", text)).toBe(
      'گیرنده <bdi lang="en" dir="ltr">5-HT2A</bdi> و LSD، دوز 20 و <bdi lang="en" dir="ltr">106°F</bdi> (<bdi lang="en" dir="ltr">4-AcO-MET fumarate</bdi>).',
    );
    expect(html("fa", text).replace(/<[^>]+>/g, "")).toBe(text);
  });

  it("returns the same string on left-to-right pages", () => {
    expect(isolateLatinNames("en", "4-AcO-MET")).toBe("4-AcO-MET");
    expect(isolateLatinNames("ru", "рецептор 5-HT2A")).toBe("рецептор 5-HT2A");
  });
});
