import TabulatorFull from "../../../src/js/core/TabulatorFull.js";

// jsdom reports every element as 0x0, which stops rows from rendering, so give
// elements a fixed size while these tests run.
const sizedElement = {configurable: true, get(){ return 20; }};
let originalWidth, originalHeight;

const data = [
	{id: 1, region: "North", city: "Leeds", sales: 10, orders: 1},
	{id: 2, region: "North", city: "Leeds", sales: 20, orders: 2},
	{id: 3, region: "North", city: "York", sales: 30, orders: 3},
	{id: 4, region: "South", city: "Bath", sales: 40, orders: 4},
];

const columns = [
	{title: "City", field: "city", width: 120},
	{title: "Region", field: "region", width: 100},
	{title: "Sales", field: "sales", width: 80, groupHeaderCalc: "sum"},
	{title: "Orders", field: "orders", width: 90, groupHeaderCalc: "avg"},
];

const buildTable = async (options = {}, columnDefinitions = columns) => {
	document.body.innerHTML = '<div id="test-table"></div>';

	const table = new TabulatorFull("#test-table", {
		data: data.map(row => ({...row})),
		columns: columnDefinitions.map(column => ({...column})),
		groupBy: "region",
		...options,
	});

	await new Promise(resolve => table.on("tableBuilt", resolve));

	return table;
};

const groupElements = (table) => Array.from(table.element.querySelectorAll(".tabulator-group"));

const headerCells = (groupElement) => Array.from(groupElement.querySelectorAll(".tabulator-cell"));

const headerTexts = (groupElement) => headerCells(groupElement).map(cell => cell.textContent.trim());

