import TabulatorFull from "../../../src/js/core/TabulatorFull.js";

describe("RowManager", () => {
	let table;

	beforeEach(async () => {
		document.body.innerHTML = '<div id="test-table"></div>';

		table = new TabulatorFull("#test-table", {
			data: [
				{id: 1, group: "A"},
				{id: 2, group: "B"},
			],
			columns: [
				{title: "ID", field: "id"},
				{title: "Group", field: "group"},
			],
			groupBy: "group",
		});

		await new Promise(resolve => table.on("tableBuilt", resolve));
	});

	afterEach(() => {
		table.destroy();
	});

	test("nextDisplayRow returns group headers unless rowOnly is set", () => {
		const row = table.rowManager.findRow(1);

		expect(table.rowManager.nextDisplayRow(row, false).type).toBe("group");
		expect(table.rowManager.nextDisplayRow(row, true)).toBe(table.rowManager.findRow(2));
	});
});
