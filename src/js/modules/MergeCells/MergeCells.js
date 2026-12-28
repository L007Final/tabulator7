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
		this.pinnedMerges = new Map();
		this.clippedMerges = new Map();
		this.pinnedRowsElement = this.createPinnedRowsElement();
		this.offsetCells = new Set();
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
		this.subscribe("data-refreshed", this.dataRefreshed.bind(this));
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
		this.subscribe("columns-collapsed", this.refresh.bind(this));
		this.subscribe("history-undo", this.refresh.bind(this));
		this.subscribe("history-redo", this.refresh.bind(this));
		this.subscribe("rows-visible", this.visibleRows.bind(this));
		this.subscribe("row-pinned", this.isRowPinned.bind(this));
		this.subscribe("scroll-vertical", this.positionMerges.bind(this));
		this.subscribe("render-virtual-fill", this.positionMerges.bind(this));

		if(this.table.options.renderHorizontal === "virtual"){
			this.subscribe("scroll-horizontal", this.renderPinnedColumns.bind(this));
		}
	}

	createPinnedRowsElement(){
		var element = document.createElement("div");

		element.classList.add("tabulator-merged-pinned-rows");

		return element;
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
		this.positionMerges();
	}

	dataRefreshed(){
		this.validate();
		this.positionMerges();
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

		this.releasePinnedRows();

		this.styledCells.forEach((cell) => {
			this.clearCell(cell);
		});

		this.styledCells.clear();
		this.pendingLayouts.clear();
		this.clippedMerges.clear();

		result = this.calculateMerges(this.table.rowManager.getDisplayRows(), !this.columnsCollapsed());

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

	//collapsed columns are listed inside each row, a cell spanning rows would cover them
	columnsCollapsed(){
		return this.table.options.responsiveLayout === "collapse" && this.table.modExists("responsiveLayout") && !!this.table.modules.responsiveLayout.hiddenColumns.length;
	}

	calculateMerges(rows, spanRows = true){
		var columns = this.table.columnManager.columnsByIndex.filter(column => column.visible),
		autoColumns = spanRows ? this.autoColumns() : [],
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
			rowSpan = spanRows ? definition.rowSpan : 1,
			mergeRows = [],
			mergeColumns;

			if(typeof rowIndex === "undefined" || columnIndex === -1){
				return;
			}

			for(let i = rowIndex; i < rows.length && mergeRows.length < rowSpan; i++){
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
				element.style.paddingTop = "";
				element.style.paddingBottom = "";
			}

			element.classList.remove("tabulator-merged-hidden");
		}
	}

	anchorCell(merge){
		return merge.row.initialized ? merge.row.cells.find(cell => cell.column === merge.column) : null;
	}

	layoutMerge(merge){
		var cell = this.anchorCell(merge),
		rendered = this.pinnedMerges.get(merge) || this.clippedMerges.get(merge),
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
			if(rendered){
				height = rendered.last.element.offsetTop + rendered.last.height - rendered.first.element.offsetTop;
			}else{
				merge.rows.forEach((row, i) => {
					height += (i < merge.rows.length - 1 ? row.getHeight() : row.height) || 0;
				});
			}

			//a pinned merge can have less room left than the height of its first row
			height = this.pinnedMerges.has(merge) ? height || cell.height : Math.max(height, cell.height);

			cell.element.style.height = height + "px";
			cell.element.style.marginBottom = height > cell.height ? (cell.height - height) + "px" : "";
		}
	}

	cellHeightChanged(cell, height){
		var merge;

		this.validate();

		merge = this.findMerge(cell.row, cell.column);

		if(merge){
			if(height === "" && merge.row === cell.row && merge.column === cell.column){
				cell.element.style.marginBottom = "";
				cell.element.style.paddingTop = "";
				cell.element.style.paddingBottom = "";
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

		this.positionMerges();
	}

	renderedRows(){
		var rows = this.table.rowManager.renderer.visibleRows(true);

		return rows.filter(row => row.element && row.element.parentNode === this.table.rowManager.tableElement);
	}

	pinnedRows(){
		return new Set(Array.from(this.pinnedMerges.keys(), merge => merge.row));
	}

	isRowPinned(row){
		return this.pinnedRows().has(row);
	}

	visibleRows(viewable, rows){
		return rows.concat(Array.from(this.pinnedRows()));
	}

	rowSpanMerges(row){
		var merges = new Set(),
		rowLookup = this.lookup.get(row);

		if(rowLookup){
			rowLookup.forEach((entry) => {
				if(entry.merge.rows.length > 1){
					merges.add(entry.merge);
				}
			});
		}

		return merges;
	}

	positionMerges(){
		var rows;

		if(this.merges.length || this.pinnedMerges.size){
			rows = this.renderedRows();

			this.pinMerges(rows);
			this.clipMerges(rows);
			this.offsetContents(rows);
		}
	}

	//the virtual renderer removes rows above the viewport, so keep the row holding a merge that is still in view
	pinMerges(rows){
		var first = rows[0],
		merges = [],
		released;

		if(first){
			//rows still hold the cells of the old columns until they are rebuilt after setColumns
			merges = Array.from(this.rowSpanMerges(first)).filter(merge => merge.row !== first && (!merge.row.initialized || this.anchorCell(merge)));
		}

		released = this.releasePinnedRows(merges.map(merge => merge.row));

		released.filter(merge => !merges.includes(merge)).forEach((merge) => {
			this.layoutMerge(merge);
		});

		if(merges.length){
			this.pinnedRowsElement.style.top = first.element.offsetTop + "px";

			if(!this.pinnedRowsElement.parentNode){
				this.table.rowManager.tableElement.appendChild(this.pinnedRowsElement);
			}

			merges.forEach((merge) => {
				this.pinMerge(merge, first, rows);
			});
		}else if(this.pinnedRowsElement.parentNode){
			this.pinnedRowsElement.parentNode.removeChild(this.pinnedRowsElement);
		}
	}

	//end a merge at the last rendered row, its other rows are not in the table yet
	clipMerges(rows){
		var last = rows[rows.length - 1],
		previous = Array.from(this.clippedMerges.keys());

		this.clippedMerges.clear();

		if(last){
			this.rowSpanMerges(last).forEach((merge) => {
				if(!this.pinnedMerges.has(merge) && merge.rows[merge.rows.length - 1] !== last){
					this.clippedMerges.set(merge, {first:merge.row, last:last});
				}
			});
		}

		new Set([...previous, ...this.clippedMerges.keys()]).forEach((merge) => {
			this.layoutMerge(merge);
		});
	}

	pinMerge(merge, first, rows){
		var row = merge.row,
		covered = rows.filter(item => this.findMerge(item, merge.column) === merge);

		if(!row.initialized){
			row.initialize();
		}

		this.pinnedMerges.set(merge, {first:first, last:covered[covered.length - 1]});

		if(row.element.parentNode !== this.pinnedRowsElement){
			this.pinnedRowsElement.appendChild(row.element);
			row.rendered();
		}

		if(!this.anchorCell(merge).height){
			row.normalizeHeight(true);
		}

		this.anchorCell(merge).element.classList.add("tabulator-merged-pinned");
		this.layoutMerge(merge);
	}

	renderPinnedColumns(){
		if(this.pinnedMerges.size){
			this.pinnedRows().forEach((row) => {
				if(row.initialized){
					this.table.columnManager.renderer.rerenderRowCells(row);
				}
			});

			this.positionMerges();
		}
	}

	releasePinnedRows(keep = []){
		var merges = Array.from(this.pinnedMerges.keys());

		this.pinnedMerges.clear();

		merges.forEach((merge) => {
			var row = merge.row,
			cell = this.anchorCell(merge);

			if(cell && cell.element){
				cell.element.classList.remove("tabulator-merged-pinned");
			}

			if(row.element && row.element.parentNode === this.pinnedRowsElement && !keep.includes(row)){
				row.detachElement();
			}
		});

		return merges;
	}

	//keep the contents of a merge inside the part of it that is in view
	offsetContents(rows){
		var holder = this.table.rowManager.element,
		top = holder.scrollTop,
		bottom = top + holder.clientHeight,
		merges;

		this.offsetCells.forEach((cell) => {
			if(cell.element){
				cell.element.style.paddingTop = "";
				cell.element.style.paddingBottom = "";
			}
		});

		this.offsetCells.clear();

		if(!rows.length || !holder.clientHeight){
			return;
		}

		merges = new Set([...this.rowSpanMerges(this.rowAtOffset(rows, top)), ...this.rowSpanMerges(this.rowAtOffset(rows, bottom))]);

		merges.forEach((merge) => {
			var cell = this.anchorCell(merge),
			start, total, spare, above, below, style;

			if(cell && cell.element){
				start = merge.row.element.offsetTop;
				total = parseFloat(cell.element.style.height);
				spare = Math.max(total - this.contentHeight(merge, cell), 0);
				above = Math.min(Math.max(top - start, 0), spare);
				below = Math.min(Math.max(start + total - bottom, 0), spare - above);

				if(above > 0 || below > 0){
					style = window.getComputedStyle(cell.element);
					above += parseFloat(style.paddingTop);
					below += parseFloat(style.paddingBottom);

					cell.element.style.paddingTop = above + "px";
					cell.element.style.paddingBottom = below + "px";
					this.offsetCells.add(cell);
				}
			}
		});
	}

	//the first row can be taller than the value it holds, which would push the value out of a shorter last row
	contentHeight(merge, cell){
		var range, style;

		if(!(merge.rows[merge.rows.length - 1].height < cell.height)){
			return cell.height;
		}

		range = document.createRange();
		range.selectNodeContents(cell.element);
		style = window.getComputedStyle(cell.element);

		return Math.min(cell.height, range.getBoundingClientRect().height + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth));
	}

	rowAtOffset(rows, offset){
		var low = 0,
		high = rows.length - 1,
		middle;

		while(low < high){
			middle = Math.ceil((low + high) / 2);

			if(rows[middle].element.offsetTop <= offset){
				low = middle;
			}else{
				high = middle - 1;
			}
		}

		return rows[low];
	}
}