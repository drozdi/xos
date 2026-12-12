import { useIncComStandalone } from '@inccom/app/inccom-standalone';
import { PersonalLink } from '@inccom/features/lk/personal-link';
import { MainMenu } from '@inccom/features/menu/sidebar';
import { useBreakpoint } from '@inccom/shared/hooks';
import { $setting, useSettingDisclosure } from '@inccom/shared/setting';
import { Title } from '@inccom/shared/ui';
import { transactionNewUrl, transferNewUrl } from '@inccom/shared/lib/transaction-url';
import {
	ActionIcon,
	AppShell,
	Burger,
	Button,
	Container,
	Divider,
	Group,
	Menu,
	ScrollArea,
} from '@mantine/core';
import { useMemo } from 'react';
import { TbArrowBarLeft, TbArrowBarRight, TbArrowLeft, TbPlus } from 'react-icons/tb';
import { Link, Outlet, useNavigate } from 'react-router-dom';

import { Template } from './store';
import { ThemeBtn } from './components/theme-btn';

export function MainLayout() {
	const navigate = useNavigate();
	const isStandalone = useIncComStandalone();
	const breakpoint = useBreakpoint('sm');
	const back = useMemo<boolean>(() => {
		return window?.history?.state?.idx > 0;
	}, [window?.history?.state?.idx]);
	const [mobileOpened, { toggle: toggleMobile }] = useSettingDisclosure(
		$setting,
		'layout.mobile',
		false,
	);
	const [desktopOpened, { toggle: toggleDesktop }] = useSettingDisclosure(
		$setting,
		'layout.desktop',
		true,
	);
	const { has: hasTemplate } = Template.use();
	const hasFormActions = hasTemplate('footer');

	return (
		<AppShell
			mode="static"
			layout="alt"
			header={{ height: 52 }}
			footer={{ height: hasFormActions ? 48 : 0 }}
			navbar={{
				width: desktopOpened ? 280 : 64,
				breakpoint: 'sm',
				collapsed: {
					mobile: !mobileOpened,
				},
			}}
			style={{ height: '100%', minHeight: 0 }}
		>
			<AppShell.Header>
				<Group h="100%" px="md" justify="space-between">
					<Group>
						<Burger
							opened={mobileOpened}
							onClick={toggleMobile}
							hiddenFrom="sm"
							size="sm"
						/>
						<ActionIcon
							onClick={toggleDesktop}
							visibleFrom="sm"
							variant="default"
						>
							{desktopOpened ? <TbArrowBarLeft /> : <TbArrowBarRight />}
						</ActionIcon>
						<Divider orientation="vertical" />
						{back ? (
							<ActionIcon
								variant="subtle"
								aria-label="Назад"
								onClick={() => navigate(-1)}
							>
								<TbArrowLeft />
							</ActionIcon>
						) : null}
						<Title order={1} size="h3" fw="400">
							<Template.Slot name="title" />
						</Title>
						<Template.Slot name="header" />
					</Group>
					<Group gap="sm" wrap="nowrap">
						<Menu position="bottom-end" withinPortal>
							<Menu.Target>
								<Button size="sm" leftSection={<TbPlus size={16} />}>
									Добавить
								</Button>
							</Menu.Target>
							<Menu.Dropdown>
								<Menu.Item component={Link} to={transactionNewUrl('expense')}>
									Расход
								</Menu.Item>
								<Menu.Item component={Link} to={transactionNewUrl('income')}>
									Доход
								</Menu.Item>
								<Menu.Item component={Link} to={transferNewUrl()}>
									Перевод
								</Menu.Item>
								<Menu.Item component={Link} to={`${transactionNewUrl('expense')}&scan=1`}>
									Сканировать чек
								</Menu.Item>
							</Menu.Dropdown>
						</Menu>
						{isStandalone ? (
							<>
								<PersonalLink />
								<ThemeBtn />
							</>
						) : null}
					</Group>
				</Group>
			</AppShell.Header>
			<AppShell.Navbar>
				<AppShell.Section p="xs">
					<Burger
						opened={mobileOpened}
						onClick={toggleMobile}
						hiddenFrom="sm"
						size="sm"
					/>
				</AppShell.Section>
				<AppShell.Section grow my="xs" component={ScrollArea} px="xs">
					<MainMenu mini={!breakpoint && !desktopOpened} />
				</AppShell.Section>
			</AppShell.Navbar>
			<AppShell.Main style={{ minHeight: 0 }}>
				<ScrollArea h="100%">
					<Container size="xl" p="md">
						<Outlet />
					</Container>
				</ScrollArea>
			</AppShell.Main>
			{hasFormActions ? (
				<AppShell.Footer
					px="md"
					style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
				>
					<Group h="100%" align="center">
						<Template.Slot name="footer" />
					</Group>
				</AppShell.Footer>
			) : null}
		</AppShell>
	);
}
