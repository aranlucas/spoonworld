import { test, expect, type Page, type Locator } from "@playwright/test";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createWorld, type IngredientId, type World } from "@/simulation.ts";
import { parseSave } from "@/storage.ts";
import { AxeBuilder } from "@axe-core/playwright";
import { collectExternalRequests } from "@test/helpers/external-requests";

const pause = async (page: Page) => {
  await page.locator("#pause").click();
  await expect(page.locator("#pause")).toHaveAttribute("aria-pressed", "true");
};

const add = async (page: Page, id: IngredientId) => {
  await page.locator(`[data-ingredient="${id}"]`).click();
  await page.locator("#sprinkle").click();
};

declare global {
  interface Window {
    restoreStorage?: () => void;
  }
}

const box = async (locator: Locator) => {
  const bounds = await locator.boundingBox();

  if (!bounds) {
    throw new Error("Element is not visible.");
  }

  return bounds;
};

const snapshot = (page: Page) => page.evaluate(() => window.spoonworld.snapshot());

test("desktop boots without errors or third-party requests; screenshot", async ({
  page,
  context,
  baseURL,
}) => {
  const errors: string[] = [];
  const external = collectExternalRequests(context, baseURL);

  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto("/");
  const headers = response?.headers() ?? {};

  expect(headers["content-security-policy"]).toContain("script-src 'self'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator("#offline-status")).toHaveText("Offline ready");
  // A small app change should not invalidate the entire game engine download.
  const entry = await page.locator('script[type="module"][src]').getAttribute("src");
  const script = await context.request.get(new URL(entry ?? "", page.url()).href);

  expect(script.headers()["content-type"]).toContain("javascript");
  expect(script.headers()["cache-control"]).toContain("immutable");
  expect((await script.body()).length).toBeLessThan(500_000);
  await expect(page.locator("h1")).toHaveText("A world by the spoonful.");
  await page.waitForTimeout(300);
  await page.screenshot({
    path: "test-results/desktop-initial.png",
    fullPage: true,
  });
  await pause(page);
  const bowl = await box(page.locator("canvas"));
  await page.mouse.click(bowl.x + bowl.width * 0.5, bowl.y + bowl.height * (307 / 640));
  expect((await snapshot(page)).doses).toBe(1);
  await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "false");
  await page.locator("#sound").click();
  await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("all five goals work through the UI; illustrated guide screenshot", async ({ page }) => {
  await page.goto("/");
  await pause(page);

  for (const id of [
    "herbs",
    "salt",
    "salt",
    "water",
    "chili",
    "chili",
    "sugar",
    "lemon",
    "soda",
  ] satisfies IngredientId[]) {
    // Sequential browser actions share this page and must finish in order.
    // eslint-disable-next-line no-await-in-loop
    await add(page, id);
  }

  const w = await snapshot(page);
  expect(w.discovered).toHaveLength(5);
  expect(w.fizz).toBeGreaterThan(10);
  await expect(page.locator("#toast")).not.toBeVisible();
  await page.screenshot({
    path: "test-results/desktop-bubble-ferry.png",
    fullPage: true,
  });
  await page.locator(".guide-button").first().click();
  await expect(page.locator(".guide-entry.discovered")).toHaveCount(5);
  await expect(page.locator("#guide-dialog")).toContainText("The bubble ferry");
  await page.screenshot({ path: "test-results/field-guide.png", fullPage: true });
  await page.keyboard.press("Escape");
  await expect(page.locator("#guide-dialog")).not.toBeVisible();
});

test("undo restores exact state, reset is seeded, and reset can be undone", async ({ page }) => {
  await page.goto("/");
  await pause(page);
  const initial = await snapshot(page);
  await add(page, "herbs");
  const grown = await snapshot(page);
  expect(grown.discovered).toContain("grove");
  await page.locator("#undo").click();
  expect(await snapshot(page)).toEqual(initial);
  await add(page, "lemon");
  await add(page, "soda");
  const fizz = await snapshot(page);
  await page.locator("#reset").click();
  expect(await snapshot(page)).toEqual(createWorld(initial.seed));
  await page.locator("#undo").click();
  expect(await snapshot(page)).toEqual(fizz);
});

test("world and undo history persist across reload", async ({ page }) => {
  await page.goto("/");
  await pause(page);
  await add(page, "herbs");
  await add(page, "sugar");
  const before = await snapshot(page);
  await page.reload();
  await pause(page);
  expect(await snapshot(page)).toEqual(before);
  await expect(page.locator("#undo")).toBeEnabled();
  await page.locator("#undo").click();
  expect((await snapshot(page)).doses).toBe(1);
});

test("seed changes produce different terrain and are reversible", async ({ page }) => {
  await page.goto("/");
  await pause(page);
  const before = await snapshot(page);
  await page.locator("#seed-open").click();
  await page.locator("#seed-input").fill("wild-thyme");
  await page.locator("#seed-form button[type=submit]").click();
  expect(await snapshot(page)).toEqual(createWorld("wild-thyme"));
  await page.locator("#undo").click();
  expect(await snapshot(page)).toEqual(before);
});

test("dismissing the seed dialog discards the draft and returns focus to its opener", async ({
  page,
}) => {
  await page.goto("/");
  const opener = page.locator("#seed-open");
  const input = page.getByLabel("Name your world seed");
  const seed = await page.locator("#seed-name").innerText();

  await opener.click();
  await input.fill("unplanted-seed");
  await page.mouse.click(1, 1);
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(input).toHaveValue(seed);
});

test("export/import preserves world; invalid file leaves bowl untouched", async ({ page }) => {
  await page.goto("/");
  await pause(page);
  await add(page, "herbs");

  const before = await snapshot(page);
  const downloadPromise = page.waitForEvent("download");

  await page.locator("#export").click();
  const download = await downloadPromise;
  const exported = await readFile(await download.path(), "utf8");
  expect(parseSave(exported).world).toEqual(before);
  await page.locator("#reset").click();
  await page.locator("#import-file").setInputFiles({
    name: "saved.json",
    mimeType: "application/json",
    buffer: Buffer.from(exported),
  });
  await expect(page.locator("#toast")).toContainText("World imported");
  expect(await snapshot(page)).toEqual(before);
  await page.locator("#import-file").setInputFiles({
    name: "too-large.json",
    mimeType: "application/json",
    buffer: Buffer.from(exported.padEnd(400_001)),
  });
  await expect(page.locator("#toast")).toContainText("too large");
  expect(await snapshot(page)).toEqual(before);
  await page.locator("#import-file").setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"hello":42}'),
  });
  await expect(page.locator("#toast")).toContainText("not a valid");
  expect(await snapshot(page)).toEqual(before);
});

