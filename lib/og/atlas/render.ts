import "./fontConfig";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { iconBody } from "../../josieIconMarkup";
import { catalogIconSlug } from "../../../src/utils/josieIconCatalog";
import { resolveLocaleIdentity } from "../../../src/i18n/localeRegistry.mjs";

export type Card = {
  title: string;
  body?: string;
  tag?: string;
  art: string;
  icon?: string;
  labels?: string[];
  media?: string | null;
};

const root = join(process.cwd(), "lib/og/atlas");
const art = (key: string) => join(root, "art", key + ".webp");
const families: Record<string, string> = {
  ar: "Vazirmatn",
  fa: "Vazirmatn",
  ja: "Noto Sans JP",
  ko: "Noto Sans KR",
  hi: "Noto Sans Devanagari",
  "zh-Hans": "Noto Sans SC",
  ru: "Noto Sans",
};

function escapeText(text: string) {
  return text
    .replace(/\p{Cc}/gu, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function lettering(
  value: string,
  locale: string,
  width: number,
  height: number,
  size: number,
  color: string,
  bold: boolean,
  center: boolean,
) {
  const rtl = resolveLocaleIdentity(locale).direction === "rtl";
  const family = families[locale] ?? "Blinker";
  const fontfile =
    family === "Blinker"
      ? join(
          process.cwd(),
          "public/fonts",
          bold ? "Blinker-SemiBold.ttf" : "Blinker-Regular.ttf",
        )
      : join(root, "fonts", family.replace(/ /g, "") + ".ttf");
  const clean = value.replace(/\s+/g, " ").trim();
  const paint = (text: string, px: number) =>
    sharp({
      text: {
        text:
          '<span foreground="' +
          color +
          '">' +
          escapeText(
            rtl
              ? text.replace(
                  /\b[0-9]+-[A-Za-z][A-Za-z0-9-]*/g,
                  "\u2066$&\u2069",
                )
              : text,
          ) +
          "</span>",
        font: family + (bold ? " Semi-Bold " : " ") + px,
        fontfile,
        width,
        rgba: true,
        align: center ? "center" : rtl ? "right" : "left",
        wrap: "word-char",
        spacing: Math.round(px * 0.05),
      },
    })
      .png()
      .toBuffer({ resolveWithObject: true });

  let px = size;
  const min = Math.floor(size * (bold ? 0.51 : 0.87));
  const segmenter = new Intl.Segmenter(locale, { granularity: "grapheme" });
  const units = Array.from(
    segmenter.segment(clean.slice(0, 1024)),
    (x) => x.segment,
  );
  let end = Math.min(units.length, 260);
  const excerpt = () => {
    const full = units.slice(0, end).join("");
    if (end === units.length && full.length === clean.length) return full;
    const space = full.lastIndexOf(" ");
    return (
      (space > full.length * 0.83 ? full.slice(0, space) : full).trimEnd() + "…"
    );
  };
  let image = await paint(excerpt(), px);
  while (image.info.height > height && px > min) {
    px = Math.max(min, Math.floor(px * 0.9));
    image = await paint(excerpt(), px);
  }
  if (image.info.height > height) {
    let low = 1,
      high = end;
    while (low < high) {
      end = Math.ceil((low + high) / 2);
      if ((await paint(excerpt(), px)).info.height <= height) low = end;
      else high = end - 1;
    }
    end = low;
    image = await paint(excerpt(), px);
  }
  return image;
}

// Only fetch site-published media, never URLs from request parameters.
async function remoteImage(source: string) {
  const base = process.env.REPLICATION_MEDIA_BASE_URL;
  if (!base || !URL.canParse(source)) return;
  const url = new URL(source);
  if (
    url.protocol !== "https:" ||
    url.origin !== new URL(base).origin ||
    url.username ||
    url.password
  )
    return;
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(4000),
    cache: "no-store",
  });
  if (
    !response.ok ||
    !response.body ||
    !/^image\/(?:jpeg|png|webp|avif|gif)/.test(
      response.headers.get("content-type") ?? "",
    )
  )
    return;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 8_000_000) return;
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function photo(source: string, portrait: boolean) {
  const local = portrait && /^\/profile-avatars\/[a-zA-Z0-9_-]+\/avatar\.(webp|jpeg|png)$/.test(source);
  const input = local
    ? await readFile(join(process.cwd(), "public", source))
    : await remoteImage(source);
  if (!input) return;
  const picture = sharp(input, {
    limitInputPixels: 32_000_000,
  }).rotate();
  if (portrait) {
    const mask = Buffer.from(
      '<svg width="532" height="532"><circle cx="266" cy="266" r="266"/></svg>',
    );
    return picture
      .resize(532, 532)
      .composite([{ input: mask, blend: "dest-in" }])
      .png()
      .toBuffer();
  }
  const shade = Buffer.from(
    '<svg width="1200" height="710"><linearGradient id="v" x2="0" y2="1"><stop stop-color="#0a0711" stop-opacity=".78"/><stop offset=".35" stop-opacity="0"/><stop offset=".72" stop-opacity="0"/><stop offset="1" stop-color="#0a0711"/></linearGradient><rect width="1200" height="710" fill="url(#v)"/></svg>',
  );
  return picture
    .resize(1200, 710)
    .composite([{ input: shade }])
    .png()
    .toBuffer();
}

