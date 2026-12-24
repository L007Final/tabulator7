import TabulatorFull from "../../../src/js/core/TabulatorFull.js";

const fakeXLSX = {
	utils: {
		book_new: () => ({}),
		sheet_add_aoa: (worksheet, rows) => {
			worksheet.rows = rows;
		},
		encode_range: range => range,
	},
};

const buildTable = async (options = {}) => {
	document.body.innerHTML = '<div id="test-table"></div>';

	const table = new TabulatorFull("#test-table", {
		data: [
			{id: 1, name: "Alice", age: 30},
			{id: 2, name: "Bob", age: 40},
		],
		columns: [
			{title: "ID", field: "id"},
			{title: "Name", field: "name"},
			{title: "Age", field: "age"},
		],
		dependencies: {XLSX: fakeXLSX},
		...options,
	});

	await new Promise(resolve => table.on("tableBuilt", resolve));

	return table;
};

const xlsxSheet = (table) => {
	let sheet;

	table.modules.download.download("xlsx", "", {sheetOnly: true}, "active", (data) => {
		sheet = data;
	});

	return sheet;
};

describe("Export integration", () => {
	let table;

	afterEach(() => {
		if(table){
			table.destroy();
			table = null;
		}
	});

	test("row formatter used for an export does not replace the row element", async () => {
		const formatted = [];

		table = await buildTable({
			rowFormatter: (row) => {
				formatted.push(row.getElement());
			},
		});

		const row = table.getRow(1);
		const rowElement = row.getElement();

		formatted.length = 0;

		table.getHtml();

		expect(formatted.length).toBe(2);
		expect(formatted[0].tagName).toBe("TR");
		expect(row.getElement()).toBe(rowElement);
	});

	test("xlsx sheet range covers only the exported cells", async () => {
		table = await buildTable();

		expect(xlsxSheet(table)["!ref"]).toEqual({s: {c: 0, r: 0}, e: {c: 2, r: 2}});
	});

	test("xlsx sheet range counts grouped headers once", async () => {
		table = await buildTable({
			columns: [
				{title: "ID", field: "id"},
				{title: "Person", columns: [
					{title: "Name", field: "name"},
					{title: "Age", field: "age"},
				]},
			],
		});

		expect(xlsxSheet(table)["!ref"]).toEqual({s: {c: 0, r: 0}, e: {c: 2, r: 3}});
	});

	test("xlsx sheet includes merged cells", async () => {
		table = await buildTable({
			mergeCells: [{row: 1, column: "name", rowSpan: 2, colSpan: 2}],
		});

		expect(xlsxSheet(table)["!merges"]).toEqual([{s: {r: 1, c: 1}, e: {r: 2, c: 2}}]);
	});

	test("exports merges on every page of a paginated table", async () => {
		table = await buildTable({
			data: [
				{id: 1, name: "Alice", age: 30},
				{id: 2, name: "Bob", age: 40},
				{id: 3, name: "Carol", age: 50},
				{id: 4, name: "Dave", age: 60},
			],
			pagination: true,
			paginationSize: 2,
			mergeCells: [{row: 3, column: "name", rowSpan: 2}],
		});

		expect(xlsxSheet(table)["!merges"]).toEqual([{s: {r: 3, c: 1}, e: {r: 4, c: 1}}]);
	});

	test("csv download keeps every value of merged cells", async () => {
		let csv;

		table = await buildTable({
			mergeCells: [{row: 1, column: "name", rowSpan: 2}],
		});

		table.modules.download.download("csv", "", {}, "active", (data) => {
			csv = data;
		});

		expect(csv.split("\n")[2]).toBe('"2","Bob","40"');
	});
});