test("a later version's field notes stay hidden but survive reload and export", async ({
  page,
}) => {
  await page.goto("/");
  await pause(page);
  const world = { ...createWorld("portable"), discovered: ["mangrove", "rain"] };

  await page.locator("#import-file").setInputFiles({
    name: "later-version.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ world, history: [] })),
  });
  await expect(page.locator("#toast")).toContainText("World imported");
  await page.reload();
  await pause(page);
  await expect(page.locator(".guide-count")).toHaveText("1/5");
  await expect(page.locator("#world-summary")).toContainText("1 of 5 field notes found");

  await page.getByRole("button", { name: /^Field guide/ }).click();
  await expect(page.locator("#guide-progress")).toContainText("1 of 5 wonders found");
  await expect(page.locator(".guide-entry.discovered")).toHaveCount(1);
  await expect(page.locator("#guide-dialog")).not.toContainText(/mangrove/i);
  await page.keyboard.press("Escape");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#export").click();
  const exported = await readFile(await (await downloadPromise).path(), "utf8");
  expect(parseSave(exported).world.discovered).toEqual(["mangrove", "rain"]);
});

test("invalid field notes in older import history leave the bowl and its undo intact", async ({
  page,
}) => {
  await page.goto("/");
  await pause(page);
  const initial = await snapshot(page);
  await add(page, "herbs");
  const active = await snapshot(page);
  const world = createWorld("portable");

  await page.locator("#import-file").setInputFiles({
    name: "damaged-history.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        world,
        history: [{ ...world, discovered: ["rain", "rain"] }, world],
      }),
    ),
  });
  await expect(page.locator("#toast")).toContainText("not a valid");
  expect(await snapshot(page)).toEqual(active);
  await page.locator("#undo").click();
  expect(await snapshot(page)).toEqual(initial);
  await expect(page.locator("#undo")).toBeDisabled();
});

