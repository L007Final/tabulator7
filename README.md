tabulator7
================================
tabulator7 is a fork of [Tabulator](https://github.com/tabulator-tables/tabulator) 6.7.1, the interactive table library by Oli Folkerd and its contributors. It keeps the Tabulator API and adds merged cells along with a set of bug fixes.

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

Merges are recalculated after sorting, filtering and data changes, and they stop at group headers. Covered cells cannot be edited. Range selection, keyboard navigation, copy and the fill handle treat a merge as one block. Exports compute merges over the rows they include: xlsx, pdf and html downloads use the active rows of every local page by default, while print uses the visible rows unless `printRowRange` is set to `"active"`. Remote pages that are not loaded are not included. Csv and json downloads leave merges out.

See `examples/12-merged-cells.html` for a working page.

### Fixes
- Clicking an editable cell with `selectableRange` keeps its editor open, and a fill drag commits an open edit first.
- Export no longer replaces the row element passed to `rowFormatter`, and the xlsx sheet range covers every exported column.
- The `unique` column calculation counts `false` and `0` and ignores empty cells.
- The `alphanum` sorter returns a number when one value is a prefix of the other.
- The smart filter treats `undefined` as empty and `0` as a value.
- The `traffic` and `star` formatters handle values that are not numbers.
- `nextDisplayRow` respects its `rowOnly` argument.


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
