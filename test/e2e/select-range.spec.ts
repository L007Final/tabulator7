import { test, expect } from "@playwright/test";
import { join } from "path";

test.describe("Select range tests", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto(`file://${join(__dirname, "select-range.html")}`);
		await page.waitForSelector(".tabulator-range-overlay");
	});

	test("Pressing `enter` should trigger editing", async ({ page }) => {
		// We should not see any input elements yet
		await expect(page.locator("input")).toBeHidden();

		await page.locator("#test-table").press("Enter");

		await expect(page.locator("input")).toBeVisible();
		await expect(page.locator("input")).toBeFocused();
	});

	test("Clicking an editable cell should keep its editor open", async ({ page }) => {
		const cell = page.locator(".tabulator-row").nth(1).locator('.tabulator-cell[tabulator-field="name"]');

		await cell.click();

		await expect(cell).toHaveClass(/tabulator-editing/);
		await expect(cell.locator("input")).toBeFocused();

		await page.keyboard.type("ert");
		await page.keyboard.press("Enter");

		await expect(cell).toHaveText("Bobert");
	});
});
