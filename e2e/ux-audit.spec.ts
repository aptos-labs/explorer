import {expect, test} from "@playwright/test";

const VIEWPORTS = [
  {name: "desktop", width: 1440, height: 900},
  {name: "mobile", width: 375, height: 812},
] as const;

const CORE_ROUTES = [
  "/",
  "/transactions",
  "/blocks",
  "/coins",
  "/validators",
  "/settings",
  "/guide",
] as const;

test.describe("UX & Aptos brand guideline checks", () => {
  test("skip-to-content moves focus into main landmark", async ({page}) => {
    await page.goto("/");
    const skipLink = page.getByRole("link", {name: /skip to/i});
    await skipLink.focus();
    await expect(skipLink).toBeFocused();
    await skipLink.click();

    const mainTabIndex = await page
      .locator("#main-content")
      .getAttribute("tabindex");
    expect(mainTabIndex).toBe("-1");
  });

  test("desktop nav uses semantic links without nested buttons and marks active route", async ({
    page,
  }) => {
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto("/blocks");

    const nav = page.getByRole("navigation", {name: "Main navigation"});
    await expect(nav.locator("a button")).toHaveCount(0);

    const activeLink = nav.getByRole("link", {name: "Blocks"});
    await expect(activeLink).toHaveAttribute("aria-current", "page");
  });

  test("mobile overflow menu marks active route with aria-current", async ({
    page,
  }) => {
    await page.setViewportSize({width: 375, height: 812});
    await page.goto("/blocks");

    await page.getByRole("button", {name: "Navigation menu"}).click();
    const activeItem = page.getByRole("menuitem", {name: "Blocks"});
    await expect(activeItem).toBeVisible();
    await expect(activeItem).toHaveAttribute("aria-current", "page");
  });

  test("search shortcut (/) focuses search and clear button resets query", async ({
    page,
  }) => {
    await page.goto("/");
    const input = page.getByPlaceholder(/search/i);
    await expect(input).toBeVisible();

    await page.keyboard.press("/");
    await expect(input).toBeFocused();

    await input.fill("0x1");
    const clearBtn = page.getByRole("button", {name: "Clear search"});
    await expect(clearBtn).toBeVisible();

    await clearBtn.click();
    await expect(input).toHaveValue("");
    await expect(input).toBeFocused();
  });

  test("subpage search keeps input on blur and focuses via / shortcut", async ({
    page,
  }) => {
    await page.goto("/settings");
    const input = page.getByPlaceholder(/search/i);
    await expect(input).toBeVisible();

    await page.keyboard.press("/");
    await expect(input).toBeFocused();

    await input.fill("aptos");
    await page.locator("h1").first().click();
    await expect(input).toHaveValue("aptos");
  });

  test("Aptos brand typography tokens apply on body and display headings", async ({
    page,
  }) => {
    await page.goto("/");
    const fonts = await page.evaluate(() => {
      const bodyFont = getComputedStyle(document.body).fontFamily;
      const h1 = document.querySelector("h1");
      const h1Font = h1 ? getComputedStyle(h1).fontFamily : "";
      return {bodyFont, h1Font};
    });

    expect(fonts.bodyFont).toContain("IBM Plex Sans");
    expect(fonts.h1Font).toContain("IBM Plex Serif");
  });

  test("footer social links meet 44px touch targets and have accessible labels", async ({
    page,
  }) => {
    await page.setViewportSize({width: 375, height: 812});
    await page.goto("/");

    const footer = page.locator("footer");
    const githubLink = footer.getByRole("link", {name: "GitHub"});
    await expect(githubLink).toBeVisible();
    const box = await githubLink.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });

  test("dark-mode sticky header border does not serialize invalid CSS", async ({
    page,
  }) => {
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto("/guide");
    await page.evaluate(() => window.scrollTo(0, 400));

    const headerBorder = await page.evaluate(() => {
      const header = document.querySelector("header");
      return header
        ? getComputedStyle(header, "::before").borderBottomColor
        : "";
    });
    expect(headerBorder).not.toContain("object");
  });

  test("home page renders live network stats strip and recent search chips", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "aptos-explorer-recent-searches",
        JSON.stringify([
          {label: "Account 0x1", to: "/account/0x1", network: "mainnet"},
        ]),
      );
    });
    await page.goto("/");

    const main = page.locator("#main-content");
    await expect(
      main.getByRole("link", {name: /Transactions/i}).first(),
    ).toBeVisible();
    await expect(main.getByRole("link", {name: /TPS/i})).toBeVisible();
    await expect(main.getByRole("link", {name: /Block Height/i})).toBeVisible();
    await expect(
      main.getByRole("link", {name: /Active Validators/i}),
    ).toBeVisible();

    const chip = main.getByRole("button", {name: "Account 0x1"});
    await expect(chip).toBeVisible();
  });

  test("validators page collapses mobile map by default to keep list reachable", async ({
    page,
  }) => {
    await page.setViewportSize({width: 375, height: 812});
    await page.goto("/validators");

    const showMapButton = page.getByRole("button", {name: "Show"});
    await expect(showMapButton).toBeVisible();
    await expect(showMapButton).toHaveAttribute("aria-expanded", "false");
  });

  test("RTL Arabic sets dir=rtl and renders without horizontal overflow on desktop and mobile", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("aptos-explorer-locale", "ar");
    });

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      for (const route of ["/", "/settings"] as const) {
        await page.goto(route, {waitUntil: "domcontentloaded"});
        await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
        await expect(page.locator("html")).toHaveAttribute("lang", "ar");
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow).toBeLessThanOrEqual(1);
      }
    }
  });

  test("settings API key reveal toggle only reveals the selected network field", async ({
    page,
  }) => {
    await page.goto("/settings", {waitUntil: "domcontentloaded"});
    const mainnetInput = page.getByLabel("Mainnet API key");
    const testnetInput = page.getByLabel("Testnet API key");
    await expect(mainnetInput).toHaveAttribute("type", "password");
    await expect(testnetInput).toHaveAttribute("type", "password");

    await page
      .getByRole("button", {name: /Show API keys/i})
      .first()
      .click();
    await expect(mainnetInput).toHaveAttribute("type", "text");
    await expect(testnetInput).toHaveAttribute("type", "password");
  });

  test("visible buttons on code viewer and core pages have accessible names", async ({
    page,
  }) => {
    await page.setViewportSize({width: 1440, height: 900});
    for (const route of [
      "/",
      "/analytics",
      "/account/0x1/modules/code",
    ] as const) {
      await page.goto(route, {waitUntil: "domcontentloaded"});
      await page.waitForTimeout(1000);
      const unlabeledCount = await page.evaluate(() => {
        return Array.from(document.querySelectorAll("button")).filter((btn) => {
          const text = btn.textContent?.trim();
          const aria =
            btn.getAttribute("aria-label") ||
            btn.getAttribute("aria-labelledby") ||
            btn.getAttribute("title");
          const rect = btn.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && !text && !aria;
        }).length;
      });
      expect(unlabeledCount, `unlabeled buttons on ${route}`).toBe(0);
    }
  });

  for (const viewport of VIEWPORTS) {
    for (const route of CORE_ROUTES) {
      test(`no horizontal overflow on ${route} (${viewport.name})`, async ({
        page,
      }) => {
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        await page.goto(route, {waitUntil: "domcontentloaded"});

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow).toBeLessThanOrEqual(1);
      });
    }
  }
});
