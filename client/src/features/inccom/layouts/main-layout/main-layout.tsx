import { useIncComStandalone } from '@inccom/app/inccom-standalone';
import { PersonalLink } from '@inccom/features/lk/personal-link';
import { MainMenu } from '@inccom/features/menu/sidebar';
import { useBreakpoint } from '@inccom/shared/hooks';
import { $setting, useSettingDisclosure } from '@inccom/shared/setting';
import { Title } from '@inccom/shared/ui';
import {
	ActionIcon,
	AppShell,
	Box,
	Burger,
	Button,
	Container,
	Divider,
	Group,
	ScrollArea,
} from '@mantine/core';
import { useMemo } from 'react';
import { TbArrowBarLeft, TbArrowBarRight } from 'react-icons/tb';
import { Outlet, useNavigate } from 'react-router-dom';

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
		false,
	);

	return (
		<AppShell
			mode="static"
			layout="alt"
			header={{ height: 52 }}
			footer={{ height: 48 }}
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
						<Title order={1} size="h3" fw="400">
							<Template.Slot name="title" />
						</Title>
						<Template.Slot name="header" />
					</Group>
					{isStandalone ? (
						<Group>
							<PersonalLink />
							<ThemeBtn />
						</Group>
					) : (
						<span />
					)}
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
			<AppShell.Footer
				px="md"
				style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
			>
				<Box h="100%" style={{ position: 'relative' }}>
					<Group
						h="100%"
						justify="flex-start"
						align="center"
						wrap="nowrap"
						gap="sm"
						pr={96}
					>
						<Template.Slot name="footer">
							<span />
						</Template.Slot>
					</Group>
					<Box
						style={{
							position: 'absolute',
							inset: 0,
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
							pointerEvents: 'none',
							paddingInline: 110,
						}}
					>
						<Box style={{ pointerEvents: 'auto' }}>
							<Template.Slot name="footer-center" />
						</Box>
					</Box>
					<Button
						color="dark"
						size="sm"
						disabled={!back}
						onClick={() => navigate(-1)}
						style={{
							position: 'absolute',
							right: 0,
							top: '50%',
							zIndex: 1,
							transform: 'translateY(-50%)',
						}}
					>
						Назад
					</Button>
				</Box>
			</AppShell.Footer>
		</AppShell>
	);
}
