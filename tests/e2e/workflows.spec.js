import { expect, test } from "@playwright/test";

test("demo data renders dashboard and product analysis", async ({ page }) => {
  await page.goto("/?demo=1");
  await expect(page.getByRole("heading", { name: "Willow & Thread Studio" })).toBeVisible();
  await expect(page.locator("#main")).toContainText("Net profit");

  await page.locator('#nav a[data-v="products"]').click();
  await expect(page.getByRole("heading", { name: "Product profit" })).toBeVisible();
  await expect(page.locator("#main")).toContainText("Wildflower PDF Embroidery Pattern");
  await expect(page.locator("#main")).toContainText("Break-even price");
});

test("price calculator updates output when the item price changes", async ({ page }) => {
  await page.goto("/?demo=1");
  await page.locator('#nav a[data-v="calculator"]').click();
  await expect(page.locator("#main")).toContainText("Price calculator");

  const output = page.locator("[data-out]");
  await expect(output).toContainText("Break-even price");
  const before = await output.innerText();
  await page.locator('[data-f] input[name="price"]').fill("80");
  await expect(output).not.toHaveText(before);
  await expect(output).toContainText("You keep");
});
