import Module from '../../core/Module.js';
import Rect from '../../core/tools/Rect.js';

export default class MergeCells extends Module{

	static moduleName = "mergeCells";

	constructor(table){
		super(table);

		this.definitions = [];
		this.merges = [];
		this.lookup = new Map();
		this.styledCells = new Set();
		this.pendingLayouts = new Set();
		this.dirty = true;

		this.registerTableOption("mergeCells", false);

		this.registerColumnOption("mergeCells");

		this.registerComponentFunction("cell", "merge", this.mergeCell.bind(this));
		this.registerComponentFunction("cell", "unmerge", this.unmergeCell.bind(this));
		this.registerComponentFunction("cell", "isMerged", this.isCellMerged.bind(this));
	}

	initialize(){
		var definitions = this.table.options.mergeCells;

		if(Array.isArray(definitions)){
			definitions.forEach((definition) => {
				this.definitions.push(this.normalizeDefinition(definition.row, definition.column, definition.rowSpan, definition.colSpan));
			});
		}

		this.registerTableFunction("mergeCells", this.mergeCells.bind(this));
		this.registerTableFunction("unmergeCells", this.unmergeCells.bind(this));
		this.registerTableFunction("clearMergedCells", this.clearMergedCells.bind(this));
		this.registerTableFunction("getMergedCells", this.getMergedCells.bind(this));

		this.subscribe("data-refreshing", this.invalidate.bind(this));
		this.subscribe("data-refreshed", this.validate.bind(this));
		this.subscribe("row-delete", this.invalidate.bind(this));
		this.subscribe("row-deleted", this.rowDeleted.bind(this));
		this.subscribe("rows-wipe", this.rowsWiped.bind(this));
		this.subscribe("row-layout-after", this.layoutRow.bind(this));
		this.subscribe("cell-height", this.cellHeightChanged.bind(this));
		this.subscribe("cell-value-updated", this.refreshAutoMerges.bind(this));
		this.subscribe("row-data-changed", this.refreshAutoMerges.bind(this));
		this.subscribe("edit-blocked", this.isCellCovered.bind(this));
		this.subscribe("range-bounds", this.expandRangeBounds.bind(this));
		this.subscribe("range-merge-bounds", this.rangeMergeBounds.bind(this));
		this.subscribe("column-width", this.columnWidthChanged.bind(this));
		this.subscribe("column-show", this.refresh.bind(this));
		this.subscribe("column-hide", this.refresh.bind(this));
		this.subscribe("column-moved", this.refresh.bind(this));
		this.subscribe("column-deleted", this.refresh.bind(this));
		this.subscribe("columns-loaded", this.refresh.bind(this));
	}

	///////////////////////////////////
	///////// Table Functions /////////
	///////////////////////////////////

	mergeCells(row, column, rowSpan, colSpan){
		var definition = this.normalizeDefinition(row, column, rowSpan, colSpan),
		existing = this.findDefinition(definition.row, definition.column);

		if(existing){
			this.definitions.splice(this.definitions.indexOf(existing), 1);
		}

		this.definitions.push(definition);

		this.refresh();
	}

	unmergeCells(row, column){
		var definition = this.findDefinition(row, column),
		merge;

		if(!definition){
			merge = this.findMerge(this.table.rowManager.findRow(row), this.table.columnManager.findColumn(column));

			if(merge){
				definition = this.findDefinition(merge.row, merge.column);
			}
		}

		if(definition){
			this.definitions.splice(this.definitions.indexOf(definition), 1);
			this.refresh();
			return true;
		}

		return false;
	}

	clearMergedCells(){
		this.definitions = [];
		this.refresh();
	}

	getMergedCells(){
		this.validate();

		return this.merges.map((merge) => {
			return {
				row:merge.row.getComponent(),
				column:merge.column.getComponent(),
				rowSpan:merge.rows.length,
				colSpan:merge.columns.length,
			};
		});
	}

	///////////////////////////////////
	////// Component Functions ////////
	///////////////////////////////////

	mergeCell(cell, rowSpan, colSpan){
		this.mergeCells(cell.row, cell.column, rowSpan, colSpan);
	}

	unmergeCell(cell){
		return this.unmergeCells(cell.row, cell.column);
	}

	isCellMerged(cell){
		this.validate();

		return !!this.findMerge(cell.row, cell.column);
	}

	///////////////////////////////////
	///////// Internal Logic //////////
	///////////////////////////////////

	normalizeDefinition(row, column, rowSpan, colSpan){
		return {
			row:row,
			column:column,
			rowSpan:Math.max(parseInt(rowSpan) || 1, 1),
			colSpan:Math.max(parseInt(colSpan) || 1, 1),
		};
	}

