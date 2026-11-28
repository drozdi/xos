import {
	ActionIcon,
	Alert,
	Box,
	Button,
	Group,
	Loader,
	Modal,
	ScrollArea,
	SegmentedControl,
	Stack,
	Text,
	TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
	IconArrowLeft,
	IconCalendar,
	IconDownload,
	IconFilePlus,
	IconPencil,
	IconReplace,
	IconSettings,
	IconUsers,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { notifyApiError } from '@/core/api/apiError';
import { apiClient } from '@/core/api/client';
import { pkbApi } from '@/core/api/endpoints/pkbApi';
import dayjs from 'dayjs';
import { queryKeys } from '@/core/api/queryKeys';

import { BacklinksPanel } from '@/features/pkb/components/BacklinksPanel';

import { BookmarksPanel } from '@/features/pkb/components/BookmarksPanel';

import { GraphView } from '@/features/pkb/components/GraphView';

import { IndexStaleIndicator } from '@/features/pkb/components/IndexStaleIndicator';

import { NewFromTemplateModal } from '@/features/pkb/components/NewFromTemplateModal';

import { NoteEditorPanel } from '@/features/pkb/components/NoteEditorPanel';

import { SearchReplaceModal } from '@/features/pkb/components/SearchReplaceModal';

import { VaultFileTree } from '@/features/pkb/components/VaultFileTree';

import { VaultSearchBar } from '@/features/pkb/components/VaultSearchBar';

import { ShareVaultModal } from '@/features/pkb/ShareVaultModal';

import { VaultSettingsModal } from '@/features/pkb/VaultSettingsModal';

import { resolveDailyNotePath } from '@/features/pkb/dailyNotes';

import { usePkbUiPrefs } from '@/features/pkb/hooks/usePkbUiPrefs';

interface VaultWorkspacePageProps {
	vaultId: number;
	initialNotePath?: string | null;
	onBack: () => void;
	onVaultMissing?: () => void;
}

type WorkspaceView = 'editor' | 'graph';

const RIGHT_PANEL_WIDTH = 240;

function isMarkdownFile(path: string): boolean {
	return /\.(md|mdc|markdown|mdown)$/i.test(path);
}

function expandFoldersForPath(path: string): string[] {
	const parts = path.split('/');
	const folders = [''];
	for (let index = 0; index < parts.length - 1; index += 1) {
		folders.push(parts.slice(0, index + 1).join('/'));
	}
	return folders;
}

export function VaultWorkspacePage({
	vaultId,
	initialNotePath = null,
	onBack,
	onVaultMissing,
}: VaultWorkspacePageProps) {
	const [selectedPath, setSelectedPath] = useState<string | null>(initialNotePath);
	const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set(['']));
	const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('editor');
	const [shareOpened, setShareOpened] = useState(false);
	const [settingsOpened, setSettingsOpened] = useState(false);
	const [templateOpened, setTemplateOpened] = useState(false);
	const [searchReplaceOpened, setSearchReplaceOpened] = useState(false);
	const [vaultRenameOpened, setVaultRenameOpened] = useState(false);
	const [vaultRenameName, setVaultRenameName] = useState('');
	const queryClient = useQueryClient();
	const { sidebarWidth, setSidebarWidth } = usePkbUiPrefs();
	const dragging = useRef(false);
	const dragStartX = useRef(0);
	const dragStartWidth = useRef(0);

	const vaultQuery = useQuery({
		queryKey: queryKeys.pkb.vault(vaultId),
		queryFn: () => pkbApi.vault(vaultId),
		retry: false,
	});

	useEffect(() => {
		if (!vaultQuery.isError) {
			return;
		}
		onVaultMissing?.();
	}, [vaultQuery.isError, onVaultMissing]);

	const vaultReady = vaultQuery.isSuccess;

	const treeQuery = useQuery({
		queryKey: queryKeys.pkb.fileTreeLevel(vaultId, ''),
		queryFn: () => pkbApi.fileTree(vaultId, undefined, 1),
		enabled: vaultReady,
	});

	const treeNodes = useMemo(() => {
		const root = treeQuery.data;
		if (!root) {
			return [];
		}
		return root.children ?? (root.type === 'folder' ? [] : [root]);
	}, [treeQuery.data]);

	const editorPath = selectedPath && isMarkdownFile(selectedPath) ? selectedPath : null;

	const handleNavigateNote = useCallback((path: string) => {
		setSelectedPath(path);
		setWorkspaceView('editor');
		setExpandedPaths((prev) => {
			const next = new Set(prev);
			for (const folder of expandFoldersForPath(path)) {
				next.add(folder);
			}
			return next;
		});
	}, []);

	useEffect(() => {
		if (!initialNotePath) {
			return;
		}
		handleNavigateNote(initialNotePath);
	}, [handleNavigateNote, initialNotePath, vaultId]);

	const dailyNoteMutation = useMutation({
		mutationFn: async () => {
			const path = resolveDailyNotePath(vaultQuery.data?.config);
			try {
				await pkbApi.fileContent(vaultId, path);
			} catch {
				const slash = path.lastIndexOf('/');
				if (slash > 0) {
					await pkbApi.createFolder(vaultId, path.slice(0, slash)).catch(() => undefined);
				}
				await pkbApi.putFileContent(vaultId, path, '');
			}
			return path;
		},
		onSuccess: async (path) => {
			await queryClient.invalidateQueries({ queryKey: queryKeys.pkb.fileTreeAll(vaultId) });
			await queryClient.invalidateQueries({ queryKey: queryKeys.pkb.notes(vaultId) });
			handleNavigateNote(path);
		},
	});

	const canWrite = vaultQuery.data?.permissions?.can_write ?? false;
	const canUpdate = vaultQuery.data?.permissions?.can_update ?? false;
	const templatesFolder = vaultQuery.data?.config?.templatesFolder ?? 'Templates';

	const renameFileMutation = useMutation({
		mutationFn: ({ fromPath, toPath }: { fromPath: string; toPath: string }) =>
			pkbApi.renameFile(vaultId, fromPath, toPath),
		onSuccess: async (entry, { fromPath }) => {
			await queryClient.invalidateQueries({ queryKey: queryKeys.pkb.fileTreeAll(vaultId) });
			await queryClient.invalidateQueries({ queryKey: queryKeys.pkb.notes(vaultId) });
			if (selectedPath === fromPath || selectedPath?.startsWith(`${fromPath}/`)) {
				const nextPath =
					selectedPath === fromPath
						? entry.path
						: `${entry.path}${selectedPath!.slice(fromPath.length)}`;
				setSelectedPath(nextPath);
			}
			notifications.show({ color: 'green', message: 'Переименовано' });
		},
		onError: (error) => notifyApiError(error, 'Не удалось переименовать'),
	});

	const renameVaultMutation = useMutation({
		mutationFn: (name: string) => pkbApi.updateVault(vaultId, { name }),
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: queryKeys.pkb.vault(vaultId) });
			await queryClient.invalidateQueries({ queryKey: queryKeys.pkb.vaults });
			setVaultRenameOpened(false);
			notifications.show({ color: 'green', message: 'Пространство переименовано' });
		},
		onError: (error) => notifyApiError(error, 'Не удалось переименовать пространство'),
	});

	const exportMutation = useMutation({
		mutationFn: () => pkbApi.exportVault(vaultId),
		onSuccess: (blob) => {
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement('a');
			anchor.href = url;
			anchor.download = `${vaultQuery.data?.slug ?? 'vault'}-export.zip`;
			anchor.click();
			URL.revokeObjectURL(url);
			notifications.show({ color: 'green', message: 'ZIP экспортирован' });
		},
		onError: (error) => notifyApiError(error, 'Не удалось экспортировать vault'),
	});

	const handleRenameFile = useCallback(
		async (fromPath: string, toPath: string) => {
			await renameFileMutation.mutateAsync({ fromPath, toPath });
		},
		[renameFileMutation],
	);

	const openVaultRename = () => {
		setVaultRenameName(vaultQuery.data?.name ?? '');
		setVaultRenameOpened(true);
	};

	const handleToggleFolder = (path: string) => {
		setExpandedPaths((prev) => {
			const next = new Set(prev);
			if (next.has(path)) {
				next.delete(path);
			} else {
				next.add(path);
			}
			return next;
		});
	};

	const handleResizePointerDown = useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			event.preventDefault();
			dragging.current = true;
			dragStartX.current = event.clientX;
			dragStartWidth.current = sidebarWidth;
			event.currentTarget.setPointerCapture(event.pointerId);
		},
		[sidebarWidth],
	);

	const handleResizePointerMove = useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			if (!dragging.current) {
				return;
			}
			const delta = event.clientX - dragStartX.current;
			setSidebarWidth(dragStartWidth.current + delta);
		},
		[setSidebarWidth],
	);

	const handleResizePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
		dragging.current = false;
		event.currentTarget.releasePointerCapture(event.pointerId);
	}, []);

	return (
		<Box
			style={{
				position: 'absolute',
				inset: 0,
				display: 'flex',
				flexDirection: 'column',
				minHeight: 0,
				overflow: 'hidden',
			}}
		>
		<Stack gap={0} h="100%" style={{ minHeight: 0, overflow: 'hidden' }}>
			<Group px="md" py="xs" justify="space-between" wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
				<Group gap="sm" wrap="nowrap">
					<Button
						variant="subtle"
						size="compact-sm"
						leftSection={<IconArrowLeft size={16} />}
						onClick={onBack}
					>
						Назад
					</Button>
					<Text fw={600}>{vaultQuery.data?.name ?? 'Vault'}</Text>
					{canWrite ? (
						<>
							<Button
								size="compact-xs"
								variant="subtle"
								onClick={() => {
									const path = `Daily/${dayjs().format('YYYY-MM-DD')}.md`;
									void pkbApi
										.putFileContent(vaultId, path, `# ${dayjs().format('DD.MM.YYYY')}\n\n`)
										.then(() => setSelectedPath(path));
								}}
							>
								Сегодня
							</Button>
							<Button
								size="compact-xs"
								variant="subtle"
								onClick={() => {
									const path = 'Templates/Встреча.md';
									void pkbApi
										.putFileContent(
											vaultId,
											path,
											'# Встреча\n\n- Участники:\n- Решения:\n- Дальше:\n',
										)
										.then(() => setSelectedPath(path));
								}}
							>
								Встреча
							</Button>
							<Button
								size="compact-xs"
								variant="subtle"
								onClick={() => {
									const email = window.prompt('Email читателя');
									if (!email?.trim()) {
										return;
									}
									void apiClient.post(`/api/pkb/vaults/${vaultId}/members`, {
										email: email.trim(),
										role: 'reader',
									});
								}}
							>
								Читатель
							</Button>
						</>
					) : null}
					{canUpdate ? (
						<ActionIcon
							variant="subtle"
							size="sm"
							aria-label="Переименовать пространство"
							onClick={openVaultRename}
						>
							<IconPencil size={14} />
						</ActionIcon>
					) : null}
				</Group>

				<VaultSearchBar vaultId={vaultId} onNavigateNote={handleNavigateNote} />

				<Group gap="sm" wrap="nowrap">
					<Button
						size="compact-xs"
						variant="light"
						leftSection={<IconCalendar size={14} />}
						onClick={() => dailyNoteMutation.mutate()}
						loading={dailyNoteMutation.isPending}
						disabled={!canWrite}
					>
						Сегодня
					</Button>
					{canWrite ? (
						<Button
							size="compact-xs"
							variant="light"
							leftSection={<IconFilePlus size={14} />}
							onClick={() => setTemplateOpened(true)}
						>
							Шаблон
						</Button>
					) : null}
					<Button
						size="compact-xs"
						variant="light"
						leftSection={<IconReplace size={14} />}
						onClick={() => setSearchReplaceOpened(true)}
					>
						Замена
					</Button>
					<Button
						size="compact-xs"
						variant="light"
						leftSection={<IconDownload size={14} />}
						onClick={() => exportMutation.mutate()}
						loading={exportMutation.isPending}
					>
						Экспорт
					</Button>
					{canUpdate ? (
						<Button
							size="compact-xs"
							variant="light"
							leftSection={<IconSettings size={14} />}
							onClick={() => setSettingsOpened(true)}
						>
							Настройки
						</Button>
					) : null}
					<IndexStaleIndicator
						vaultId={vaultId}
						canRebuildIndex={vaultQuery.data?.permissions?.can_rebuild_index ?? false}
					/>
					{vaultQuery.data?.permissions?.can_manage_members ? (
						<Button
							size="compact-xs"
							variant="light"
							leftSection={<IconUsers size={14} />}
							onClick={() => setShareOpened(true)}
						>
							Доступ
						</Button>
					) : null}
					<SegmentedControl
						size="xs"
						value={workspaceView}
						onChange={(value) => setWorkspaceView(value as WorkspaceView)}
						data={[
							{ label: 'Редактор', value: 'editor' },
							{ label: 'Граф', value: 'graph' },
						]}
					/>
				</Group>
			</Group>

			<Group align="stretch" gap={0} flex={1} wrap="nowrap" style={{ minHeight: 0, overflow: 'hidden' }}>
				<Box
					w={sidebarWidth}
					style={{
						position: 'relative',
						borderRight: '1px solid var(--mantine-color-default-border)',
						minHeight: 0,
						flexShrink: 0,
					}}
				>
					<ScrollArea h="100%" p="xs">
						<BookmarksPanel vaultId={vaultId} onNavigateNote={handleNavigateNote} />
						{treeQuery.isLoading ? (
							<Group justify="center" py="md">
								<Loader size="sm" />
							</Group>
						) : treeQuery.isError ? (
							<Alert color="red" title="Ошибка">
								Не удалось загрузить дерево файлов
							</Alert>
						) : (
							<VaultFileTree
								vaultId={vaultId}
								nodes={treeNodes}
								selectedPath={selectedPath}
								onSelectFile={setSelectedPath}
								onToggleFolder={handleToggleFolder}
								expandedPaths={expandedPaths}
								canEdit={canWrite}
								onRename={handleRenameFile}
							/>
						)}
					</ScrollArea>
					<Box
						onPointerDown={handleResizePointerDown}
						onPointerMove={handleResizePointerMove}
						onPointerUp={handleResizePointerUp}
						onPointerCancel={handleResizePointerUp}
						style={{
							position: 'absolute',
							top: 0,
							bottom: 0,
							right: -3,
							width: 6,
							cursor: 'col-resize',
							zIndex: 5,
						}}
					/>
				</Box>

				<Box flex={1} h="100%" style={{ minHeight: 0, minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
					{workspaceView === 'graph' ? (
						<Box flex={1} h="100%" mih={0} style={{ overflow: 'hidden' }}>
							{vaultReady ? (
								<GraphView vaultId={vaultId} onNavigateNote={handleNavigateNote} />
							) : vaultQuery.isLoading ? (
								<Stack align="center" justify="center" h="100%">
									<Loader size="sm" />
								</Stack>
							) : (
								<Alert color="red" title="Vault не найден" m="md">
									Не удалось загрузить vault #{vaultId}. Вернитесь к списку vault.
								</Alert>
							)}
						</Box>
					) : selectedPath && !editorPath ? (
						<Stack gap="xs" p="md">
							<Text size="sm" c="dimmed">
								{selectedPath}
							</Text>
							<Text c="dimmed">Редактор доступен только для файлов .md и .mdc</Text>
						</Stack>
					) : (
						<NoteEditorPanel
							vaultId={vaultId}
							filePath={editorPath}
							canWrite={canWrite}
							pluginIds={vaultQuery.data?.plugins ?? []}
							onWikilinkNavigate={handleNavigateNote}
						/>
					)}
				</Box>

				<Box
					w={RIGHT_PANEL_WIDTH}
					style={{
						borderLeft: '1px solid var(--mantine-color-default-border)',
						minHeight: 0,
						flexShrink: 0,
					}}
				>
					<ScrollArea h="100%" type="auto" offsetScrollbars>
						<BacklinksPanel
							vaultId={vaultId}
							notePath={editorPath}
							onNavigateNote={handleNavigateNote}
						/>
					</ScrollArea>
				</Box>
			</Group>

			{vaultQuery.data ? (
				<VaultSettingsModal
					vault={vaultQuery.data}
					opened={settingsOpened}
					onClose={() => setSettingsOpened(false)}
				/>
			) : null}

			{vaultQuery.data?.permissions?.can_manage_members ? (
				<ShareVaultModal
					vaultId={vaultId}
					opened={shareOpened}
					canManageMembers
					onClose={() => setShareOpened(false)}
				/>
			) : null}

			<NewFromTemplateModal
				vaultId={vaultId}
				templatesFolder={templatesFolder}
				opened={templateOpened}
				onClose={() => setTemplateOpened(false)}
				onCreated={handleNavigateNote}
			/>

			<SearchReplaceModal
				vaultId={vaultId}
				opened={searchReplaceOpened}
				onClose={() => setSearchReplaceOpened(false)}
				canWrite={canWrite}
			/>

			<Modal
				opened={vaultRenameOpened}
				onClose={() => setVaultRenameOpened(false)}
				title="Переименовать пространство"
				centered
				withinPortal={false}
			>
				<Stack gap="sm">
					<TextInput
						label="Название"
						value={vaultRenameName}
						onChange={(event) => setVaultRenameName(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter' && vaultRenameName.trim()) {
								renameVaultMutation.mutate(vaultRenameName.trim());
							}
						}}
						data-autofocus
					/>
					<Group justify="flex-end">
						<Button variant="default" onClick={() => setVaultRenameOpened(false)}>
							Отмена
						</Button>
						<Button
							loading={renameVaultMutation.isPending}
							disabled={!vaultRenameName.trim()}
							onClick={() => renameVaultMutation.mutate(vaultRenameName.trim())}
						>
							Сохранить
						</Button>
					</Group>
				</Stack>
			</Modal>
		</Stack>
		</Box>
	);
}
