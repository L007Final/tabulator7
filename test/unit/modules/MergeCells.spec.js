import TabulatorFull from "../../../src/js/core/TabulatorFull.js";

// jsdom reports every element as 0x0, which stops rows from rendering, so give
// elements a fixed size while these tests run.
const sizedElement = {configurable: true, get(){ return 20; }};
let originalWidth, originalHeight;

const data = [
	{id: 1, region: "North", city: "Leeds", sales: 10},
	{id: 2, region: "North", city: "York", sales: 20},
	{id: 3, region: "South", city: "Bath", sales: 30},
	{id: 4, region: "South", city: "Exeter", sales: 40},
	{id: 5, region: "West", city: "Bristol", sales: 50},
];

const columns = [
	{title: "ID", field: "id", width: 100},
	{title: "Region", field: "region", width: 100},
	{title: "City", field: "city", width: 100},
	{title: "Sales", field: "sales", width: 100},
];

const buildTable = async (options = {}) => {
	document.body.innerHTML = '<div id="test-table"></div>';

	const table = new TabulatorFull("#test-table", {
		data: data.map(row => ({...row})),
		columns: columns.map(column => ({...column})),
		...options,
	});

	await new Promise(resolve => table.on("tableBuilt", resolve));

	return table;
};

const cellElement = (table, id, field) => table.getRow(id).getCell(field).getElement();