	findDefinition(row, column){
		row = this.table.rowManager.findRow(row);
		column = this.table.columnManager.findColumn(column);

		return this.definitions.find((definition) => {
			return row && column && this.table.rowManager.findRow(definition.row) === row && this.table.columnManager.findColumn(definition.column) === column;
		});
	}

	findMerge(row, column, lookup = this.lookup){
		var rowLookup = row ? lookup.get(row) : null,
		entry = rowLookup ? rowLookup.get(column) : null;

		return entry ? entry.merge : false;
	}

	lookupAnchor(row, column, lookup = this.lookup){
		var rowLookup = lookup.get(row),
		entry = rowLookup ? rowLookup.get(column) : null;

		return entry && entry.anchor ? entry.merge : false;
	}

	isCellCovered(cell){
		var merge = this.findMerge(cell.row, cell.column);

		return !!merge && !(merge.row === cell.row && merge.column === cell.column);
	}

	mergeRangeRect(merge, columns){
		return new Rect(
			merge.row.position - 1,
			merge.rows[merge.rows.length - 1].position - 1,
			columns.indexOf(merge.columns[0]),
			columns.indexOf(merge.columns[merge.columns.length - 1]),
		);
	}

	rangeMergeBounds(row, column){
		var merge;

		this.validate();

		merge = this.findMerge(row, column);

		return merge ? this.mergeRangeRect(merge, this.table.columnManager.getVisibleColumnsByIndex()) : null;
	}

	expandRangeBounds(rect){
		var columns, bounds, expanded;

		this.validate();

		if(!this.merges.length){
			return;
		}

		columns = this.table.columnManager.getVisibleColumnsByIndex();
		bounds = this.merges.map(merge => this.mergeRangeRect(merge, columns));

		do{
			expanded = false;

			bounds.forEach((merge) => {
				if(merge.top <= rect.bottom && merge.bottom >= rect.top && merge.left <= rect.right && merge.right >= rect.left){
					if(merge.top < rect.top || merge.bottom > rect.bottom || merge.left < rect.left || merge.right > rect.right){
						rect.top = Math.min(rect.top, merge.top);
						rect.bottom = Math.max(rect.bottom, merge.bottom);
						rect.left = Math.min(rect.left, merge.left);
						rect.right = Math.max(rect.right, merge.right);
						expanded = true;
					}
				}
			});
		}while(expanded);
	}

	invalidate(){
		this.dirty = true;
	}

	refresh(){
		this.dirty = true;
		this.validate();
	}

	validate(){
		if(this.dirty){
			this.dirty = false;
			this.generateMerges();
		}
	}

	rowDeleted(row){
		this.definitions = this.definitions.filter((definition) => {
			return definition.row !== row && !(definition.row && definition.row._row === row);
		});

		this.refresh();
	}

	rowsWiped(){
		this.definitions = this.definitions.filter((definition) => {
			return typeof definition.row !== "object";
		});

		this.invalidate();
	}

	refreshAutoMerges(){
		if(this.autoColumns().length){
			this.refresh();
		}
	}

	autoColumns(){
		return this.table.columnManager.columnsByIndex.filter((column) => {
			return column.visible && column.definition.mergeCells;
		});
	}

	generateMerges(){
		var result;

		this.styledCells.forEach((cell) => {
			this.clearCell(cell);
		});

		this.styledCells.clear();
		this.pendingLayouts.clear();

		result = this.calculateMerges(this.table.rowManager.getDisplayRows());

		this.lookup = result.lookup;
		this.merges = result.merges;

		this.merges.forEach((merge) => {
			merge.rows.forEach((row) => {
				if(row.initialized){
					this.layoutRow(row);
				}
			});
		});
	}

	calculateMerges(rows){
		var columns = this.table.columnManager.columnsByIndex.filter(column => column.visible),
		autoColumns = this.autoColumns(),
		result = {lookup:new Map(), merges:[]},
		positions;

		if(!this.definitions.length && !autoColumns.length){
			return result;
		}

		positions = new Map();

		rows.forEach((row, i) => {
			positions.set(row, i);
		});

		this.definitions.forEach((definition) => {
			var row = this.table.rowManager.findRow(definition.row),
			column = this.table.columnManager.findColumn(definition.column),
			rowIndex = positions.get(row),
			columnIndex = columns.indexOf(column),
			mergeRows = [],
			mergeColumns;

			if(typeof rowIndex === "undefined" || columnIndex === -1){
				return;
			}

			for(let i = rowIndex; i < rows.length && mergeRows.length < definition.rowSpan; i++){
				if(rows[i].type !== "row"){
					break;
				}

				mergeRows.push(rows[i]);
			}

			mergeColumns = columns.slice(columnIndex, columnIndex + definition.colSpan);

			if(this.rangeAvailable(mergeRows, mergeColumns, result.lookup)){
				this.addMerge(mergeRows, mergeColumns, result);
			}else{
				console.warn("Merge Cells Error - Merged cells cannot overlap, ignoring merge at:", definition.row, definition.column);
			}
		});

		autoColumns.forEach((column) => {
			var run = [];

			rows.forEach((row) => {
				var prev = run[run.length - 1],
				available = row.type === "row" && !this.findMerge(row, column, result.lookup);

				if(available && (!prev || this.valuesMatch(column, prev, row))){
					run.push(row);
				}else{
					this.addMerge(run, [column], result);
					run = available ? [row] : [];
				}
			});

			this.addMerge(run, [column], result);
		});

		return result;
	}

