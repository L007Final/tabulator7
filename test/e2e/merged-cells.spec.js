// @ts-check
import { test, expect } from "@playwright/test";
import { join } from "path";

test.describe("Merged cells", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto(`file://${join(__dirname, "merged-cells.html")}`);
		await page.waitForSelector(".tabulator-merged");
	});

	function cell(page, rowIndex, field) {
		return page
			.locator(".tabulator-row")
			.nth(rowIndex)
			.locator(`.tabulator-cell[tabulator-field="${field}"]`);
	}

	test("a row span covers the rows below without changing their height", async ({ page }) => {
		const anchor = await cell(page, 0, "region").boundingBox();
		const first = await page.locator(".tabulator-row").nth(0).boundingBox();
		const second = await page.locator(".tabulator-row").nth(1).boundingBox();

		expect(Math.round(first.height)).toBe(Math.round(second.height));
		expect(anchor.y + anchor.height).toBeCloseTo(second.y + second.height, -1);

		const covered = await cell(page, 1, "region").boundingBox();
		const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest(".tabulator-cell").textContent, {
			x: covered.x + covered.width / 2,
			y: covered.y + covered.height / 2,
		});

		expect(hit).toBe("North");
	});

	test("a column span covers the cells to its right without moving them", async ({ page }) => {
		const anchor = await cell(page, 4, "city").boundingBox();
		const covered = await cell(page, 4, "sales").boundingBox();
		const below = await cell(page, 3, "sales").boundingBox();

		expect(Math.round(covered.x)).toBe(Math.round(below.x));
		expect(Math.round(anchor.x + anchor.width)).toBe(Math.round(covered.x + covered.width));
		await expect(cell(page, 4, "sales")).toHaveCSS("visibility", "hidden");
	});

	test("the active cell outline covers the whole merged cell", async ({ page }) => {
		await cell(page, 0, "region").click();

		const anchor = await cell(page, 0, "region").boundingBox();
		const outline = page.locator(".tabulator-range-cell-active");

		await expect(outline).toBeVisible();

		const box = await outline.boundingBox();

		expect(Math.abs(box.height - anchor.height)).toBeLessThanOrEqual(3);
		expect(Math.abs(box.width - anchor.width)).toBeLessThanOrEqual(3);
	});

	test("merges follow the rows when the table is sorted", async ({ page }) => {
		await page.evaluate(() => window.testTable.setSort("id", "desc"));

		await expect(cell(page, 0, "region")).not.toHaveClass(/tabulator-merged/);
		await expect(cell(page, 1, "region")).toHaveClass(/tabulator-merged(?!-)/);
		await expect(cell(page, 2, "region")).toHaveClass(/tabulator-merged-hidden/);
	});
});
