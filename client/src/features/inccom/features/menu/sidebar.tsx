import { Box, Group, ThemeIcon, Tooltip } from '@mantine/core';
import { useCallback } from 'react';
import {
	TbCategory,
	TbChartPie,
	TbHistory,
	TbHome,
	TbReceipt,
	TbWallet,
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
		path: '/accounts',
		isActive: (location) =>
			location.pathname === '/accounts' ||
			(/^\/accounts\/\d+$/.test(location.pathname) &&
				!location.pathname.includes('/transactions')),
	},
	{
		label: 'Журнал',
		icon: <TbHistory />,
		path: '/transactions',
		isActive: (location) =>
			location.pathname === '/transactions' ||
			/\/accounts\/\d+\/transactions/.test(location.pathname),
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
		icon: <TbCategory />,
		path: '/categories',
		isActive: (location) =>
			location.pathname.startsWith('/categories') ||
			location.pathname.startsWith('/items'),
	},
	{
		label: 'Настройки',
		icon: <TbReceipt />,
		path: '/fns',
	},
];

function NavbarLink({
	icon,
	label,
	active,
	path,
	mini = false,
}: {
	icon: React.ReactNode;
	label: string;
	active: boolean;
	path: string;
	mini?: boolean;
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
				renderRoot={(props) => <Link {...props} to={path} />}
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

export const MainMenu = ({ mini = false }: { mini?: boolean }) => {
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
		/>
	));
};