	valuesMatch(column, rowA, rowB){
		var valueA = column.getFieldValue(rowA.data),
		valueB = column.getFieldValue(rowB.data);

		if(typeof column.definition.mergeCells === "function"){
			return column.definition.mergeCells.call(this.table, valueA, valueB, rowA.getData(), rowB.getData());
		}

		return valueA === valueB;
	}

	rangeAvailable(rows, columns, lookup){
		return rows.every((row) => {
			return columns.every((column) => {
				return !this.findMerge(row, column, lookup);
			});
		});
	}

	addMerge(rows, columns, result){
		var merge;

		if(rows.length * columns.length < 2){
			return;
		}

		merge = {
			row:rows[0],
			column:columns[0],
			rows:rows,
			columns:columns,
		};

		rows.forEach((row) => {
			var rowLookup = result.lookup.get(row);

			if(!rowLookup){
				rowLookup = new Map();
				result.lookup.set(row, rowLookup);
			}

			columns.forEach((column) => {
				rowLookup.set(column, {merge:merge, anchor:row === merge.row && column === merge.column});
			});
		});

		result.merges.push(merge);
	}

	layoutRow(row){
		var rowLookup;

		this.validate();

		rowLookup = this.lookup.get(row);

		if(rowLookup){
			row.cells.forEach((cell) => {
				var entry = rowLookup.get(cell.column);

				if(entry && cell.element){
					this.styledCells.add(cell);

					if(entry.anchor){
						cell.element.classList.add("tabulator-merged");
						cell.element.setAttribute("aria-rowspan", entry.merge.rows.length);
						cell.element.setAttribute("aria-colspan", entry.merge.columns.length);
						this.layoutMerge(entry.merge);
					}else{
						cell.element.classList.add("tabulator-merged-hidden");
					}
				}
			});
		}
	}

	clearCell(cell){
		var element = cell.element;

		if(element){
			if(element.classList.contains("tabulator-merged")){
				element.classList.remove("tabulator-merged");
				element.removeAttribute("aria-rowspan");
				element.removeAttribute("aria-colspan");
				element.style.width = cell.column.widthStyled;
				element.style.height = cell.height ? cell.height + "px" : "";
				element.style.marginLeft = "";
				element.style.marginRight = "";
				element.style.marginBottom = "";
			}

			element.classList.remove("tabulator-merged-hidden");
		}
	}

	anchorCell(merge){
		return merge.row.initialized ? merge.row.cells.find(cell => cell.column === merge.column) : null;
	}

	layoutMerge(merge){
		var cell = this.anchorCell(merge),
		width = 0,
		height = 0;

		if(!cell || !cell.element){
			return;
		}

		if(merge.columns.length > 1){
			merge.columns.forEach((column) => {
				width += column.getWidth();
			});

			cell.element.style.width = width + "px";
			cell.element.style[this.table.rtl ? "marginLeft" : "marginRight"] = (cell.column.getWidth() - width) + "px";
		}

		if(merge.rows.length > 1 && cell.height){
			merge.rows.forEach((row, i) => {
				height += i < merge.rows.length - 1 ? row.getHeight() : row.height;
			});

			if(height > cell.height){
				cell.element.style.height = height + "px";
				cell.element.style.marginBottom = (cell.height - height) + "px";
			}
		}
	}

	cellHeightChanged(cell, height){
		var merge;

		this.validate();

		merge = this.findMerge(cell.row, cell.column);

		if(merge){
			if(height === "" && merge.row === cell.row && merge.column === cell.column){
				cell.element.style.marginBottom = "";
			}else{
				this.queueLayout(merge);
			}
		}
	}

	columnWidthChanged(column){
		this.merges.forEach((merge) => {
			if(merge.columns.includes(column)){
				this.queueLayout(merge);
			}
		});
	}

	queueLayout(merge){
		if(!this.pendingLayouts.size){
			queueMicrotask(this.layoutPending.bind(this));
		}

		this.pendingLayouts.add(merge);
	}

	layoutPending(){
		var merges = Array.from(this.pendingLayouts);

		this.pendingLayouts.clear();

		merges.forEach((merge) => {
			this.layoutMerge(merge);
		});
	}
}
