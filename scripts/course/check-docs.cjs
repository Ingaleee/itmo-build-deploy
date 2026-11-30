const assert = require("node:assert/strict");
const { chromium } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const fs = require("node:fs/promises");
const base = process.env.COURSE_DOCS_URL || "http://127.0.0.1:3475/docs/engineering/";
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1100 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const badResponses = [];
    page.on("response", (response) => {
      if (response.status() >= 400)
        badResponses.push({ url: response.url(), status: response.status() });
    });
    await page.goto(base);
    const checks = [];
    const links = page.locator(".nav-link");
    assert.equal(await links.count(), 9);
    for (let index = 0; index < 9; index++) {
      await links.nth(index).click();
      assert.equal(await page.locator(".section.active").count(), 1);
      assert.ok(await page.locator(".section.active h1").isVisible());
    }
    checks.push("Nine sections navigate and expose a single active heading");
    await page.locator("#search").fill("идентичность");
    assert.ok((await page.locator(".search-result").count()) > 0);
    await page.locator(".search-result").first().click();
    assert.equal(await page.locator("#search").inputValue(), "");
    checks.push("Full handbook search opens results and resets correctly");
    await page.goto(base + "#architecture");
    await page.getByRole("button", { name: "Rails API: подробнее", exact: true }).click();
    assert.ok(await page.locator("#detail").isVisible());
    assert.match(await page.locator("#detail-body").innerText(), /авторизац/);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Поставка", exact: true }).click();
    assert.ok(
      await page.getByRole("button", { name: "Registry: подробнее", exact: true }).isVisible(),
    );
    await page.getByRole("button", { name: "Кластер", exact: true }).click();
    const vm = page.getByRole("button", { name: "VM1 / K3s server: подробнее", exact: true });
    await vm.focus();
    await page.keyboard.press("Enter");
    assert.match(await page.locator("#detail-body").innerText(), /3464/);
    await page.keyboard.press("Escape");
    checks.push("Three architecture maps support pointer and keyboard component details");
    await page.evaluate(() => {
      document.activeElement?.blur();
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    await page.waitForFunction(() => window.scrollY === 0);
    await page.screenshot({ path: "docs/engineering/architecture-preview.png", fullPage: true });
    await page.goto(base + "#delivery");
    await page
      .getByRole("button", {
        name: "Копировать: Проверить исходники и инфраструктурные файлы",
        exact: true,
      })
      .click();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      "node scripts/course/verify.mjs --infrastructure",
    );
    checks.push("Commands copy their exact source to clipboard");
    await page.goto(base + "#evidence");
    await page.getByRole("button", { name: "Две ВМ", exact: true }).click();
    const visible = page.locator(".evidence-item:visible");
    assert.ok((await visible.count()) >= 6);
    assert.ok(
      (await visible.evaluateAll((items) => items.map((item) => item.dataset.group))).every(
        (group) => group === "cluster",
      ),
    );
    await visible.first().getByRole("button").click();
    assert.match(await page.locator("#detail-body").innerText(), /checked_at/);
    await page.keyboard.press("Escape");
    checks.push("Evidence filters hide other groups and expose the original recorded JSON");
    await page.goto(base + "#decisions");
    await page.locator("summary").first().click();
    assert.ok((await page.locator("details").first().getAttribute("open")) !== null);
    checks.push("Architecture decisions disclose reasoning and consequences");
    await page.goto(base + "#gallery");
    await page.locator(".figure button").first().click();
    assert.ok(
      await page
        .locator("#detail-body img")
        .evaluate((image) => image.complete && image.naturalWidth > 0),
    );
    await page.keyboard.press("Escape");
    checks.push("Gallery opens full-resolution images");
    for (const id of ["overview", "architecture", "evidence"]) {
      await page.goto(base + "#" + id);
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      assert.deepEqual(
        result.violations.map((item) => ({
          id: item.id,
          nodes: item.nodes.map((node) => node.target),
        })),
        [],
        "Accessibility violations: " + id,
      );
    }
    checks.push(
      "WCAG A/AA automated accessibility checks pass on overview, architecture and evidence",
    );
    await page.goto(base + "#overview");
    await page.screenshot({ path: "docs/engineering/overview-preview.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Открыть навигацию" }).click();
    await page.locator('.nav-link[href="#operations"]').click();
    assert.equal(await page.locator("#menu").getAttribute("aria-expanded"), "false");
    await page.waitForFunction(
      () => document.querySelector(".sidebar").getBoundingClientRect().right <= 1,
    );
    assert.ok(await page.locator("#operations h1").isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: "docs/engineering/mobile-preview.png", fullPage: true });
    checks.push("390px mobile navigation closes on selection without page overflow");
    const offline = base.startsWith("file:");
    if (!offline) {
      for (const route of [
        "/.env.course",
        "/.cache/course/gitlab/project-token",
        "/docs/engineering/..%2f..%2f.cache/course/gitlab/project-token",
      ]) {
        assert.equal((await page.request.get(new URL(route, base).href)).status(), 404);
      }
      checks.push("Documentation server refuses runtime credentials and traversal paths");
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(badResponses, []);
    const { evidence } = await import("./common.mjs");
    await evidence("documentation-ui", {
      environment: offline
        ? "Fresh headless Edge; offline file URL"
        : "Fresh headless Edge; loopback static documentation server",
      checks,
      not_checked: offline ? ["HTTP server access control (file mode has no HTTP server)"] : [],
      network_dependencies: "None: styles, scripts, handbook and images are local",
      screenshots: [
        "docs/engineering/overview-preview.png",
        "docs/engineering/architecture-preview.png",
        "docs/engineering/mobile-preview.png",
      ],
      scope:
        "Documentation navigation, search, diagram interaction, exact command copy, evidence filtering, gallery, accessibility and mobile layout. Does not establish live application or cluster readiness.",
    });
    console.log(
      JSON.stringify({
        passed: checks.length,
        console_errors: errors.length,
        broken_assets: badResponses.length,
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
