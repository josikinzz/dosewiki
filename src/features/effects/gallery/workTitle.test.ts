import { describe, expect, it } from "vitest";
import { decodeWorkTitle } from "./workTitle";

describe("decodeWorkTitle", () => {
  it("shows the artist's punctuation in imported titles", () => {
    expect(decodeWorkTitle("Minecraft &amp; Future Funk")).toBe("Minecraft & Future Funk");
    expect(decodeWorkTitle("&quot;Ego&quot; &#39;death&#39; &#x2014; part 2")).toBe(
      "\"Ego\" 'death' — part 2",
    );
  });

  it("decodes once, so escaped markup stays plain text", () => {
    expect(decodeWorkTitle("&lt;b&gt;bold&lt;/b&gt;")).toBe("<b>bold</b>");
    expect(decodeWorkTitle("&amp;lt;script&amp;gt;")).toBe("&lt;script&gt;");
  });

  it("leaves unknown or invalid entities untouched", () => {
    expect(decodeWorkTitle("Fish &chips; and &#0; &#xD800;")).toBe(
      "Fish &chips; and &#0; &#xD800;",
    );
    expect(decodeWorkTitle("Salt & pepper")).toBe("Salt & pepper");
  });
});
