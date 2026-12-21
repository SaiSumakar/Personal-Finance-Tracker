// Run: node scripts/check-theme.mjs — WCAG contrast for the "Banknote colors" palettes.
import assert from "node:assert/strict";
import { dark, light } from "../src/theme/colors.ts";
import { CATEGORY_COLOR_COUNT } from "../src/domain/entities/category.ts";

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const need = (label, fg, bg, min) => {
  const ratio = contrast(fg, bg);
  assert.ok(ratio >= min, `${label}: ${fg} on ${bg} is ${ratio.toFixed(2)}, needs ${min}`);
};

for (const [name, p] of Object.entries({ light, dark })) {
  assert.equal(p.categories.length, CATEGORY_COLOR_COUNT, `${name} category palette size`);
  for (const bg of [p.ground, p.surface]) {
    need(`${name} ink`, p.ink, bg, 4.5);
    need(`${name} inkMuted`, p.inkMuted, bg, 4.5);
    need(`${name} income`, p.income, bg, 4.5);
    need(`${name} danger`, p.danger, bg, 4.5);
    need(`${name} warning`, p.warning, bg, 4.5);
    // category colors mark chart segments and chips: graphical objects need 3:1
    p.categories.forEach((c, i) => need(`${name} category ${i}`, c, bg, 3));
  }
  need(`${name} onHeader`, p.onHeader, p.header, 4.5);
  need(`${name} onHeader on chip`, p.onHeader, p.headerRaised, 4.5);
  // The header is dark in both themes, so its warning is always the dark palette's
  need(`${name} warning on header`, dark.warning, p.header, 4.5);
  need(`${name} warning on pressed header`, dark.warning, p.headerRaised, 4.5);
  need(`${name} headerAccent`, p.headerAccent, p.header, 4.5);
  need(`${name} accent on accentSoft`, p.accent, p.accentSoft, 3);
  need(`${name} inkMuted tab icon`, p.inkMuted, p.surface, 3);
  need(`${name} onAccent`, p.onAccent, p.accent, 4.5);
  need(`${name} accent label on accentSoft`, p.accent, p.accentSoft, 4.5);
}
console.log("check-theme: ok");
