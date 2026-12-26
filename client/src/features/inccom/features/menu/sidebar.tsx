import { Box, Group, ThemeIcon, Tooltip } from '@mantine/core';
import { transactionNewUrl, transferNewUrl } from '@inccom/shared/lib/transaction-url';
import { Button, Menu } from '@mantine/core';
import { useCallback } from 'react';
import {
	TbBook,
	TbChartPie,
	TbHistory,
	TbHome,
	TbChevronDown,
	TbPlus,
	TbReceipt,
	TbSettings,
	TbWallet,
	TbArrowBigUpLines,
	TbArrowsExchange,
} from 'react-icons/tb';
import { Link, useLocation, type Location } from 'react-router-dom';
import classes from './sidebar.module.css';

interface NavItem {
	label: string;
	icon: React.ReactNode;
	path: string;
	matchPrefix?: boolean;
	isActive?: (location: Location) => boolean;
}

const navItems: NavItem[] = [
	{
		label: 'Обзор',
		icon: <TbHome />,
		path: '/',
	},
	{
		label: 'Журнал',
		icon: <TbHistory />,
		path: '/journal',
		matchPrefix: true,
	},
	{
		label: 'Бюджет',
		icon: <TbWallet />,
		path: '/budget',
	},
	{
		label: 'Отчёты',
		icon: <TbChartPie />,
		path: '/reports',
	},
	{
		label: 'Справочники',
		icon: <TbBook />,
		path: '/dictionaries',
		matchPrefix: true,
	},
	{
		label: 'Настройки',
		icon: <TbSettings />,
		path: '/settings',
		matchPrefix: true,
	},
];

export function AddMenu() {
	return (
		<Button.Group>
			<Button
				component={Link}
				to={transactionNewUrl('expense')}
				size="sm"
				leftSection={<TbPlus size={16} />}
			>
				Расход
			</Button>
			<Menu position="bottom-end" shadow="sm">
				<Menu.Target>
					<Button
						size="sm"
						px={8}
						aria-label="Другие типы операций"
						style={{ borderLeft: '1px solid rgba(255, 255, 255, 0.25)' }}
					>
						<TbChevronDown size={16} />
					</Button>
				</Menu.Target>
				<Menu.Dropdown>
					<Menu.Item
						component={Link}
						to={transactionNewUrl('income')}
						leftSection={<TbArrowBigUpLines size={16} />}
					>
						Доход
					</Menu.Item>
					<Menu.Item
						component={Link}
						to={transferNewUrl()}
						leftSection={<TbArrowsExchange size={16} />}
					>
						Перевод
					</Menu.Item>
					<Menu.Item
						component={Link}
						to={`${transactionNewUrl('expense')}&scan=1`}
						leftSection={<TbReceipt size={16} />}
					>
						Сканировать чек
					</Menu.Item>
				</Menu.Dropdown>
			</Menu>
		</Button.Group>
	);
}

function NavbarLink({
	icon,
	label,
	active,
	path,
	mini = false,
	onNavigate,
}: {
	icon: React.ReactNode;
	label: string;
	active: boolean;
	path: string;
	mini?: boolean;
	onNavigate?: () => void;
}) {
	return (
		<Tooltip
			label={label}
			position="right"
			transitionProps={{ duration: 0 }}
			disabled={!mini}
		>
			<Group
				justify="space-between"
				gap={0}
				renderRoot={(props) => (
					<Link
						{...props}
						to={path}
						onClick={(event) => {
							props.onClick?.(event);
							onNavigate?.();
						}}
					/>
				)}
				className={classes.link}
				data-active={active || undefined}
				aria-label={label}
			>
				<Box style={{ display: 'flex', alignItems: 'center' }}>
					<ThemeIcon variant="light" size={26}>
						{icon}
					</ThemeIcon>
					{!mini && <Box ml="md">{label}</Box>}
				</Box>
			</Group>
		</Tooltip>
	);
}

export const MainMenu = ({
	mini = false,
	onNavigate,
}: {
	mini?: boolean;
	onNavigate?: () => void;
}) => {
	const location = useLocation();

	const isActive = useCallback(
		(item: NavItem) => {
			if (item.isActive) {
				return item.isActive(location);
			}
			return item.matchPrefix
				? location.pathname === item.path ||
						location.pathname.startsWith(`${item.path}/`)
				: location.pathname === item.path;
		},
		[location],
	);

	return navItems.map((nav) => (
		<NavbarLink
			key={nav.path}
			mini={mini}
			icon={nav.icon}
			label={nav.label}
			path={nav.path}
			active={isActive(nav)}
			onNavigate={onNavigate}
		/>
	));
};
