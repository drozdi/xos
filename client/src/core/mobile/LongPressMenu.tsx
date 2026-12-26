import { Menu } from '@mantine/core';
import { useRef, useState, type ReactNode } from 'react';

export function LongPressMenu({
	children,
	items,
}: {
	children: ReactNode;
	items: Array<{ label: string; onClick: () => void }>;
}) {
	const timer = useRef<number | null>(null);
	const [opened, setOpened] = useState(false);
	const longPressed = useRef(false);

	const clear = () => {
		if (timer.current !== null) {
			window.clearTimeout(timer.current);
			timer.current = null;
		}
	};

	return (
		<Menu opened={opened} onChange={setOpened} withinPortal>
			<Menu.Target>
				<div
					onPointerDown={() => {
						longPressed.current = false;
						clear();
						timer.current = window.setTimeout(() => {
							longPressed.current = true;
							setOpened(true);
						}, 500);
					}}
					onPointerUp={clear}
					onPointerLeave={clear}
					onClickCapture={(event) => {
						if (longPressed.current) {
							event.preventDefault();
							event.stopPropagation();
						}
					}}
				>
					{children}
				</div>
			</Menu.Target>
			<Menu.Dropdown>
				{items.map((item) => (
					<Menu.Item
						key={item.label}
						onClick={() => {
							item.onClick();
							setOpened(false);
						}}
					>
						{item.label}
					</Menu.Item>
				))}
			</Menu.Dropdown>
		</Menu>
	);
}