describe("MergeCells module", () => {
	let table;

	beforeAll(() => {
		originalWidth = Object.getOwnPropertyDescriptor(window.HTMLElement.prototype, "offsetWidth");
		originalHeight = Object.getOwnPropertyDescriptor(window.HTMLElement.prototype, "offsetHeight");

		Object.defineProperty(window.HTMLElement.prototype, "offsetWidth", sizedElement);
		Object.defineProperty(window.HTMLElement.prototype, "offsetHeight", sizedElement);
	});

	afterAll(() => {
		if(originalWidth){
			Object.defineProperty(window.HTMLElement.prototype, "offsetWidth", originalWidth);
		}

		if(originalHeight){
			Object.defineProperty(window.HTMLElement.prototype, "offsetHeight", originalHeight);
		}
	});

	afterEach(() => {
		if(table){
			table.destroy();
			table = null;
		}
	});

	test("merges cells from the mergeCells table option", async () => {
		table = await buildTable({
			mergeCells: [{row: 1, column: "city", rowSpan: 2, colSpan: 2}],
		});

		const anchor = cellElement(table, 1, "city");

		expect(anchor.classList.contains("tabulator-merged")).toBe(true);
		expect(anchor.style.width).toBe("200px");
		expect(anchor.style.marginRight).toBe("-100px");
		expect(anchor.style.height).toBe("40px");
		expect(anchor.style.marginBottom).toBe("-20px");

		expect(cellElement(table, 1, "sales").classList.contains("tabulator-merged-hidden")).toBe(true);
		expect(cellElement(table, 2, "city").classList.contains("tabulator-merged-hidden")).toBe(true);
		expect(cellElement(table, 2, "sales").classList.contains("tabulator-merged-hidden")).toBe(true);
		expect(cellElement(table, 3, "city").classList.contains("tabulator-merged-hidden")).toBe(false);

		expect(table.getMergedCells()).toEqual([
			expect.objectContaining({rowSpan: 2, colSpan: 2}),
		]);
		expect(table.getMergedCells()[0].row.getIndex()).toBe(1);
		expect(table.getMergedCells()[0].column.getField()).toBe("city");
	});

	test("merges and unmerges cells through the table and cell functions", async () => {
		table = await buildTable();

		table.mergeCells(3, "region", 3);

		expect(table.getMergedCells().length).toBe(1);
		expect(table.getRow(4).getCell("region").isMerged()).toBe(true);
		expect(cellElement(table, 5, "region").classList.contains("tabulator-merged-hidden")).toBe(true);

		expect(table.getRow(5).getCell("region").unmerge()).toBe(true);

		expect(table.getMergedCells().length).toBe(0);
		expect(cellElement(table, 5, "region").classList.contains("tabulator-merged-hidden")).toBe(false);

		const anchor = cellElement(table, 3, "region");

		expect(anchor.classList.contains("tabulator-merged")).toBe(false);
		expect(anchor.style.height).toBe("20px");
		expect(anchor.style.marginBottom).toBe("");

		table.getRow(1).getCell("id").merge(1, 4);

		expect(cellElement(table, 1, "id").style.width).toBe("400px");

		table.clearMergedCells();

		expect(table.getMergedCells().length).toBe(0);
		expect(cellElement(table, 1, "id").style.width).toBe("100px");
	});

	test("sets aria spans on the first cell of a merge", async () => {
		table = await buildTable({
			mergeCells: [{row: 1, column: "city", rowSpan: 2, colSpan: 2}],
		});

		const anchor = cellElement(table, 1, "city");

		expect(anchor.getAttribute("aria-rowspan")).toBe("2");
		expect(anchor.getAttribute("aria-colspan")).toBe("2");

		table.clearMergedCells();

		expect(anchor.hasAttribute("aria-rowspan")).toBe(false);
		expect(anchor.hasAttribute("aria-colspan")).toBe(false);
	});

	test("covers cells to the left in right to left tables", async () => {
		table = await buildTable({
			textDirection: "rtl",
			mergeCells: [{row: 1, column: "city", colSpan: 2}],
		});

		const anchor = cellElement(table, 1, "city");

		expect(anchor.style.marginLeft).toBe("-100px");
		expect(anchor.style.marginRight).toBe("");
	});

	test("resizes a row span when a row in it changes height", async () => {
		table = await buildTable({
			mergeCells: [{row: 1, column: "city", rowSpan: 2}],
		});

		table.rowManager.findRow(2).setHeight(50);

		await Promise.resolve();

		expect(cellElement(table, 1, "city").style.height).toBe("70px");
	});

	test("unmerges a fixed merge while its first row is filtered out", async () => {
		table = await buildTable({
			mergeCells: [{row: 3, column: "city", rowSpan: 2}],
		});

		table.setFilter("id", "!=", 3);

		expect(table.unmergeCells(3, "city")).toBe(true);

		table.clearFilter();

		expect(table.getMergedCells()).toEqual([]);
	});

	test("does not edit or navigate into covered cells", async () => {
		table = await buildTable({
			columns: columns.map(column => ({...column, editor: "input"})),
			mergeCells: [{row: 1, column: "region", colSpan: 2}],
		});

		table.getRow(1).getCell("city").edit();

		expect(cellElement(table, 1, "city").classList.contains("tabulator-editing")).toBe(false);

		table.getRow(1).getCell("region").edit();
		table.getRow(1).getCell("region").navigateNext();

		expect(cellElement(table, 1, "sales").classList.contains("tabulator-editing")).toBe(true);

		table.getRow(1).getCell("sales").cancelEdit();
	});

	test("ignores merges that overlap an existing merge", async () => {
		const warn = jest.spyOn(console, "warn").mockImplementation(() => {});

		table = await buildTable({
			mergeCells: [
				{row: 1, column: "city", rowSpan: 2},
				{row: 2, column: "region", colSpan: 2},
			],
		});

		expect(table.getMergedCells().length).toBe(1);
		expect(warn).toHaveBeenCalled();

		warn.mockRestore();
	});

	test("auto merges matching values in columns with the mergeCells option", async () => {
		table = await buildTable({
			columns: columns.map(column => column.field === "region" ? {...column, mergeCells: true} : {...column}),
		});

		const merges = table.getMergedCells().map(merge => [merge.row.getIndex(), merge.rowSpan]);

		expect(merges).toEqual([[1, 2], [3, 2]]);
		expect(cellElement(table, 2, "region").classList.contains("tabulator-merged-hidden")).toBe(true);
		expect(cellElement(table, 5, "region").classList.contains("tabulator-merged")).toBe(false);

		table.getRow(4).update({region: "West"});

		expect(table.getMergedCells().map(merge => [merge.row.getIndex(), merge.rowSpan])).toEqual([[1, 2], [4, 2]]);
	});

	test("auto merges using a custom comparison function", async () => {
		table = await buildTable({
			columns: columns.map(column => column.field === "sales" ? {...column, mergeCells: (a, b) => Math.abs(a - b) <= 10} : {...column}),
		});

		expect(table.getMergedCells().map(merge => merge.rowSpan)).toEqual([5]);
	});

	test("refreshes auto merges when a field used by the comparison changes", async () => {
		table = await buildTable({
			columns: columns.map(column => column.field === "region" ? {...column, mergeCells: (a, b, rowA, rowB) => a === b && rowA.sales === rowB.sales} : {...column}),
		});

		table.getRow(2).getCell("sales").setValue(10);

		expect(table.getMergedCells().map(merge => [merge.row.getIndex(), merge.rowSpan])).toEqual([[1, 2]]);

		table.getRow(2).getCell("sales").setValue(25);

		expect(table.getMergedCells()).toEqual([]);
	});

	test("recalculates merges when the display order changes", async () => {
		table = await buildTable({
			mergeCells: [{row: 2, column: "city", rowSpan: 2}],
		});

		expect(cellElement(table, 3, "city").classList.contains("tabulator-merged-hidden")).toBe(true);

		table.setSort("id", "desc");

		expect(cellElement(table, 1, "city").classList.contains("tabulator-merged-hidden")).toBe(true);
		expect(cellElement(table, 3, "city").classList.contains("tabulator-merged-hidden")).toBe(false);

		table.setFilter("id", "!=", 1);

		expect(table.getMergedCells()).toEqual([]);
	});

	test("does not span merges across row groups", async () => {
		table = await buildTable({
			groupBy: "region",
			mergeCells: [{row: 2, column: "city", rowSpan: 3}],
		});

		expect(table.getMergedCells()).toEqual([]);

		table.mergeCells(3, "city", 3);

		expect(table.getMergedCells()[0].rowSpan).toBe(2);
	});

	test("keeps merges defined by row index when the data is replaced", async () => {
		table = await buildTable({
			mergeCells: [{row: 1, column: "city", rowSpan: 2}],
		});

		table.getRow(3).getCell("city").merge(2);

		await table.setData(data.map(row => ({...row})));

		expect(table.getMergedCells().map(merge => merge.row.getIndex())).toEqual([1]);
	});

	test("removes merges for deleted rows", async () => {
		table = await buildTable();

		table.mergeCells(2, "city", 2);
		table.deleteRow(2);

		expect(table.getMergedCells()).toEqual([]);
	});

	test("exports merged cells with colspan and rowspan", async () => {
		table = await buildTable({
			mergeCells: [{row: 1, column: "region", rowSpan: 2, colSpan: 2}],
		});

		const holder = document.createElement("div");

		holder.innerHTML = table.getHtml();

		const rows = holder.querySelectorAll("tbody tr");

		expect(rows[0].children.length).toBe(3);
		expect(rows[0].children[1].colSpan).toBe(2);
		expect(rows[0].children[1].rowSpan).toBe(2);
		expect(rows[1].children.length).toBe(2);
		expect(rows[2].children.length).toBe(4);
	});

	test("leaves exports unmerged when the mergeCells config is false", async () => {
		table = await buildTable({
			mergeCells: [{row: 1, column: "region", rowSpan: 2, colSpan: 2}],
		});

		const holder = document.createElement("div");

		holder.innerHTML = table.getHtml(false, false, {mergeCells: false});

		expect(holder.querySelectorAll("tbody tr")[0].children.length).toBe(4);
	});

	test("recalculates automatic merges after undo and redo of an edit", async () => {
		table = await buildTable({
			history: true,
			columns: columns.map(column => ({...column, mergeCells: column.field === "region"})),
		});

		const spans = () => table.getMergedCells().map(merge => [merge.row.getIndex(), merge.rowSpan]);

		table.getRow(5).getCell("region").setValue("South");
		expect(spans()).toEqual([[1, 2], [3, 3]]);

		table.undo();
		expect(spans()).toEqual([[1, 2], [3, 2]]);
		expect(cellElement(table, 5, "region").classList.contains("tabulator-merged-hidden")).toBe(false);

		table.redo();
		expect(spans()).toEqual([[1, 2], [3, 3]]);
		expect(cellElement(table, 5, "region").classList.contains("tabulator-merged-hidden")).toBe(true);
	});

	test("recalculates automatic merges after undoing a row delete", async () => {
		table = await buildTable({
			history: true,
			columns: columns.map(column => ({...column, mergeCells: column.field === "region"})),
		});

		table.deleteRow(4);
		expect(table.getMergedCells().map(merge => merge.row.getIndex())).toEqual([1]);

		table.undo();
		expect(table.getMergedCells().map(merge => merge.row.getIndex())).toEqual([1, 3]);
	});

	test("does not span rows while columns are collapsed into them", async () => {
		table = await buildTable({
			responsiveLayout: "collapse",
			columns: columns.map(column => ({...column, mergeCells: column.field === "region"})),
			mergeCells: [{row: 1, column: "id", rowSpan: 2}],
		});

		const responsive = table.modules.responsiveLayout;
		const sales = table.columnManager.getColumnByField("sales");

		responsive.columns.filter(column => !column.visible).forEach(column => responsive.showColumn(column));
		expect(table.getMergedCells().length).toBe(3);

		responsive.hideColumn(sales);
		expect(table.getMergedCells()).toEqual([]);

		responsive.showColumn(sales);
		expect(table.getMergedCells().length).toBe(3);
	});
});