test("a rejected import and undoing a valid import preserve the active notebook", async ({
  page,
}) => {
  await page.goto("/");
  await pause(page);
  await add(page, "herbs");
  const saved = await snapshot(page);
  expect(saved.discovered).toEqual(["grove"]);

  await page.locator("#inspect").click();
  await page.locator("#patch-select").selectOption("12");
  await page.locator("#patch-ingredient").selectOption("sugar");
  await page.locator("#patch-sprinkle").click();
  const active = await snapshot(page);
  const sweetness = page.getByRole("row", { name: "Sweetness 0% 34%" });
  await expect(sweetness).toBeVisible();
  await page.keyboard.press("Escape");

  const importBowl = (world: Partial<World>) =>
    page.locator("#import-file").setInputFiles({
      name: "bowl.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ world, history: [] })),
    });

  await importBowl({ ...saved, discovered: undefined });
  await expect(page.locator("#toast")).toContainText("not a valid");
  expect(await snapshot(page)).toEqual(active);
  await page.locator("#inspect").click();
  await expect(sweetness).toBeVisible();
  await page.keyboard.press("Escape");

  await importBowl(saved);
  await expect(page.locator("#toast")).toContainText("World imported");
  await add(page, "herbs");
  expect((await snapshot(page)).discovered).toEqual(["grove"]);
  await page.locator("#undo").click();
  expect(await snapshot(page)).toEqual(saved);
  await page.locator("#undo").click();
  expect(await snapshot(page)).toEqual(active);
  await page.locator("#inspect").click();
  await expect(sweetness).toBeVisible();
});

test("corrupt saved data recovers to a usable new bowl", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("spoonworld.save.v1", "{broken"));
  await page.goto("/");
  await expect(page.locator("#toast")).toContainText("could not be read");
  await pause(page);
  await add(page, "herbs");
  expect((await snapshot(page)).discovered).toContain("grove");
});

test("storage quota failure offers export and retry, retry recovers", async ({ page }) => {
  await page.addInitScript(() => {
    // The original method is restored to its prototype, never called without a receiver.
    // eslint-disable-next-line typescript/unbound-method
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function () {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    };

    window.restoreStorage = () => {
      Storage.prototype.setItem = original;
    };
  });
  await page.goto("/");
  await expect(page.locator("#save-status")).toContainText("Save unavailable");
  await pause(page);
  await add(page, "herbs");
  expect((await snapshot(page)).doses).toBe(1);
  await expect(page.locator("#save-retry")).toBeVisible();
  await page.evaluate(() => window.restoreStorage?.());
  await page.locator("#save-retry").click();
  await expect(page.locator("#save-status")).toContainText("Saved on this device");
});

test("production works after an offline reload, including ingredients and persistence", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.locator("#offline-status")).toHaveText("Offline ready");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await pause(page);
  await add(page, "herbs");
  const before = await snapshot(page);
  await context.setOffline(true);
  await page.reload();

  const icon = await page.evaluate(async () => {
    const response = await fetch("/icon.svg", { cache: "no-store" });

    return response.headers.get("content-type");
  });

  expect(icon).toContain("image/svg+xml");
  await expect(page.locator("canvas")).toBeVisible();
  await pause(page);
  expect(await snapshot(page)).toEqual(before);
  await add(page, "sugar");
  expect((await snapshot(page)).discovered).toContain("glow");
  await page.screenshot({ path: "test-results/offline.png", fullPage: true });
  await context.setOffline(false);
});

