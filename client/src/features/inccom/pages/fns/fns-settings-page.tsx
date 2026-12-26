import {
	useFnsAuthRequest,
	useFnsAuthVerify,
	useFnsCredentialsDelete,
	useFnsCredentialsQuery,
} from '@inccom/entities/fns';
import { Template } from '@inccom/layouts';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { Alert, Button, Group, Stack, Text, TextInput } from '@mantine/core';
import { isNotEmpty, useForm } from '@mantine/form';

export function FnsSettingsPage({ hideTitle = false }: { hideTitle?: boolean }) {
	const credentialsQuery = useFnsCredentialsQuery();
	const requestMutation = useFnsAuthRequest();
	const verifyMutation = useFnsAuthVerify();
	const deleteMutation = useFnsCredentialsDelete();

	const form = useForm({
		initialValues: {
			phone: '',
			code: '',
		},
		validate: {
			phone: isNotEmpty('Укажите телефон'),
			code: isNotEmpty('Укажите код из SMS'),
		},
	});

	async function handleRequestCode() {
		if (!form.values.phone.trim()) {
			form.setFieldError('phone', 'Укажите телефон');
			return;
		}
		form.clearFieldError('phone');
		try {
			await requestMutation.mutateAsync(form.values.phone.trim());
			notification.success('SMS', 'Код отправлен отправителем kkt.nalog');
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	async function handleVerify() {
		const result = form.validate();
		if (result.hasErrors) {
			return;
		}
		try {
			await verifyMutation.mutateAsync({
				phone: form.values.phone.trim(),
				code: form.values.code.trim(),
			});
			form.setFieldValue('code', '');
			notification.success('Сохранено', 'Телефон ФНС подтверждён');
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	async function handleDelete() {
		try {
			await deleteMutation.mutateAsync();
			form.setValues({ phone: '', code: '' });
			notification.success('Удалено', 'Привязка ФНС сброшена');
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	const configured = Boolean(credentialsQuery.data?.configured);
	const phone = credentialsQuery.data?.phone;

	return (
		<>
			{hideTitle ? null : <Template.Title>ФНС / проверка чеков</Template.Title>}
			<Stack gap="md" maw={520}>
				<Text size="sm" c="dimmed">
					Подтвердите телефон из приложения «Проверка чеков». Пароль не хранится: после SMS
					остаётся только токен обновления сессии.
				</Text>
				{credentialsQuery.isError ? (
					<Alert color="red" title="Не удалось получить статус ФНС">
						{getErrorMessage(credentialsQuery.error, 'Проверьте связь с сервером')}
						<Button
							mt="sm"
							size="xs"
							variant="light"
							onClick={() => void credentialsQuery.refetch()}
						>
							Повторить
						</Button>
					</Alert>
				) : configured ? (
					<Alert color="green" title="Привязан номер">
						{phone}
					</Alert>
				) : (
					<Alert color="yellow" title="Не настроено">
						Укажите телефон и код из SMS от kkt.nalog. После этого в расходах можно
						проверять чеки.
					</Alert>
				)}
				<Stack gap="sm">
					<TextInput
						label="Телефон"
						placeholder="+7XXXXXXXXXX"
						value={form.values.phone}
						error={form.errors.phone}
						onChange={(event) => form.setFieldValue('phone', event.currentTarget.value)}
					/>
					<Group>
						<Button
							variant="light"
							loading={requestMutation.isPending}
							onClick={() => void handleRequestCode()}
						>
							Получить код
						</Button>
					</Group>
					<TextInput
						label="Код из SMS"
						description="Приходит от kkt.nalog"
						{...form.getInputProps('code')}
					/>
					<Button loading={verifyMutation.isPending} onClick={() => void handleVerify()}>
						Подтвердить
					</Button>
					{configured ? (
						<Button
							variant="subtle"
							color="red"
							loading={deleteMutation.isPending}
							onClick={() => void handleDelete()}
						>
							Сбросить
						</Button>
					) : null}
				</Stack>
			</Stack>
		</>
	);
}
