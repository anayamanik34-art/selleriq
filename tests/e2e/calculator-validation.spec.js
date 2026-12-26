import { test, expect } from "@playwright/test";

test("price calculator blocks invalid input and recovers", async ({ page }) => {
  await page.goto("/#/calculator");
  const price = page.getByRole("spinbutton", { name: "Item price", exact: true });
  const margin = page.getByRole("spinbutton", { name: "Target profit margin %" });
  const materials = page.getByRole("spinbutton", { name: "Materials per item" });
  await expect(page.getByText("One sale, line by line")).toBeVisible();
  await price.fill("-50");
  await expect(page.getByRole("alert")).toContainText("Enter non-negative numbers");
  await expect(page.getByText("Buyer pays (item + shipping)")).toHaveCount(0);
  await price.fill("35");
  await expect(page.getByText("One sale, line by line")).toBeVisible();
  await materials.fill("");
  await expect(page.getByRole("alert")).toContainText("Enter non-negative numbers");
  await materials.fill("6");
  await margin.fill("101");
  await expect(page.getByRole("alert")).toContainText("target margin from 0 to 100%");
  await margin.fill("100");
  await expect(page.getByText("Not possible", { exact: true })).toBeVisible();
});
