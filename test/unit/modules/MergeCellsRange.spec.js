import TabulatorFull from "../../../src/js/core/TabulatorFull.js";

// jsdom reports every element as 0x0, which stops rows from rendering, so give
// elements a fixed size while these tests run.
const sizedElement = {configurable: true, get(){ return 20; }};
let originalWidth, originalHeight;

const buildTable = async (options = {}) => {
	document.body.innerHTML = '<div id="test-table"></div>';

	const table = new TabulatorFull("#test-table", {
		data: [
			{id: 1, region: "North", city: "Leeds", sales: 10},
			{id: 2, region: "North", city: "York", sales: 20},
			{id: 3, region: "South", city: "Bath", sales: 30},
			{id: 4, region: "South", city: "Exeter", sales: 40},
		],
		columns: [
			{title: "ID", field: "id", width: 100},
			{title: "Region", field: "region", width: 100},
			{title: "City", field: "city", width: 100},
			{title: "Sales", field: "sales", width: 100},
		],
		selectableRows: false,
		selectableRange: 1,
		mergeCells: [{row: 1, column: "city", rowSpan: 2, colSpan: 2}],
		...options,
	});

	await new Promise(resolve => table.on("tableBuilt", resolve));

	return table;
};

const addRange = async (table, start, end) => {
	const range = table.addRange(start, end);

	await new Promise(resolve => setTimeout(resolve));

	return range.getComponent();
};

const rangeIds = range => range.getRows().map(row => row.getIndex());
const rangeFields = range => range.getColumns().map(column => column.getField());

describe("MergeCells with range selection", () => {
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

	test("selecting a covered cell selects the whole merge", async () => {
		table = await buildTable();

		const range = await addRange(table, table.getRow(2).getCell("sales"));

		expect(rangeIds(range)).toEqual([1, 2]);
		expect(rangeFields(range)).toEqual(["city", "sales"]);
	});

	test("a range that touches part of a merge grows to include all of it", async () => {
		table = await buildTable();

		const range = await addRange(table, table.getRow(2).getCell("region"), table.getRow(2).getCell("city"));

		expect(rangeIds(range)).toEqual([1, 2]);
		expect(rangeFields(range)).toEqual(["region", "city", "sales"]);
	});

	test("a merged cell selected alone is styled as a single cell", async () => {
		table = await buildTable();

		await addRange(table, table.getRow(1).getCell("city"));

		const anchor = table.getRow(1).getCell("city").getElement();

		expect(anchor.classList.contains("tabulator-range-only-cell-selected")).toBe(true);
	});

	test("the active cell outline covers every row of the merge", async () => {
		table = await buildTable();

		await addRange(table, table.getRow(1).getCell("city"));

		table.getRows().forEach((row, i) => {
			Object.defineProperty(row.getElement(), "offsetTop", {configurable: true, get: () => i * 20});
		});

		table.modules.selectRange.layoutRanges();

		expect(table.element.querySelector(".tabulator-range-cell-active").style.height).toBe("40px");
	});

	test("arrow keys step over the rows and columns of a merge", async () => {
		table = await buildTable();

		const selectRange = table.modules.selectRange;

		await addRange(table, table.getRow(1).getCell("city"));

		selectRange.navigate(false, false, "down");

		expect(selectRange.activeRange.start.row).toBe(2);
		expect(rangeIds(selectRange.activeRange.getComponent())).toEqual([3]);

		selectRange.navigate(false, false, "up");

		expect(rangeIds(selectRange.activeRange.getComponent())).toEqual([1, 2]);

		selectRange.navigate(false, false, "left");

		expect(rangeFields(selectRange.activeRange.getComponent())).toEqual(["region"]);

		selectRange.navigate(false, false, "right");
		selectRange.navigate(false, false, "right");

		expect(rangeFields(selectRange.activeRange.getComponent())).toEqual(["city", "sales"]);
	});

	test("copying a merged range keeps the merge in the html and blanks covered cells in the text", async () => {
		table = await buildTable({clipboard: true, clipboardCopyRowRange: "range"});

		await addRange(table, table.getRow(1).getCell("region"), table.getRow(2).getCell("city"));

		const list = table.modules.export.generateExportList(table.options.clipboardCopyConfig, false, "range", "clipboard");
		const body = list.filter(row => row.type === "row");

		expect(body[0].columns[1].width).toBe(2);
		expect(body[0].columns[1].height).toBe(2);
		expect(table.modules.clipboard.generatePlainContent(body)).toBe("North\tLeeds\t\nNorth\t\t");
	});
});
