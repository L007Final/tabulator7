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

	test("hides the cells scrolled behind the frozen title while hovered", async ({ page }) => {
		const title = group(page, 0).locator(".tabulator-group-title");

		await title.hover();

		const before = await title.screenshot();

		await page.locator(".tabulator-tableholder").evaluate((holder) => {
			holder.scrollLeft = 200;
		});
		await expect.poll(async () => (await group(page, 0).locator('.tabulator-cell[tabulator-field="q1"]').boundingBox()).x).toBeLessThan(100);

		expect((await title.screenshot()).equals(before)).toBe(true);
	});

	test("collapses the group from the arrow in the title cell", async ({ page }) => {
		await group(page, 0).locator(".tabulator-group-toggle").click();

		await expect(page.locator(".tabulator-row:not(.tabulator-group)")).toHaveCount(1);
		await expect(group(page, 0).locator('.tabulator-cell[tabulator-field="q1"]')).toHaveText("25");
	});

	test("collapses the group when the arrow click also commits an edit", async ({ page }) => {
		await page.locator('.tabulator-row:not(.tabulator-group) .tabulator-cell[tabulator-field="q1"]').first().click();
		await page.keyboard.press("Control+A");
		await page.keyboard.type("20");
		await group(page, 0).locator(".tabulator-group-toggle").click();

		await expect(page.locator(".tabulator-row:not(.tabulator-group)")).toHaveCount(1);
		await expect(group(page, 0).locator('.tabulator-cell[tabulator-field="q1"]')).toHaveText("35");
	});

	test("updates the totals when Tab commits an edit and opens the next editor", async ({ page }) => {
		await page.locator('.tabulator-row:not(.tabulator-group) .tabulator-cell[tabulator-field="q1"]').first().click();
		await page.keyboard.press("Control+A");
		await page.keyboard.type("20");
		await page.keyboard.press("Tab");

		await expect(page.locator(".tabulator-cell.tabulator-editing")).toHaveCount(1);
		await expect(group(page, 0).locator('.tabulator-cell[tabulator-field="q1"]')).toHaveText("35");
	});

	test("lines the header cells up with the columns after they are replaced", async ({ page }) => {
		await page.evaluate(() => window.testTable.setColumns([
			{ title: "Name", field: "name", width: 120, frozen: true },
			{ title: "Q3", field: "q3", width: 180, groupHeaderCalc: "sum" },
		]));

		const header = group(page, 0).locator(".tabulator-cell");
		const cells = page.locator(".tabulator-row:not(.tabulator-group)").first().locator(".tabulator-cell");

		await expect(header).toHaveCount(2);
		await expect(header.nth(1)).toHaveText("65");
		await expect(header.nth(0)).toHaveClass(/tabulator-frozen/);
		expect((await header.nth(1).boundingBox()).x).toBeCloseTo((await cells.nth(1).boundingBox()).x, 0);
	});
});
