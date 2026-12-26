import { useItemCreate, useItemQuery, useItemUpdate } from '@inccom/entities/item';
import { defaultItem } from '@inccom/entities/item/model/defaults';
import { Template } from '@inccom/layouts';
import {
	Button,
	Group,
	Loader,
	Stack,
	TextInput,
	Textarea,
} from '@mantine/core';
import { isNotEmpty, useForm } from '@mantine/form';
import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

export function ItemFormPage() {
	const { id } = useParams();
	const itemId =
		id && !Number.isNaN(Number(id)) ? Number(id) : undefined;
	const isEdit = itemId !== undefined && itemId > 0;
	const navigate = useNavigate();

	const { data: item, isLoading } = useItemQuery(itemId);
	const createMutation = useItemCreate();
	const updateMutation = useItemUpdate();

	const form = useForm({
		initialValues: {
			name: defaultItem.name,
			description: defaultItem.description ?? '',
			unit: defaultItem.unit ?? '',
		},
		validate: {
			name: isNotEmpty('Введите название'),
		},
	});

	useEffect(() => {
		if (item && isEdit) {
			form.setValues({
				name: item.name,
				description: item.description ?? '',
				unit: item.unit ?? '',
			});
		}
	}, [item, isEdit]);

	async function handleSubmit(values: typeof form.values) {
		const payload = {
			name: values.name,
			description: values.description || null,
			unit: values.unit || null,
		};

		if (isEdit && itemId) {
			await updateMutation.mutateAsync({ id: itemId, ...payload });
		} else {
			await createMutation.mutateAsync(payload);
		}
		navigate('/items');
	}

	if (isEdit && isLoading) {
		return <Loader />;
	}

	return (
		<>
			<Template.Title>{isEdit ? 'Редактирование товара' : 'Новый товар'}</Template.Title>
			<Stack gap="md" maw={480}>
				<TextInput
					aria-label="Название"
					placeholder="Название"
					required
					{...form.getInputProps('name')}
				/>
				<Textarea
					aria-label="Описание"
					placeholder="Описание"
					{...form.getInputProps('description')}
				/>
				<TextInput
					aria-label="Ед. изм."
					placeholder="Ед. изм."
					{...form.getInputProps('unit')}
				/>
				<Group>
					<Button
						onClick={() => form.onSubmit(handleSubmit)()}
						loading={createMutation.isPending || updateMutation.isPending}
					>
						Сохранить
					</Button>
					<Button variant="default" onClick={() => navigate('/dictionaries/items')}>
						Отмена
					</Button>
				</Group>
			</Stack>
		</>
	);
}