export async function renderCard(card: Card, locale: string) {
  const rtl = resolveLocaleIdentity(locale).direction === "rtl";
  const home = card.art === "home",
    report = card.art === "report",
    portrait = card.art === "portrait";
  const layers: OverlayOptions[] = [
    { input: art(home && !rtl ? "homeLtr" : card.art), top: 0, left: 0 },
  ];
  async function line(
    value: string | undefined,
    top: number,
    height: number,
    size: number,
    color: string,
    bold = false,
    center?: number,
    width = 1048,
  ) {
    if (!value?.trim()) return 0;
    const { data, info } = await lettering(
      value,
      locale,
      width,
      height,
      size,
      color,
      bold,
      center !== undefined,
    );
    const left =
      center !== undefined
        ? Math.round(center - info.width / 2)
        : rtl
          ? 1124 - info.width
          : 76;
    layers.push({ input: data, left, top });
    return info.height;
  }
  if (home) {
    await line(card.body, 470, 116, 44, "#dfd8ea", false, 600, 1010);
    for (const [i, label] of (card.labels ?? []).entries()) {
      const x = i < 3 ? 275 + i * 325 : 437.5 + (i - 3) * 325;
      await line(
        label,
        i < 3 ? 824 : 1110,
        76,
        42,
        "#f9f0fd",
        true,
        rtl ? 1200 - x : x,
        303,
      );
    }
  } else {
    const media =
      card.media &&
      (await photo(card.media, portrait).catch((error: Error) => {
        console.warn("Social card media unavailable", error.name);
      }));
    if (media)
      layers.push({
        input: media,
        top: portrait ? 99 : 0,
        left: portrait ? 334 : 0,
      });
    else if (card.icon && !portrait) {
      const side = card.art === "orbital" ? 418 : 310;
      const name = catalogIconSlug(card.icon) ? card.icon : "lucide:layers";
      const body = iconBody(name).replace(/currentColor/g, "#efd7ff");
      const input = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 24 24">${body}</svg>`,
      );
      layers.push({ input, left: 600 - side / 2, top: 355 - side / 2 });
    }
    layers.push({ input: art("brand"), left: rtl ? 824 : 76, top: 60 });
    const y = report ? 225 : 704;
    await line(
      card.tag?.toLocaleUpperCase(locale),
      y,
      56,
      37,
      report ? "#ffb59f" : "#d99cff",
      true,
    );
    const start = y + (card.tag ? 65 : 12);
    const h = await line(
      card.title,
      start,
      report ? 410 : 202,
      116,
      "#fffaff",
      true,
    );
    const bodyY = start + h + 30;
    await line(card.body, bodyY, (report ? 1030 : 1140) - bodyY, 48, "#ddd5e6");
  }
  return sharp({
    create: { width: 1200, height: 1200, channels: 3, background: "#0a0711" },
  })
    .composite(layers)
    .jpeg({ quality: 90, chromaSubsampling: "4:4:4" })
    .toBuffer();
}
