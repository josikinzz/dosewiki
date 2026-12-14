import { parseColorToRgba, rgbToHex, type Rgba } from "@/features/theme-lab/colorUtils";

export function composite(front: Rgba, back: Rgba): Rgba {
  const a = front.a + back.a * (1 - front.a);
  if (!a) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (x: number, y: number) => (x * front.a + y * back.a * (1 - front.a)) / a;
  return { r: mix(front.r, back.r), g: mix(front.g, back.g), b: mix(front.b, back.b), a };
}

function luminance({ r, g, b }: Rgba) {
  function linear(channel: number) {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(front: Rgba, back: Rgba) {
  const a = luminance(front);
  const b = luminance(back);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function background(node: HTMLElement | null): Rgba | null {
  if (!node) return null;
  const style = getComputedStyle(node);
  if (style.backgroundImage !== "none" || style.opacity !== "1" || style.mixBlendMode !== "normal") {
    return null;
  }
  const fill = parseColorToRgba(style.backgroundColor);
  if (!fill || fill.a === 1) return fill;
  const behind = background(node.parentElement);
  return behind && composite(fill, behind);
}

export function measureContrast(node: HTMLElement, boundary = false) {
  const style = getComputedStyle(node);
  const size = parseFloat(style.fontSize);
  const large = size >= 24 || (size >= (14 * 4) / 3 && Number(style.fontWeight) >= 700);
  const threshold = boundary || large ? 3 : 4.5;
  const fill = background(node);
  const back = boundary ? background(node.parentElement) : fill;
  const ink = parseColorToRgba(boundary ? style.borderTopColor : style.color);
  if (!fill || !back || !ink) return { threshold, result: null };
  // A translucent border has the control fill behind it when the fill extends to the border box.
  const front = composite(ink, boundary && style.backgroundClip !== "border-box" ? back : fill);
  const ratio = contrastRatio(front, back);
  return {
    threshold,
    result: { front: rgbToHex(front), back: rgbToHex(back), ratio, pass: ratio >= threshold },
  };
}