describe("Group header columns", () => {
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

	test("keeps the single block group header by default", async () => {
		table = await buildTable();

		const [north] = groupElements(table);

		expect(north.classList.contains("tabulator-group-columns")).toBe(false);
		expect(headerCells(north)).toHaveLength(0);
		expect(north.firstChild.classList.contains("tabulator-group-toggle")).toBe(true);
		expect(north.textContent).toBe("North(3 items)");
	});

	test("splits the group header into one cell per column", async () => {
		table = await buildTable({groupHeaderColumns: true});

		const [north, south] = groupElements(table);
		const cells = headerCells(north);

		expect(north.classList.contains("tabulator-group-columns")).toBe(true);
		expect(cells.map(cell => cell.style.width)).toEqual(["120px", "100px", "80px", "90px"]);
		expect(cells[0].classList.contains("tabulator-group-title")).toBe(true);
		expect(cells[0].firstChild.classList.contains("tabulator-group-toggle")).toBe(true);
		expect(headerTexts(north)).toEqual(["North(3 items)", "", "60", "2"]);
		expect(headerTexts(south)).toEqual(["South(1 item)", "", "40", "4"]);
	});

	test("puts the title in the named column and falls back to the first visible one", async () => {
		table = await buildTable({groupHeaderColumns: "region"});

		expect(headerTexts(groupElements(table)[0])).toEqual(["", "North(3 items)", "60", "2"]);

		table.getColumn("region").hide();
		table.setGroupHeaderColumns("region");

		expect(headerTexts(groupElements(table)[0]).slice(0, 1)).toEqual(["North(3 items)"]);
	});

	test("skips the row header when choosing the title column", async () => {
		table = await buildTable({groupHeaderColumns: true, rowHeader: {formatter: "rownum", width: 40}});

		const cells = headerCells(groupElements(table)[0]);

		expect(cells[0].classList.contains("tabulator-group-title")).toBe(false);
		expect(cells[1].classList.contains("tabulator-group-title")).toBe(true);
		expect(cells[1].textContent).toBe("North(3 items)");
	});

	test("supports custom calculations, params and formatters", async () => {
		table = await buildTable({groupHeaderColumns: true}, [
			{title: "City", field: "city"},
			{title: "Sales", field: "sales", groupHeaderCalc: (values, rows, params) => params.prefix + Math.max(...values), groupHeaderCalcParams: () => ({prefix: "max "})},
			{title: "Orders", field: "orders", groupHeaderCalc: "count", groupHeaderCalcFormatter: (cell) => cell.getValue() + " orders"},
		]);

		expect(headerTexts(groupElements(table)[0])).toEqual(["North(3 items)", "max 30", "3 orders"]);
	});

	test("calculates nested group headers over all descendant rows", async () => {
		table = await buildTable({groupBy: ["region", "city"], groupHeaderColumns: true});

		const [north, leeds, york] = groupElements(table);

		expect(headerTexts(north).slice(2)).toEqual(["60", "2"]);
		expect(headerTexts(leeds)).toEqual(["Leeds(2 items)", "", "30", "1.5"]);
		expect(headerTexts(york).slice(2)).toEqual(["30", "3"]);
		expect(leeds.classList.contains("tabulator-group-level-1")).toBe(true);
	});

	test("updates the totals of every parent group when a value changes", async () => {
		table = await buildTable({groupBy: ["region", "city"], groupHeaderColumns: true});

		table.getRow(1).update({sales: 15});

		const [north, leeds] = groupElements(table);

		expect(headerTexts(north)[2]).toBe("65");
		expect(headerTexts(leeds)[2]).toBe("35");
	});

	test("rebuilds the header cells when a column moves", async () => {
		table = await buildTable({groupHeaderColumns: true});

		table.moveColumn("sales", "city", false);

		expect(headerTexts(groupElements(table)[0])).toEqual(["North(3 items)", "", "", "2"]);
	});

	test("moves the title to the first visible column when its column is hidden", async () => {
		table = await buildTable({groupHeaderColumns: true});

		table.getColumn("city").hide();

		const cells = headerCells(groupElements(table)[0]);

		expect(cells[1].classList.contains("tabulator-group-title")).toBe(true);
		expect(cells[1].querySelector(".tabulator-group-toggle")).not.toBeNull();

		table.getColumn("city").show();

		expect(headerCells(groupElements(table)[0])[0].classList.contains("tabulator-group-title")).toBe(true);
	});

	test("refreshes totals when the group header function returns an empty string", async () => {
		table = await buildTable({groupHeaderColumns: true, groupHeader: () => ""});

		table.getRow(1).update({sales: 15});

		expect(headerTexts(groupElements(table)[0])[2]).toBe("65");
	});

	test("runs onRendered callbacks of header calc formatters", async () => {
		const rendered = [];

		table = await buildTable({groupHeaderColumns: true}, [
			{title: "City", field: "city"},
			{title: "Sales", field: "sales", groupHeaderCalc: "sum", groupHeaderCalcFormatter: (cell, params, onRendered) => {
				onRendered(() => rendered.push(cell.getValue()));
				return cell.getValue();
			}},
		]);

		expect(rendered).toEqual([60, 40]);

		table.getRow(4).update({sales: 45});

		expect(rendered).toEqual([60, 40, 45]);
	});

	test("lays out frozen header cells without the column calcs module", async () => {
		table = await buildTable({groupHeaderColumns: true}, [
			{title: "City", field: "city", width: 120, frozen: true},
			{title: "Region", field: "region", width: 100, frozen: true},
			{title: "Sales", field: "sales", width: 80, groupHeaderCalc: "sum"},
		]);

		delete table.modules.columnCalcs;

		table.getColumn("city").setWidth(150);

		expect(headerCells(groupElements(table)[0])[1].style.left).toBe("150px");
	});

	test("keeps single block headers with virtual horizontal rendering", async () => {
		const warn = jest.spyOn(console, "warn").mockImplementation(() => {});

		table = await buildTable({groupHeaderColumns: true, renderHorizontal: "virtual"});

		const [north] = groupElements(table);

		expect(north.classList.contains("tabulator-group-columns")).toBe(false);
		expect(headerCells(north)).toHaveLength(0);
		expect(warn).toHaveBeenCalledWith(expect.stringContaining("renderHorizontal"));

		warn.mockRestore();
	});

	test("removes the header cells of a group whose last row is deleted", async () => {
		table = await buildTable({groupHeaderColumns: true});

		const sales = table.getColumn("sales")._column;
		const before = sales.cells.length;

		table.getRow(4).delete();

		expect(sales.cells).toHaveLength(before - 2);
	});

	test("switches between modes at run time without leaving cells behind", async () => {
		table = await buildTable();

		const sales = table.getColumn("sales")._column;
		const dataCells = sales.cells.length;

		table.setGroupHeaderColumns(true);

		expect(headerCells(groupElements(table)[0])).toHaveLength(4);
		expect(sales.cells).toHaveLength(dataCells + 2);

		table.setGroupHeaderColumns(true);

		expect(sales.cells).toHaveLength(dataCells + 2);

		table.setGroupHeaderColumns(false);

		const [north] = groupElements(table);

		expect(north.classList.contains("tabulator-group-columns")).toBe(false);
		expect(headerCells(north)).toHaveLength(0);
		expect(north.textContent).toBe("North(3 items)");
		expect(sales.cells).toHaveLength(dataCells);
	});
});
