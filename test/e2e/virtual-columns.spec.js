// @ts-check
import { test, expect } from "@playwright/test";
import { join } from "path";

test.describe("Virtual columns", () => {
	let errors;

	test.beforeEach(async ({ page }) => {
		errors = [];
		page.on("pageerror", error => errors.push(error.message));

		await page.goto(`file://${join(__dirname, "virtual-columns.html")}`);
		await page.waitForSelector(".tabulator-row");
	});

	const scrollTo = (page, left, top) => page.evaluate(async ({ left, top }) => {
		const holder = document.querySelector(".tabulator-tableholder");

		holder.scrollLeft = left;
		holder.scrollTop = top;
		await new Promise(resolve => setTimeout(resolve, 50));
	}, { left, top });

	const replaceColumns = page => page.evaluate(() => window.testTable.setColumns([
		{ title: "Name", field: "name", width: 150 },
		{ title: "ID", field: "id", width: 100 },
	]));

	const rowText = (page, id) => page.evaluate(id => {
		return Array.from(window.testTable.getRow(id).getElement().querySelectorAll(".tabulator-cell"), cell => cell.textContent);
	}, id);

	for (const [left, top] of [[900, 0], [0, 4000], [900, 4000]]) {
		test(`shows the new columns when they are replaced after a scroll to ${left}, ${top}`, async ({ page }) => {
			await scrollTo(page, left, top);
			await replaceColumns(page);

			expect(await rowText(page, 1)).toEqual(["Name 1", "1"]);

			await scrollTo(page, 0, 4000);

			const id = await page.evaluate(() => window.testTable.getRows("visible")[3].getIndex());

			expect(id).toBeGreaterThan(100);
			expect(await rowText(page, id)).toEqual(["Name " + id, String(id)]);
			expect(errors).toEqual([]);
		});
	}

	for (const top of [0, 4000]) {
		test(`saves an open edit when the columns are replaced at ${top}`, async ({ page }) => {
			await scrollTo(page, 0, top);

			const id = await page.evaluate(() => {
				const row = window.testTable.getRows("visible")[3];

				row.getCell("age").edit();

				return row.getIndex();
			});

			await page.locator(".tabulator-cell.tabulator-editing input").fill("777");
			await replaceColumns(page);

			expect(await page.evaluate(id => window.testTable.getRow(id).getData().age, id)).toBe("777");
			expect(await rowText(page, 1)).toEqual(["Name 1", "1"]);
			await expect(page.locator(".tabulator-editing")).toHaveCount(0);
			expect(errors).toEqual([]);
		});
	}

	test("cancels an open edit that fails validation when the columns are replaced", async ({ page }) => {
		await page.evaluate(() => window.testTable.getRow(4).getCell("age").edit());
		await page.locator(".tabulator-cell.tabulator-editing input").fill("abc");
		await replaceColumns(page);

		expect(await page.evaluate(() => window.testTable.getRow(4).getData().age)).toBe(3);
		expect(await rowText(page, 4)).toEqual(["Name 4", "4"]);
		await expect(page.locator(".tabulator-editing")).toHaveCount(0);
	});
});
