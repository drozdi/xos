import { useIncComStandalone } from '@inccom/app/inccom-standalone';
import { InOutLink } from '@inccom/features/auth/in-out-link';
import { PersonalLink } from '@inccom/features/lk/personal-link';
import { MOBILE_BOTTOM_NAV_HEIGHT, MobileBottomNav } from '@inccom/features/menu/mobile-bottom-nav';
import { AddMenu, MainMenu } from '@inccom/features/menu/sidebar';
import { transactionNewUrl } from '@inccom/shared/lib/transaction-url';
import { $setting } from '@inccom/shared/setting';
import { Title } from '@inccom/shared/ui';
import {
	ActionIcon,
	AppShell,
	Box,
	Burger,
	Container,
	Divider,
	Group,
	ScrollArea,
} from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import { useEffect, useMemo } from 'react';
import { TbArrowBarLeft, TbArrowBarRight, TbArrowLeft, TbReceipt, TbSearch } from 'react-icons/tb';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ThemeBtn } from './components/theme-btn';
import { useStoreTemplate } from '@inccom/shared/stores/template';
import { Template } from './store';

export function MainLayout() {
	const navigate = useNavigate();
	const location = useLocation();
	const isStandalone = useIncComStandalone();
	const { ref: shellRef, width: shellWidth } = useElementSize();
	const narrow = shellWidth > 0 && shellWidth < 600;
	const back = useMemo<boolean>(() => {
		return window?.history?.state?.idx > 0;
	}, [window?.history?.state?.idx]);
	const [mobileOpened, { toggle: toggleMobile, close: closeMobile }] =
		$setting.useDisclosure('layout.mobile', false);
	const [desktopOpened, { toggle: toggleDesktop }] = $setting.useDisclosure(
		'layout.desktop',
		true,
	);
	const hasFooter = useStoreTemplate((state) => state.templates.footer != null);
	const mobileNavOffset = narrow ? MOBILE_BOTTOM_NAV_HEIGHT : 0;

	useEffect(() => {
		closeMobile();
	}, [location.pathname, location.search, closeMobile]);

	return (
		<AppShell
			ref={shellRef}
			mode="static"
			layout="alt"
			header={{ height: 52 }}
			footer={hasFooter ? { height: 48 } : { height: 0 }}
			navbar={{
				width: narrow ? 256 : desktopOpened ? 256 : 64,
				breakpoint: narrow ? '100em' : 'sm',
				collapsed: {
					mobile: !mobileOpened,
					desktop: narrow ? !mobileOpened : false,
				},
			}}
			style={{ height: '100%', minHeight: 0, position: 'relative' }}
		>
			<AppShell.Header>
				<Group h="100%" px="md" justify="space-between" wrap="nowrap" gap="xs">
					<Group wrap="nowrap" gap="xs" style={{ flex: 1, minWidth: 0 }}>
						{narrow ? (
							<Burger
								opened={mobileOpened}
								onClick={toggleMobile}
								size="sm"
								aria-label="Меню"
								style={{ flexShrink: 0 }}
							/>
						) : (
							<ActionIcon
								onClick={toggleDesktop}
								variant="default"
								aria-label="Свернуть меню"
								style={{ flexShrink: 0 }}
							>
								{desktopOpened ? <TbArrowBarLeft /> : <TbArrowBarRight />}
							</ActionIcon>
						)}
						<Divider orientation="vertical" style={{ flexShrink: 0 }} />
						{back ? (
							<ActionIcon
								variant="subtle"
								aria-label="Назад"
								onClick={() => navigate(-1)}
							>
								<TbArrowLeft />
							</ActionIcon>
						) : null}
						<Title
							order={1}
							size="h3"
							fw={400}
							style={{
								flex: 1,
								minWidth: 0,
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap',
							}}
						>
							<Template.Slot name="title" />
						</Title>
						<Template.Slot name="header" />
						<ActionIcon
							component={Link}
							to="/search"
							variant="subtle"
							aria-label="Поиск по позициям"
							style={{ flexShrink: 0 }}
						>
							<TbSearch size={20} />
						</ActionIcon>
					</Group>
					{narrow ? null : (
						<Group wrap="nowrap" gap="xs" style={{ flexShrink: 0 }}>
							<AddMenu />
							{isStandalone ? (
								<>
									<PersonalLink />
									<InOutLink />
									<ThemeBtn />
								</>
							) : null}
						</Group>
					)}
					{narrow ? (
						<ActionIcon
							component={Link}
							to={`${transactionNewUrl('expense')}&scan=1`}
							variant="light"
							size="lg"
							aria-label="Сканировать чек"
						>
							<TbReceipt size={20} />
						</ActionIcon>
					) : null}
				</Group>
			</AppShell.Header>
			<AppShell.Navbar>
				{narrow ? (
					<AppShell.Section p="xs">
						<Burger
							opened={mobileOpened}
							onClick={toggleMobile}
							size="sm"
							aria-label="Меню"
						/>
					</AppShell.Section>
				) : null}
				<AppShell.Section grow my="xs" component={ScrollArea} px="xs">
					<MainMenu
						mini={!narrow && !desktopOpened}
						onNavigate={closeMobile}
					/>
				</AppShell.Section>
				{isStandalone && narrow ? (
					<AppShell.Section p="xs">
						<Divider mb="xs" />
						<Group justify="space-between" wrap="nowrap">
							<PersonalLink />
							<ThemeBtn />
							<InOutLink />
						</Group>
					</AppShell.Section>
				) : null}
			</AppShell.Navbar>
			<AppShell.Main style={{ minHeight: 0 }}>
				<ScrollArea h="100%">
					<Container size="xl" p="md" pb={mobileNavOffset ? mobileNavOffset + 16 : 'md'}>
						<Outlet />
					</Container>
				</ScrollArea>
			</AppShell.Main>
			{narrow ? <MobileBottomNav hasFooter={hasFooter} /> : null}
			{hasFooter ? (
				<AppShell.Footer
					px="md"
					style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
				>
					<Box
						h="100%"
						style={{
							display: 'grid',
							gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
							alignItems: 'center',
							gap: 'var(--mantine-spacing-sm)',
						}}
					>
						<Box style={{ justifySelf: 'start', minWidth: 0 }}>
							<Template.Slot name="footer">
								<span />
							</Template.Slot>
						</Box>
						<Box style={{ justifySelf: 'center', minWidth: 0 }}>
							<Template.Slot name="footer-center" />
						</Box>
						<Box style={{ justifySelf: 'end' }} />
					</Box>
				</AppShell.Footer>
			) : null}
		</AppShell>
	);
}
