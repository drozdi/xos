import type { CSSProperties } from 'react';
import { List } from 'react-window';

import { TableBodyCellSlot, TableHeaderCellSlot } from './ui';
import type { ColumnEntity, TableNode } from './type';

export function VirtualTableBody<T>({
	nodes,
	columns,
	rowHeight,
	height,
}: {
	nodes: TableNode<T>[];
	columns: ColumnEntity<T>[];
	rowHeight: number;
	height: number;
}) {
	return (
		<div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
			<div style={{ display: 'flex', position: 'sticky', top: 0, zIndex: 1 }}>
				{columns.map((column) => (
					<div key={String(column.field)} style={{ flex: 1, minWidth: 0 }}>
						<TableHeaderCellSlot<T> column={column} />
					</div>
				))}
			</div>
			<List
				rowCount={nodes.length}
				rowHeight={rowHeight}
				overscanCount={8}
				style={{ height: Math.max(120, height - 36), width: '100%' }}
				rowProps={{ nodes, columns }}
				rowComponent={({ index, style, nodes: rowNodes, columns: rowColumns }) => {
					const node = rowNodes[index];
					if (!node) {
						return null;
					}
					return (
						<div style={{ ...(style as CSSProperties), display: 'flex' }}>
							{rowColumns.map((column) => (
								<div key={String(column.field)} style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
									<TableBodyCellSlot<T> node={node} column={column} />
								</div>
							))}
						</div>
					);
				}}
			/>
		</div>
	);
}
