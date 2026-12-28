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

	test.describe("taller than the rendered rows", () => {
		test.beforeEach(async ({ page }) => {
			await page.evaluate(async () => {
				await window.testTable.setData(Array.from({ length: 400 }, (_, i) => ({ id: i + 1, region: i < 300 ? "North" : "South", city: "City " + i, sales: i })));
			});
		});

		const scrollTo = (page, top) => page.evaluate((top) => {
			document.querySelector(".tabulator-tableholder").scrollTop = top;
		}, top);

		const contentAt = (page, y) => page.evaluate((y) => {
			const holder = document.querySelector(".tabulator-tableholder").getBoundingClientRect();
			const element = document.elementFromPoint(holder.left + 150, holder.top + y).closest(".tabulator-cell");

			if (!element) {
				return null;
			}

			const range = document.createRange();

			range.selectNodeContents(element);

			const text = range.getBoundingClientRect();

			return { text: element.textContent, inView: text.top >= holder.top && text.bottom <= holder.bottom };
		}, y);

		for (const top of [500, 3000, 6000]) {
			test(`shows its value when scrolled to ${top}`, async ({ page }) => {
				await scrollTo(page, top);

				await expect.poll(() => contentAt(page, 10)).toEqual({ text: "North", inView: true });
				await expect.poll(() => contentAt(page, 200)).toEqual({ text: "North", inView: true });
			});
		}

		test("keeps its first row in the table until it is scrolled back to the top", async ({ page }) => {
			await scrollTo(page, 3000);
			await expect(page.locator(".tabulator-merged-pinned-rows .tabulator-row")).toHaveCount(1);

			await scrollTo(page, 0);
			await expect(page.locator(".tabulator-merged-pinned-rows")).toHaveCount(0);
			await expect(cell(page, 0, "region")).toHaveText("North");
		});

		test("can be selected and left with the keyboard while its first row is scrolled out", async ({ page }) => {
			await scrollTo(page, 3000);
			await expect.poll(() => contentAt(page, 200)).toEqual({ text: "North", inView: true });

			const holder = await page.locator(".tabulator-tableholder").boundingBox();
			const selected = () => page.evaluate(() => window.testTable.getRanges()[0].getCells().flat().map(cell => [cell.getRow().getIndex(), cell.getField()]));

			await page.mouse.click(holder.x + 150, holder.y + 200);
			expect((await selected())[0]).toEqual([1, "region"]);

			await page.keyboard.press("ArrowRight");
			expect(await selected()).toEqual([[1, "city"]]);
			await expect(cell(page, 0, "city")).toBeInViewport();
		});

		test("ends a shorter merge from the same row without adding scroll height", async ({ page }) => {
			await page.evaluate(() => window.testTable.mergeCells(1, "id", 150));

			for (let top = 0; top <= 6800; top += 400) {
				await scrollTo(page, top);
				await page.waitForTimeout(20);
			}

			await expect(page.locator(".tabulator-merged-pinned-rows .tabulator-row")).toHaveCount(1);

			const overflow = await page.evaluate(() => {
				return document.querySelector(".tabulator-tableholder").scrollHeight - document.querySelector(".tabulator-table").offsetHeight;
			});

			expect(overflow).toBeLessThanOrEqual(20);
		});

		for (const renderHorizontal of ["basic", "virtual"]) {
			test(`can be destroyed in the middle of a scroll with ${renderHorizontal} columns`, async ({ page }) => {
				const errors = [];

				page.on("pageerror", error => errors.push(error.message));

				await page.evaluate(async (renderHorizontal) => {
					const holder = () => document.querySelector(".tabulator-tableholder");

					window.testTable.destroy();
					window.testTable = new Tabulator("#test-table", {
						renderHorizontal,
						data: Array.from({ length: 400 }, (_, i) => ({ id: i + 1, region: "North" })),
						columns: [
							{ title: "Region", field: "region", width: 100, mergeCells: true },
							...Array.from({ length: 40 }, (_, i) => ({ title: "C" + i, field: "c" + i, width: 90 })),
						],
					});

					await new Promise(resolve => window.testTable.on("tableBuilt", resolve));
					holder().scrollTop = 3000;
				}, renderHorizontal);

				await expect(page.locator(".tabulator-merged-pinned-rows .tabulator-row")).toHaveCount(1);

				await page.evaluate(async () => {
					const holder = document.querySelector(".tabulator-tableholder");
					const scrolled = new Promise(resolve => holder.addEventListener("scroll", resolve));

					holder.scrollTop = 6000;
					holder.scrollLeft = 900;
					window.testTable.destroy();
					await scrolled;
				});

				expect(errors).toEqual([]);
				await expect(page.locator("#test-table")).toBeEmpty();
			});
		}

		test("lays merges out again when the columns are replaced after a scroll", async ({ page }) => {
			await scrollTo(page, 3000);
			await expect(page.locator(".tabulator-merged-pinned-rows .tabulator-row")).toHaveCount(1);

			await page.evaluate(() => window.testTable.setColumns([
				{ title: "City", field: "city", width: 100 },
				{ title: "Region", field: "region", width: 120, mergeCells: true },
			]));

			await expect(page.locator(".tabulator-merged-pinned-rows")).toHaveCount(0);
			await expect(cell(page, 0, "region")).toHaveClass(/tabulator-merged(?!-)/);

			await scrollTo(page, 3000);
			await expect.poll(() => contentAt(page, 200)).toEqual({ text: "North", inView: true });
		});

		test("keeps an open edit when the columns are replaced after a scroll", async ({ page }) => {
			const errors = [];

			page.on("pageerror", error => errors.push(error.message));

			await page.evaluate(() => window.testTable.updateColumnDefinition("sales", { editor: "input" }));
			await scrollTo(page, 3000);
			await expect(page.locator(".tabulator-merged-pinned-rows .tabulator-row")).toHaveCount(1);

			const id = await page.evaluate(() => {
				const editing = window.testTable.getRows("visible").filter(row => row.getIndex() !== 1)[5].getCell("sales");

				editing.edit();
				editing.getElement().querySelector("input").value = "777";
				window.testTable.setColumns([
					{ title: "Sales", field: "sales", width: 100 },
					{ title: "Region", field: "region", width: 120, mergeCells: true },
				]);

				return editing.getRow().getIndex();
			});

			expect(errors).toEqual([]);
			expect(await page.evaluate(id => window.testTable.getRow(id).getData().sales, id)).toBe("777");
			await expect(cell(page, 0, "region")).toHaveClass(/tabulator-merged(?!-)/);
		});
	});

	test.describe("over rows of different heights", () => {
		test.beforeEach(async ({ page }) => {
			await page.evaluate(() => {
				window.testTable.destroy();
				window.testTable = new Tabulator("#test-table", {
					height: 300,
					data: Array.from({ length: 90 }, (_, i) => ({
						id: i + 1,
						region: "Region " + Math.floor(i / 3),
						note: "Call before delivery. ".repeat(5 - (i % 3) * 2),
					})),
					columns: [
						{ title: "ID", field: "id", width: 60 },
						{ title: "Region", field: "region", width: 120, mergeCells: true },
						{ title: "Note", field: "note", width: 160, formatter: "textarea" },
					],
				});
			});
			await page.waitForSelector(".tabulator-merged");
		});

		for (const step of [16, 410]) {
			test(`keeps every value in its own rows when scrolled by ${step}`, async ({ page }) => {
				const wrong = await page.evaluate(async (step) => {
					const holder = document.querySelector(".tabulator-tableholder");
					const wrong = [];

					for (let top = 0; top < 4000; top += step) {
						holder.scrollTop = top;
						await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));

						const view = holder.getBoundingClientRect();

						window.testTable.getRows("visible").forEach((row) => {
							const box = row.getElement().getBoundingClientRect();
							const from = Math.max(box.top, view.top);
							const to = Math.min(box.bottom, view.top + holder.clientHeight);

							if (row.getElement().closest(".tabulator-merged-pinned-rows") || to - from < 10) {
								return;
							}

							[from + 3, to - 3].forEach((y) => {
								const cell = document.elementFromPoint(view.left + 100, y).closest(".tabulator-cell");
								const range = document.createRange();

								range.selectNodeContents(cell || holder);

								const text = range.getBoundingClientRect();

								if (cell?.textContent !== row.getData().region || (to - from >= 24 && (text.top < view.top || text.bottom > view.bottom))) {
									wrong.push([top, row.getIndex(), cell?.textContent]);
								}
							});
						});
					}

					return wrong;
				}, step);

				expect(wrong).toEqual([]);
			});
		}
	});
});
