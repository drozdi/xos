import { confirmAction } from '@/core/confirm/confirmAction';
import {
	useAccountAddUser,
	useAccountRemoveUser,
} from '@inccom/entities/account';
import type { IAccountParticipant } from '@inccom/entities/account';
import {
	ActionIcon,
	Button,
	Group,
	Stack,
	Text,
	TextInput,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { useNavigate } from 'react-router-dom';
import { TbTrash } from 'react-icons/tb';

interface AccountParticipantsPanelProps {
	accountId: number;
	participants: IAccountParticipant[];
	canManage?: boolean;
	currentUserId?: number;
}

function formatParticipantLabel(participant: IAccountParticipant): string {
	const name = participant.name?.trim() || participant.login || 'Пользователь';
	const email = participant.email?.trim();
	return email ? `${name} (${email})` : name;
}

export function AccountParticipantsPanel({
	accountId,
	participants,
	canManage = true,
	currentUserId,
}: AccountParticipantsPanelProps) {
	const navigate = useNavigate();
	const addMutation = useAccountAddUser();
	const removeMutation = useAccountRemoveUser();

	const form = useForm({
		initialValues: { email: '' },
		validate: {
			email: (value) => {
				const trimmed = value.trim();
				if (!trimmed) {return 'Введите email';}
				if (!trimmed.includes('@')) {return 'Некорректный email';}
				return null;
			},
		},
	});

	async function handleAdd(values: { email: string }) {
		await addMutation.mutateAsync({
			id: accountId,
			email: values.email.trim(),
		});
		form.reset();
	}

	function handleRemove(userId: number, label: string) {
		confirmAction({
			title: 'Удаление участника',
			message: `Участник «${label}» потеряет доступ к счёту. Его операции останутся.`,
			confirmLabel: 'Удалить',
			confirmColor: 'red',
			onConfirm: () => removeMutation.mutateAsync({ id: accountId, userId }),
		});
	}

	return (
		<Stack gap="md">
			<Text fw={600}>Участники счёта</Text>
			{participants.length ? (
				participants.map((participant) => (
					<Group key={participant.id} justify="space-between">
						<Text>{formatParticipantLabel(participant)}</Text>
						{canManage ? (
							<ActionIcon
								color="red"
								variant="subtle"
								aria-label="Убрать участника"
								onClick={() => handleRemove(participant.id, formatParticipantLabel(participant))}
								loading={removeMutation.isPending}
							>
								<TbTrash />
							</ActionIcon>
						) : null}
					</Group>
				))
			) : (
				<Text c="dimmed" size="sm">
					Участников пока нет
				</Text>
			)}
			{!canManage && currentUserId ? (
				<Button
					color="red"
					variant="light"
					onClick={() =>
						confirmAction({
							title: 'Покинуть счёт',
							message: 'Счёт станет вам недоступен. Ваши операции останутся у мастера.',
							confirmLabel: 'Покинуть',
							confirmColor: 'red',
							onConfirm: async () => {
								await removeMutation.mutateAsync({ id: accountId, userId: currentUserId });
								navigate('/accounts');
							},
						})
					}
				>
					Покинуть счёт
				</Button>
			) : null}
			{canManage ? (
			<form onSubmit={form.onSubmit(handleAdd)}>
				<Group align="flex-end">
					<TextInput
						label="Добавить по email"
						placeholder="user@example.com"
						style={{ flex: 1 }}
						{...form.getInputProps('email')}
					/>
					<Button type="submit" loading={addMutation.isPending}>
						Добавить
					</Button>
				</Group>
			</form>
			) : null}
		</Stack>
	);
}
