// @ts-check
import { test, expect } from "@playwright/test";
import { join } from "path";

test.describe("Group header columns", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto(`file://${join(__dirname, "group-header-columns.html")}`);
		await page.waitForSelector(".tabulator-group-columns");
	});

	const group = (page, index) => page.locator(".tabulator-group").nth(index);

	test("lines the header cells up with the columns below", async ({ page }) => {
		const header = group(page, 0).locator('.tabulator-cell[tabulator-field="q2"]');
		const cell = page.locator(".tabulator-row:not(.tabulator-group)").first().locator('.tabulator-cell[tabulator-field="q2"]');

		await expect(header).toHaveText("45");

		const headerBox = await header.boundingBox();
		const cellBox = await cell.boundingBox();

		expect(headerBox.x).toBeCloseTo(cellBox.x, 0);
		expect(headerBox.width).toBeCloseTo(cellBox.width, 0);
	});

	test("keeps the title in the frozen column while scrolling sideways", async ({ page }) => {
		const title = group(page, 0).locator(".tabulator-group-title");
		const before = await title.boundingBox();

		await page.locator(".tabulator-tableholder").evaluate((holder) => {
			holder.scrollLeft = 300;
		});

		await expect(title).toHaveClass(/tabulator-frozen/);
		await expect.poll(async () => (await title.boundingBox()).x).toBeCloseTo(before.x, 0);
		expect((await group(page, 0).locator('.tabulator-cell[tabulator-field="q1"]').boundingBox()).x).toBeLessThan(before.x + before.width);
	});

	test("collapses the group from the arrow in the title cell", async ({ page }) => {
		await group(page, 0).locator(".tabulator-group-toggle").click();

		await expect(page.locator(".tabulator-row:not(.tabulator-group)")).toHaveCount(1);
		await expect(group(page, 0).locator('.tabulator-cell[tabulator-field="q1"]')).toHaveText("25");
	});
});
