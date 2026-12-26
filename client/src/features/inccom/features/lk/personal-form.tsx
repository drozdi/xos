import { useStoreUserProfile } from '@inccom/entities/user';
import { Template } from '@inccom/layouts';
import { Loading } from '@inccom/shared/ui';
import { Button, Group, PasswordInput, Stack, TextInput, Title } from '@mantine/core';
import { isEmail, isNotEmpty, useForm } from '@mantine/form';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

type ProfileFormValues = {
	second_name: string;
	first_name: string;
	patronymic: string;
	email: string;
};

type PasswordFormValues = {
	old_password: string;
	password: string;
	confirm_password: string;
};

export function PersonalForm({ part = 'all' }: { part?: 'all' | 'profile' | 'password' }) {
	const storeUserProfile = useStoreUserProfile();
	const { isLoading, userData } = storeUserProfile;
	const navigate = useNavigate();

	const profileForm = useForm<ProfileFormValues>({
		mode: 'uncontrolled',
		initialValues: {
			second_name: '',
			first_name: '',
			patronymic: '',
			email: '',
		},
		validate: {
			second_name: isNotEmpty('Заполните фамилию'),
			first_name: isNotEmpty('Заполните имя'),
			email: isEmail('Введите корректный email'),
		},
	});

	const passwordForm = useForm<PasswordFormValues>({
		mode: 'uncontrolled',
		initialValues: {
			old_password: '',
			password: '',
			confirm_password: '',
		},
		validate: {
			old_password: isNotEmpty('Укажите текущий пароль'),
			password: (value) =>
				value.length < 6 ? 'Пароль должен быть не короче 6 символов' : null,
			confirm_password: (value, values) =>
				value !== values.password ? 'Пароли не совпадают' : null,
		},
	});

	async function handleSaveProfile(values: ProfileFormValues) {
		if (!userData) {
			return;
		}
		await storeUserProfile.update({
			...userData,
			...values,
			alias: userData.alias || values.first_name,
		});
	}

	async function handleSaveProfileNavigate(values: ProfileFormValues) {
		await handleSaveProfile(values);
		navigate('/');
	}

	async function handleChangePassword(values: PasswordFormValues) {
		const ok = await storeUserProfile.updatePassword(
			values.old_password,
			values.password,
		);
		if (ok) {
			passwordForm.reset();
		}
	}

	useEffect(() => {
		if (userData) {
			profileForm.setValues({
				second_name: userData.second_name ?? '',
				first_name: userData.first_name ?? '',
				patronymic: userData.patronymic ?? '',
				email: userData.email ?? '',
			});
		}
	}, [userData]);

	useEffect(() => {
		void storeUserProfile.load(true);
	}, []);

	return (
		<Loading active={isLoading} keepMounted>
			<Stack gap="xl">
				{part === 'password' ? null : <Stack
					component="form"
					gap="md"
					onSubmit={(event) => {
						event.preventDefault();
						profileForm.onSubmit(handleSaveProfile)();
					}}
				>
					<Title order={3} size="h4">
						Личные данные
					</Title>
					<TextInput
						label="Фамилия"
						placeholder="Фамилия"
						required
						{...profileForm.getInputProps('second_name')}
					/>
					<TextInput
						label="Имя"
						placeholder="Имя"
						required
						{...profileForm.getInputProps('first_name')}
					/>
					<TextInput
						label="Отчество"
						placeholder="Отчество"
						{...profileForm.getInputProps('patronymic')}
					/>
					<TextInput
						label="Email"
						type="email"
						placeholder="Email"
						required
						{...profileForm.getInputProps('email')}
					/>
					<Template.Footer>
						<Group>
							<Button
								color="green"
								loading={isLoading}
								onClick={() =>
									profileForm.onSubmit(handleSaveProfileNavigate)()
								}
							>
								Сохранить
							</Button>
							<Button
								type="submit"
								loading={isLoading}
								onClick={() => profileForm.onSubmit(handleSaveProfile)()}
							>
								Применить
							</Button>
						</Group>
					</Template.Footer>
				</Stack>}

				{part === 'profile' ? null : <Stack
					component="form"
					gap="md"
					onSubmit={(event) => {
						event.preventDefault();
						passwordForm.onSubmit(handleChangePassword)();
					}}
				>
					<Title order={3} size="h4">
						Смена пароля
					</Title>
					<PasswordInput
						label="Текущий пароль"
						placeholder="Текущий пароль"
						required
						autoComplete="current-password"
						{...passwordForm.getInputProps('old_password')}
					/>
					<PasswordInput
						label="Новый пароль"
						placeholder="Новый пароль"
						required
						autoComplete="new-password"
						{...passwordForm.getInputProps('password')}
					/>
					<PasswordInput
						label="Подтверждение пароля"
						placeholder="Подтверждение пароля"
						required
						autoComplete="new-password"
						{...passwordForm.getInputProps('confirm_password')}
					/>
					<Group>
						<Button type="submit" loading={isLoading}>
							Изменить пароль
						</Button>
					</Group>
				</Stack>}
			</Stack>
		</Loading>
	);
}
