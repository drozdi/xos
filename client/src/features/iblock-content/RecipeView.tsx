import {
	ActionIcon,
	Badge,
	Box,
	Button,
	Grid,
	Group,
	NumberInput,
	Stack,
	Text,
	Title,
	Tooltip,
	UnstyledButton,
} from '@mantine/core';
import { IconEdit, IconShare } from '@tabler/icons-react';
import { useState } from 'react';

import { AuthFileImage } from '@/core/api/AuthFileImage';
import type { IblockElementDetail } from '@/core/api/endpoints/iblockApi';
import { MarkdownPreview } from '@/features/markdown';

import { CONTENT_PROPS } from './contentCatalog';
import {
	fileItemsFromProperty,
	formatIngredientRow,
	formatQuantity,
	ingredientRowsFromProperty,
	ingredientScaleFactor,
	numberFromProperty,
	scalarFromProperty,
	scaleIngredientQty,
} from './propertyValues';

function userLabel(user: IblockElementDetail['created_by']): string | null {
	if (!user) {return null;}
	return user.alias || user.email || (user.id != null ? `#${user.id}` : null);
}

interface RecipeViewProps {
	data: IblockElementDetail;
	difficultyLabel?: string | null;
	onEdit?: () => void;
	onShare?: () => void;
}

