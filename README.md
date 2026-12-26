tabulator7
================================
tabulator7 is a fork of [Tabulator](https://github.com/tabulator-tables/tabulator) 6.7.1, the interactive table library by Oli Folkerd and its contributors. It keeps the Tabulator API and adds merged cells, group headers split into columns and a set of bug fixes.

Tabulator is released under the MIT license, and so is this fork. The original copyright notice is kept in [LICENSE](LICENSE).


Differences from Tabulator
================================

### Merged cells
A new `mergeCells` module joins cells across rows, columns or both.

Merge adjacent cells that hold the same value in a column:
```js
var table = new Tabulator("#example-table", {
	data:tableData,
	columns:[
		{title:"Region", field:"region", mergeCells:true},
		{title:"Status", field:"status", mergeCells:function(a, b, rowDataA, rowDataB){
			return a === b && rowDataA.team === rowDataB.team;
		}},
		{title:"City", field:"city"},
	],
});
```

Set fixed merges by row and column field. `row` is the value of the row's index field (`id` by default), not its position in the table:
```js
var table = new Tabulator("#example-table", {
	data:tableData,
	columns:columns,
	mergeCells:[
		{row:1, column:"city", colSpan:3},
		{row:4, column:"q1", rowSpan:2, colSpan:2},
	],
});
```

Change merges at run time, once the table is built:
```js
table.on("tableBuilt", function(){
	table.mergeCells(2, "q2", 1, 2);
	table.unmergeCells(2, "q2");
	table.getMergedCells();
	table.clearMergedCells();

	var cell = table.getRow(3).getCell("city");

	cell.merge(2, 1);
	cell.isMerged();
	cell.unmerge();
});
```

Merges are recalculated after sorting, filtering and data changes, and they stop at group headers. Covered cells cannot be edited. While `responsiveLayout:"collapse"` has columns collapsed, cells do not span rows, since the collapsed values are listed inside each row. Range selection, keyboard navigation, copy and the fill handle treat a merge as one block. Exports compute merges over the rows they include: xlsx, pdf and html downloads use the active rows of every local page by default, while print uses the visible rows unless `printRowRange` is set to `"active"`. Remote pages that are not loaded are not included. Csv and json downloads leave merges out.

See `examples/12-merged-cells.html` for a working page.

### Group header columns
Group headers can be split into cells that line up with the columns, so each column shows a value for the group on the header row itself. The default single block header is unchanged; set `groupHeaderColumns` to turn the split header on.

```js
var table = new Tabulator("#example-table", {
	data:tableData,
	groupBy:"region",
	groupHeaderColumns:true,
	columns:[
		{title:"Name", field:"name"},
		{title:"Sales", field:"sales", groupHeaderCalc:"sum"},
		{title:"Orders", field:"orders", groupHeaderCalc:"avg", groupHeaderCalcParams:{precision:1}},
	],
});
```

`groupHeaderColumns:true` puts the group title, toggle arrow and row count in the first visible column. Pass a field name, such as `groupHeaderColumns:"name"`, to use another column. The other columns show the result of their `groupHeaderCalc`, which takes the same built in calculations as `topCalc` (`sum`, `avg`, `min`, `max`, `count`, `concat`, `unique`) or a function `(values, data, params)`. `groupHeaderCalcParams`, `groupHeaderCalcFormatter` and `groupHeaderCalcFormatterParams` work like their `topCalc` counterparts.

Nested groups calculate over all of their rows, the cells follow column widths, moves and frozen columns, and the values update when a cell is edited. Bulk updates recalculate each header once, after the update call returns, so wait for its promise before reading a header. With `dataTree` and `dataTreeChildColumnCalcs`, expanded child rows are included in the calculations. Switch modes at run time with `table.setGroupHeaderColumns(true)` or `table.setGroupHeaderColumns(false)`. With `renderHorizontal:"virtual"` the single block header is kept.

### Fixed Tabulator bugs
These bugs are in the Tabulator version this fork started from (6.7.1, commit [6a77caf](https://github.com/tabulator-tables/tabulator/commit/6a77caf)) and are fixed here.

| Area | In Tabulator | In this fork |
| --- | --- | --- |
| Editing with `selectableRange` | The editor closes as soon as an editable cell is clicked. | The editor stays open, and dragging the fill handle saves an open edit first. |
| Group calculations with `dataTree` and `dataTreeChildColumnCalcs` | `topCalc` and `bottomCalc` of a group do not change when a tree row is expanded. | They include the child rows of expanded rows. |
| `smart` filter | Searching `.` (not empty) leaves out `0`, `false` and empty arrays and lists `undefined`. Searching `!` (empty) does the opposite. | `0`, `false` and empty arrays are values, `undefined` is empty. |
| `alphanum` sorter | The order changes with the order of the data when one value starts with another, such as `A1B` and `A1B2`. | The shorter value always comes first. |
| `unique` calculation | Empty cells are counted. | `null`, `undefined` and empty strings are not counted, `0` and `false` are. |
| `traffic` formatter | Text without a number gets a light. | It stays empty. Text that starts with a number, such as `"50%"`, still gets a light. |
| `star` formatter | Text without a number is labelled `NaN` for screen readers. | It shows no stars and is labelled `0`. |
| Export with `rowFormatter` | After an export, `row.getElement()` returns the exported row instead of the one in the table. | The table row is left alone. |
| Xlsx download | The sheet range is one row and one column too large. | The range covers only the exported cells. |
| `destroy()` during a scroll | Resizing a column and destroying a table with `renderHorizontal:"virtual"` in the middle of a scroll throws an error. | Scroll events that arrive after `destroy()` are ignored. |
| `setColumns()` with `renderHorizontal:"virtual"` | On a table that is scrolled or has an open editor, it throws an error, can show the wrong cells and loses the open edit. | The new columns are shown and the open edit is saved, or cancelled if it fails validation. |
| `nextDisplayRow` (internal) | Skips group headers even when `rowOnly` is not set. | Respects `rowOnly`. |

Setup
================================
tabulator7 is not published to npm or a CDN. The `tabulator-tables` package and the unpkg links in the Tabulator docs install the original library, without these changes.

Build it from this repository:
```bash
git clone https://github.com/L007Final/tabulator7.git
cd tabulator7
npm install
npm run build
```

The built files are in `dist/`. Include them in your page, along with an element to hold the table:
```html
<link href="dist/css/tabulator.min.css" rel="stylesheet">
<script type="text/javascript" src="dist/js/tabulator.min.js"></script>

<div id="example-table"></div>
```

Or install the built folder into another project. The package name stays `tabulator-tables`, so existing imports keep working:
```bash
npm install ../tabulator7
```

```js
import {TabulatorFull as Tabulator} from "tabulator-tables";
import "tabulator-tables/dist/css/tabulator.min.css";
```

The stylesheet is needed for merged cells, since covered cells are hidden by CSS.


Documentation
================================
Everything except the changes above works as in Tabulator 6.7. See the [Tabulator documentation](https://tabulator.info/docs) for options, events and examples.


Testing
================================
```bash
# Unit tests
npm run test:unit

# End-to-end tests, build first
npm run build
npx playwright test

# Both
npm run test
```