test.describe("touch device", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  test("mobile touch adds once at the selected patch; no overflow; screenshot", async ({
    page,
  }) => {
    await page.goto("/");
    await pause(page);
    const bowl = await box(page.locator("canvas"));
    await page.touchscreen.tap(bowl.x + bowl.width * 0.5, bowl.y + bowl.height * (307 / 640));
    expect((await snapshot(page)).doses).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await expect(page.locator("#toast")).not.toBeVisible();
    await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
    await page.locator(".guide-button").first().click();
    await expect(page.locator("#guide-dialog")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
});

for (const width of [390, 360]) {
  test(`the bowl is centred and taps land where the player aims at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await pause(page);

    const offCentre = async () => {
      const [canvas, view] = await Promise.all([
        box(page.locator("canvas")),
        box(page.locator("#world-view")),
      ]);

      return Math.abs(canvas.x + canvas.width / 2 - (view.x + view.width / 2));
    };

    expect(await offCentre()).toBeLessThanOrEqual(1);

    // The leftmost and rightmost patches sit at these points of the 960 by 640 scene.
    for (const [x, y, q, r] of [
      [288, 332, -4, 0],
      [672, 332, 4, 0],
    ]) {
      // Each tap reads the target that it changed.
      // eslint-disable-next-line no-await-in-loop
      const canvas = await box(page.locator("canvas"));
      // eslint-disable-next-line no-await-in-loop
      await page.mouse.click(
        canvas.x + (canvas.width * x) / 960,
        canvas.y + (canvas.height * y) / 640,
      );

      // eslint-disable-next-line no-await-in-loop
      const target = await page.evaluate(() => {
        const { cells } = window.spoonworld.snapshot();
        const id = window.spoonworld.selected().target;

        return cells.find((cell) => cell.id === id);
      });

      expect(target).toMatchObject({ q, r });
    }

    // Rotating the phone and back must not move the bowl.
    await page.setViewportSize({ width: 844, height: width });
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(offCentre).toBeLessThanOrEqual(1);
  });
}

test("keyboard and reduced motion work; resources remain bounded", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await pause(page);
  await page.keyboard.press("6");
  await page.locator("#world-view").focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  expect((await snapshot(page)).doses).toBe(1);
  expect(await page.evaluate(() => window.spoonworld.selected())).toEqual({
    ingredient: "lemon",
    target: 29,
  });

  for (let i = 0; i < 25; i++) {
    // Sequential browser actions share this page and must finish in order.
    // eslint-disable-next-line no-await-in-loop
    await page.locator("#sprinkle").click();
  }

  const debug = await page.evaluate(() => window.spoonworld.debug());
  expect(debug.history).toBe(12);
  expect(debug.particles).toBe(0);
  expect(debug.cells).toBe(61);
  expect(debug.residents).toBe(12);
  expect(debug.canvas).toBe(960 * 640);
  await page.keyboard.press("z");
  expect((await snapshot(page)).doses).toBe(25);
});

test("arrow keys move the patch marker while the mouse still rests on the bowl", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await pause(page);

  const bowl = await box(page.locator("canvas"));

  const picture = () =>
    page.evaluate(() =>
      document.querySelector<HTMLCanvasElement>("#world-view canvas")?.toDataURL(),
    );

  await page.mouse.click(bowl.x + bowl.width * 0.5, bowl.y + bowl.height * (307 / 640));
  await page.keyboard.press("ArrowLeft");
  expect((await page.evaluate(() => window.spoonworld.selected())).target).toBe(29);
  await page.waitForTimeout(300);
  const resting = await picture();

  // Away from the bowl, the marker always shows the patch that Enter will use.
  await page.mouse.move(1, 1);
  await page.waitForTimeout(300);
  expect(resting === (await picture())).toBe(true);
});

test("holding Space pauses once", async ({ page }) => {
  await page.goto("/");
  await page.locator("#world-view").focus();
  await page.keyboard.down("Space");
  // Each further down without an up is an automatic key repeat.
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await expect(page.locator("#pause")).toHaveAttribute("aria-pressed", "true");
});

test("desktop, guide, and mobile have no serious accessibility violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();

  const reports = [
    {
      surface: "desktop",
      ...(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()),
    },
  ];

  await page.locator(".guide-button").first().click();
  reports.push({
    surface: "guide",
    ...(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()),
  });
  await page.locator(".neighbour-notes summary").click();
  reports.push({
    surface: "neighbours",
    ...(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()),
  });
  await page.keyboard.press("Escape");
  await page.locator("#inspect").click();
  reports.push({
    surface: "patch notebook",
    ...(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()),
  });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  reports.push({
    surface: "mobile",
    ...(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()),
  });
  await page.locator("#inspect").click();
  await page.locator("#patch-sprinkle").click();
  reports.push({
    surface: "mobile patch notebook",
    ...(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()),
  });
  await mkdir("test-results", { recursive: true });
  await writeFile(
    "test-results/accessibility-results.json",
    JSON.stringify(
      reports.map(({ surface, violations }) => ({ surface, violations })),
      null,
      2,
    ),
  );

  for (const report of reports) {
    expect(report.violations, report.surface).toEqual([]);
  }
});

test("small phone and tablet layouts preserve usable controls", async ({ page }) => {
  await page.goto("/");
  await pause(page);

  for (const width of [320, 768, 1024]) {
    // Sequential browser actions share this page and must finish in order.
    // eslint-disable-next-line no-await-in-loop
    await page.setViewportSize({ width, height: 900 });
    // Sequential browser actions share this page and must finish in order.
    // eslint-disable-next-line no-await-in-loop
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    // Sequential browser actions share this page and must finish in order.
    // eslint-disable-next-line no-await-in-loop
    await page.locator("#sprinkle").click();
    // Sequential browser actions share this page and must finish in order.
    // eslint-disable-next-line no-await-in-loop
    await expect(page.locator("#sprinkle")).toBeVisible();
  }

  expect((await snapshot(page)).doses).toBe(3);
});

test("patch notebook allows precise text-only play, explains stress, and restores exact state", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#inspect").click();
  await expect(page.locator("#patch-select option")).toHaveCount(61);
  const before = await snapshot(page);
  await page.waitForTimeout(1200);
  expect(await snapshot(page)).toEqual(before);
  await page.locator("#patch-select").selectOption("30");
  await page.locator("#patch-ingredient").selectOption("herbs");
  await page.locator("#patch-sprinkle").click();
  await page.locator("#patch-ingredient").selectOption("salt");
  await page.locator("#patch-sprinkle").click();
  await page.locator("#patch-sprinkle").click();
  await expect(page.locator("#patch-observation")).toContainText("Roots are wilting");
  const salted = await snapshot(page);
  await page.locator("#patch-ingredient").selectOption("water");
  await page.locator("#patch-sprinkle").click();
  await expect(page.locator("#patch-observation")).toContainText("Roots are growing");
  const comparison = page.getByRole("table", { name: "Last sprinkle" });
  await expect(page.getByRole("heading", { name: "Water on patch 31" })).toBeVisible();
  await expect(comparison.getByRole("row", { name: "Local salt 72% 54%" })).toBeVisible();
  await expect(comparison.getByRole("columnheader", { name: "Now" })).toHaveCount(0);
  await expect(page.locator("#patch-sprinkle")).toBeFocused();
  await page.locator("#patch-undo").click();
  expect(await snapshot(page)).toEqual(salted);
  await expect(page.locator("#patch-observation")).toContainText("Roots are wilting");
  await expect(page.getByRole("heading", { name: "Sea salt on patch 31" })).toBeVisible();
  await expect(comparison.getByRole("row", { name: "Local salt 36% 72%" })).toBeVisible();
  await page.screenshot({
    path: "test-results/patch-notebook.png",
    fullPage: true,
  });
  await page.keyboard.press("Escape");
  await expect(page.locator("#inspect")).toBeFocused();
  await expect(page.locator('[data-ingredient="water"]')).toHaveAttribute("aria-pressed", "true");
});

test("the notebook distinguishes a bowl-wide sprinkle from later weather on a small phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  await add(page, "chili");
  const { tick } = await snapshot(page);
  await expect.poll(async () => (await snapshot(page)).tick).toBeGreaterThan(tick);
  await page.locator("#inspect").click();

  const comparison = page.getByRole("table", { name: "Last sprinkle" });
  await expect(comparison.getByRole("columnheader", { name: "Now" })).toBeVisible();
  await expect(comparison.getByRole("row", { name: /Bowl warmth 26% 47%/ })).toBeVisible();
  expect(
    await page.locator("#patch-dialog").evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.locator("#patch-select").selectOption("12");
  await expect(comparison).toBeHidden();
  await page.locator("#patch-select").selectOption("30");
  await expect(comparison).toBeVisible();
});

test("notebook undo rebuilds patch labels when it restores a different seed", async ({ page }) => {
  await page.goto("/");
  await pause(page);
  const before = await snapshot(page);
  await page.locator("#seed-open").click();
  await page.locator("#seed-input").fill("wild-thyme");
  await page.locator("#seed-form button[type=submit]").click();
  await page.locator("#inspect").click();
  await page.locator("#patch-undo").click();
  expect(await snapshot(page)).toEqual(before);
  expect(await page.locator("#patch-select option").allTextContents()).toEqual(
    before.cells.map((c) => `Patch ${c.id + 1} · ${c.land ? "meadow" : "sea"} (${c.q}, ${c.r})`),
  );
});

test("named sproutling notes match immediate ferry mode and link to a home patch on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await pause(page);
  await add(page, "lemon");
  await add(page, "soda");
  const w = await snapshot(page);
  await page.locator(".guide-button").first().click();
  await page.locator(".neighbour-notes summary").click();
  await expect(page.locator(".resident-note")).toHaveCount(12);
  await expect(page.locator(".resident-note").first()).toContainText("Riding a bubble ferry");
  await page.locator(".resident-note").first().click();
  await expect(page.locator("#guide-dialog")).not.toBeVisible();
  await expect(page.locator("#patch-dialog")).toBeVisible();
  await expect(page.locator("#patch-select")).toHaveValue(String(w.residents[0].cell));
  await expect(page.locator("#patch-residents")).toContainText("Pip");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: "test-results/mobile-notebook.png",
    fullPage: true,
  });
  await page.locator("#patch-ingredient").selectOption("water");
  await page.locator("#patch-sprinkle").click();
  expect((await snapshot(page)).doses).toBe(w.doses + 1);
  await page.screenshot({ path: "test-results/mobile-comparison.png" });
  await expect(page.locator("#patch-sprinkle")).toBeInViewport();
  await page.locator("#patch-undo").click();
  expect(await snapshot(page)).toEqual(w);
  await expect(page.locator("#patch-sprinkle")).toBeVisible();
  expect((await box(page.locator("#patch-sprinkle"))).height).toBeGreaterThanOrEqual(44);
  await page.screenshot({
    path: "test-results/mobile-notebook-actions.png",
    fullPage: true,
  });
});

test("runtime clock advances and the renderer respects its bounded frame budget", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("canvas")).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");

  const first = await page.evaluate(() => ({
    now: performance.now(),
    world: window.spoonworld.snapshot(),
    debug: window.spoonworld.debug(),
  }));

  await expect
    .poll(async () => (await snapshot(page)).tick - first.world.tick)
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.spoonworld.debug())).frames - first.debug.frames,
    )
    .toBeGreaterThan(10);

  const last = await page.evaluate(() => ({
    now: performance.now(),
    world: window.spoonworld.snapshot(),
    debug: window.spoonworld.debug(),
  }));

  const metrics = await cdp.send("Performance.getMetrics");

  const report = {
    browser: page.context().browser()?.version(),
    elapsedMs: last.now - first.now,
    simulationTicks: last.world.tick - first.world.tick,
    renderFrames: last.debug.frames - first.debug.frames,
    budget: last.debug,
    metrics: metrics.metrics.filter((m) =>
      ["JSHeapUsedSize", "JSHeapTotalSize", "Nodes", "TaskDuration"].includes(m.name),
    ),
  };

  await mkdir("test-results", { recursive: true });
  await writeFile("test-results/runtime-budget.json", JSON.stringify(report, null, 2));
  expect(report.simulationTicks).toBeGreaterThanOrEqual(2);
  expect(report.simulationTicks).toBeLessThanOrEqual(Math.ceil(report.elapsedMs / 1000) + 1);
  expect(report.renderFrames).toBeGreaterThan(10);
  expect(report.renderFrames).toBeLessThanOrEqual(Math.ceil((report.elapsedMs / 1000) * 36) + 2);
  expect(report.budget.particles).toBeLessThanOrEqual(48);
});