export function RecipeView({ data, difficultyLabel, onEdit, onShare }: RecipeViewProps) {
	const values = data.PROPERTY_VALUES ?? {};
	const detailImage = data.detail_image;
	const coverItems = fileItemsFromProperty(values[CONTENT_PROPS.COVER]).filter(
		(item) => item.id !== detailImage?.id,
	);
	const ingredients = ingredientRowsFromProperty(values[CONTENT_PROPS.INGREDIENTS]).filter((row) =>
		formatIngredientRow(row),
	);
	const [editing, setEditing] = useState<number | null>(null);
	const [draft, setDraft] = useState<number | string>('');
	const [factor, setFactor] = useState<number | null>(null);
	const prep = numberFromProperty(values[CONTENT_PROPS.PREP_MIN]);
	const cook = numberFromProperty(values[CONTENT_PROPS.COOK_MIN]);
	const servings = numberFromProperty(values[CONTENT_PROPS.SERVINGS]);
	const difficulty = difficultyLabel || scalarFromProperty(values[CONTENT_PROPS.DIFFICULTY]);
	const author = userLabel(data.created_by);
	const editor = userLabel(data.updated_by);

	const openScale = (index: number) => {
		const qty = ingredients[index]?.QTY;
		if (qty == null || !(qty > 0)) {
			return;
		}
		setEditing(index);
		setDraft(qty);
	};

	const applyScale = () => {
		if (editing == null) {
			return;
		}
		const base = ingredients[editing]?.QTY ?? null;
		const next = typeof draft === 'number' ? draft : Number(String(draft).replace(',', '.'));
		setFactor(ingredientScaleFactor(base, Number.isNaN(next) ? null : next));
		setEditing(null);
	};

	return (
		<Stack gap="md">
			<Group justify="space-between" align="flex-start" wrap="wrap">
				<div>
					<Title order={3}>{data.name || 'Рецепт'}</Title>
					{data.preview_text ? (
						<Text size="sm" c="dimmed" mt={4}>
							{data.preview_text}
						</Text>
					) : null}
				</div>
				<Group gap="xs">
					{onShare ? (
						<Tooltip label="Поделиться">
							<ActionIcon variant="light" aria-label="Поделиться" onClick={onShare}>
								<IconShare size={18} />
							</ActionIcon>
						</Tooltip>
					) : null}
					{onEdit ? (
						<Button size="xs" leftSection={<IconEdit size={14} />} onClick={onEdit}>
							Редактировать
						</Button>
					) : null}
					{data.is_shared && !data.is_owner ? (
						<Badge variant="light" color="gray">
							Доступ для просмотра
						</Badge>
					) : null}
				</Group>
			</Group>

			{detailImage?.id ? (
				<AuthFileImage
					fileId={detailImage.id}
					alt={data.name || detailImage.name || 'Картинка'}
					mah={360}
					w="100%"
					fit="contain"
					radius="sm"
				/>
			) : null}

			{coverItems.length > 0 ? (
				<Box>
					<Text fw={600} mb="xs">
						Галерея
					</Text>
					<Group gap="sm" wrap="wrap">
						{coverItems.map((item) => (
							<AuthFileImage
								key={item.id}
								fileId={item.id}
								alt={data.name || item.name || 'gallery'}
								mah={200}
								fit="contain"
								radius="sm"
							/>
						))}
					</Group>
				</Box>
			) : null}

			<Group gap="sm" wrap="wrap">
				{prep != null ? <Badge variant="outline">Подготовка: {prep} мин</Badge> : null}
				{cook != null ? <Badge variant="outline">Готовка: {cook} мин</Badge> : null}
				{servings != null ? <Badge variant="outline">Порции: {servings}</Badge> : null}
				{difficulty ? <Badge variant="light">{difficulty}</Badge> : null}
			</Group>

			{(author || editor) && (
				<Text size="xs" c="dimmed">
					{author ? `Автор: ${author}` : null}
					{author && editor && editor !== author ? ' · ' : null}
					{editor && editor !== author ? `Изменил: ${editor}` : null}
				</Text>
			)}

			<Grid gap="lg">
				<Grid.Col span={{ base: 12, sm: 4 }}>
					<Text fw={600} mb="xs">
						Ингредиенты
					</Text>
					{ingredients.length > 0 ? (
						<Stack gap={4}>
							{ingredients.map((row, index) => {
								const canScale = row.QTY != null && row.QTY > 0;
								const scaled = scaleIngredientQty(row.QTY, factor);
								const scaledText = scaled == null ? '' : [formatQuantity(scaled), row.UNIT.trim()].filter(Boolean).join(' ');
								if (editing === index) {
									return (
										<Group key={`ing-${index}`} gap="xs" wrap="nowrap">
											<Text size="sm" style={{ flex: 1 }}>{row.NAME.trim()}</Text>
											<NumberInput
												aria-label={`Количество: ${row.NAME.trim()}`}
												value={draft}
												onChange={setDraft}
												min={0}
												w={90}
												size="xs"
												onKeyDown={(event) => {
													if (event.key === 'Enter') {
														applyScale();
													}
													if (event.key === 'Escape') {
														setEditing(null);
													}
												}}
											/>
											<Button size="xs" variant="light" onClick={applyScale}>Ок</Button>
										</Group>
									);
								}
								return (
									<Group key={`ing-${index}`} justify="space-between" wrap="nowrap" gap="sm">
										{canScale ? (
											<UnstyledButton onClick={() => openScale(index)} style={{ textAlign: 'left' }}>
												<Text size="sm">• {formatIngredientRow(row)}</Text>
											</UnstyledButton>
										) : (
											<Text size="sm">• {formatIngredientRow(row)}</Text>
										)}
										{scaledText ? <Text size="sm" fw={600}>{scaledText}</Text> : null}
									</Group>
								);
							})}
							{factor != null ? (
								<UnstyledButton onClick={() => { setFactor(null); setEditing(null); }}>
									<Text size="xs" c="dimmed">Сбросить</Text>
								</UnstyledButton>
							) : null}
						</Stack>
					) : (
						<Text size="sm" c="dimmed">
							Нет ингредиентов
						</Text>
					)}
				</Grid.Col>
				<Grid.Col span={{ base: 12, sm: 8 }}>
					<Text fw={600} mb="xs">
						Инструкция
					</Text>
					<MarkdownPreview content={data.detail_text || ''} variant="reading" />
				</Grid.Col>
			</Grid>
		</Stack>
	);
}
