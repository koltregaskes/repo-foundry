import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Design-token guards for hubs issue 1412: readable text and one violet accent.
// Values are parsed verbatim from the shipped files, then WCAG ratios are computed, not estimated.
const root = new URL("..", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8");
const tokens = read("src/assets/tokens.css");
const shared = read("src/assets/shared.css");
const shell = read("src/assets/shell.js");
const layout = read("src/templates/layout.mjs");
const design = read("DESIGN.md");

function varValue(block, name) {
  const match = block.match(new RegExp(`${name}:\\s*([^;]+);`));
  assert.ok(match, `${name} is defined`);
  return match[1].trim();
}

function parseColor(value) {
  let match = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
  if (match) return { rgb: [+match[1], +match[2], +match[3]], alpha: match[4] === undefined ? 1 : +match[4] };
  match = value.match(/^#([0-9a-fA-F]{6})$/);
  assert.ok(match, `parseable colour: ${value}`);
  return { rgb: [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16)), alpha: 1 };
}

function composite(fg, alpha, bg) {
  return fg.map((channel, i) => Math.round(alpha * channel + (1 - alpha) * bg[i]));
}

function luminance([r, g, b]) {
  const linear = (channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const rootBlock = tokens.match(/:root\s*{([^}]*)}/)[1];
const papers = ["--paper", "--paper-2", "--paper-3"].map((name) => parseColor(varValue(rootBlock, name)).rgb);
const hudSkinBlock = tokens.match(/:root\[data-skin="hud"\]\s*{([^}]*)}/)[1];
const panel = parseColor(varValue(hudSkinBlock, "--panel-bg"));

function accentSofts() {
  const softs = [];
  if (rootBlock.includes("--accent-soft")) softs.push(parseColor(varValue(rootBlock, "--accent-soft")));
  for (const block of tokens.matchAll(/:root\[data-accent="[^"]+"\]\s*{([^}]*)}/g)) {
    softs.push(parseColor(varValue(block[1], "--accent-soft")));
  }
  return softs;
}

// Worst-case hero stack at full gradient strength: paper, two accent-soft
// washes (page backdrop plus hero panel), then the 4% HUD panel.
function heroStack(paper, soft) {
  let bg = composite(soft.rgb, soft.alpha, paper);
  bg = composite(soft.rgb, soft.alpha, bg);
  return composite(panel.rgb, panel.alpha, bg);
}

test("text colours reach 4.5:1 on every solid paper surface", () => {
  for (const name of ["--ink-3", "--status-soon", "--status-down", "--ink-2"]) {
    const fg = parseColor(varValue(rootBlock, name));
    papers.forEach((paper, i) => {
      const value = ratio(composite(fg.rgb, fg.alpha, paper), paper);
      assert.ok(value >= 4.5, `${name} on paper surface ${i + 1}: ${value.toFixed(2)}:1`);
    });
  }
});

test("dimmed text reaches 4.5:1 on the modelled accent wash stack", () => {
  const softs = accentSofts();
  assert.ok(softs.length >= 1, "at least one accent-soft is defined");
  for (const name of ["--ink-3", "--status-soon"]) {
    const fg = parseColor(varValue(rootBlock, name));
    softs.forEach((soft, accentIndex) => {
      papers.forEach((paper, paperIndex) => {
        const bg = heroStack(paper, soft);
        const value = ratio(composite(fg.rgb, fg.alpha, bg), bg);
        assert.ok(value >= 4.5, `${name} on accent ${accentIndex + 1} stack over paper ${paperIndex + 1}: ${value.toFixed(2)}:1`);
      });
    });
  }
});

test("violet accent text and solid-accent fills reach 4.5:1", () => {
  const accent = parseColor(varValue(rootBlock, "--accent"));
  assert.equal(varValue(rootBlock, "--accent").toLowerCase(), "#9b7cff");
  const accentInk = parseColor(varValue(rootBlock, "--accent-ink"));
  papers.forEach((paper, i) => {
    const value = ratio(accent.rgb, paper);
    assert.ok(value >= 4.5, `accent on paper surface ${i + 1}: ${value.toFixed(2)}:1`);
  });
  const fill = ratio(accentInk.rgb, accent.rgb);
  assert.ok(fill >= 4.5, `accent-ink on accent fill: ${fill.toFixed(2)}:1`);
});

test("--ink-4 is decorative only and never used for text", () => {
  assert.match(tokens, /--ink-4:[^;]+;/);
  assert.match(tokens, /Never use for text/);
  const textUses = [];
  for (const [file, body] of [["shared.css", shared], ["layout.mjs", layout]]) {
    for (const line of body.split("\n")) {
      if (/^\s*color:/.test(line) && line.includes("--ink-4")) textUses.push(`${file}: ${line.trim()}`);
    }
  }
  assert.deepEqual(textUses, []);
});

test("no text is smaller than 12px", () => {
  assert.ok(!/html\s*{[^}]*font-size/.test(shared), "html keeps the 16px root so rem values hold");
  for (const match of rootBlock.matchAll(/--fs-\w+:\s*([\d.]+)rem;/g)) {
    assert.ok(+match[1] >= 0.75, `${match[0]} is at least 12px`);
  }
  const small = [];
  for (const [file, body] of [["shared.css", shared], ["layout.mjs", layout]]) {
    for (const line of body.split("\n")) {
      if (!line.includes("font-size")) continue;
      for (const px of line.matchAll(/([\d.]+)px/g)) {
        if (+px[1] < 12) small.push(`${file}: ${line.trim()}`);
      }
      for (const rem of line.matchAll(/([\d.]+)rem/g)) {
        if (+rem[1] < 0.75) small.push(`${file}: ${line.trim()}`);
      }
    }
  }
  assert.deepEqual(small, []);
});

test("there is one accent, violet, and no picker, shortcut or stored choice", () => {
  assert.doesNotMatch(tokens, /:root\[data-accent="/);
  assert.doesNotMatch(tokens, /--swatch-/);
  assert.doesNotMatch(shared, /accent-picker/);
  assert.doesNotMatch(shared, /swatch-/);
  assert.doesNotMatch(layout, /data-accent-set/);
  assert.doesNotMatch(layout, /accent-picker/);
  assert.doesNotMatch(layout, />1-5</);
  assert.match(layout, /data-accent="violet"/);
  assert.doesNotMatch(shell, /applyAccent/);
  assert.doesNotMatch(shell, /data-accent-set/);
  assert.doesNotMatch(shell, /12345/);
  assert.match(shell, /dataset\.accent = "violet"/);
  assert.match(shell, /removeItem\("foundry\.accent"\)/);
  const spec = read("tests/visual/repo-foundry.spec.js");
  assert.doesNotMatch(spec, /data-accent-set="/);
  assert.doesNotMatch(spec, /data-accent", "(blue|magenta|green|amber)"/);
  assert.match(spec, /data-accent", "violet"/);
});

test("DESIGN.md describes one accent", () => {
  assert.match(design, /one accent/i);
  assert.match(design, /9b7cff/);
  assert.doesNotMatch(design, /five accents/i);
});
