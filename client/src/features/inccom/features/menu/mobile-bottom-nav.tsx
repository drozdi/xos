import { transactionNewUrl } from '@inccom/shared/lib/transaction-url';
import { Box } from '@mantine/core';
import { TbChartPie, TbHistory, TbHome, TbPlus, TbWallet } from 'react-icons/tb';
import { Link, useLocation } from 'react-router-dom';
import classes from './mobile-bottom-nav.module.css';

export const MOBILE_BOTTOM_NAV_HEIGHT = 64;

export function MobileBottomNav({ hasFooter }: { hasFooter: boolean }) {
	const location = useLocation();

	return (
		<Box
			component="nav"
			aria-label="Основная навигация"
			className={classes.bar}
			style={{ bottom: hasFooter ? 48 : 0 }}
		>
			<Link
				to="/"
				className={classes.item}
				data-active={location.pathname === '/' ? 'true' : undefined}
			>
				<TbHome size={20} />
				Обзор
			</Link>
			<Link
				to="/journal"
				className={classes.item}
				data-active={
					location.pathname === '/journal' || location.pathname.startsWith('/journal/')
						? 'true'
						: undefined
				}
			>
				<TbHistory size={20} />
				Журнал
			</Link>
			<Link
				to={transactionNewUrl('expense')}
				className={classes.addButton}
				aria-label="Новый расход"
			>
				<TbPlus size={24} />
			</Link>
			<Link
				to="/budget"
				className={classes.item}
				data-active={location.pathname === '/budget' ? 'true' : undefined}
			>
				<TbWallet size={20} />
				Бюджет
			</Link>
			<Link
				to="/reports"
				className={classes.item}
				data-active={location.pathname === '/reports' ? 'true' : undefined}
			>
				<TbChartPie size={20} />
				Отчёты
			</Link>
		</Box>
	);
}
