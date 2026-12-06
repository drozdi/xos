import { useEnumsTypeCategory } from '@inccom/entities/transaction-category';
import { CategotyAdd } from '@inccom/features/category/add';
import { CategoryList } from '@inccom/features/category/list';
import { Template } from '@inccom/layouts';
import { SegmentedControl } from '@mantine/core';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';

const shortLabels: Record<string, string> = {
	expense: 'Расход',
	income: 'Доход',
};

export function CategoriesPage() {
	const { id } = useParams();
	const enumsTypeCategory = useEnumsTypeCategory();
	const data = useMemo(
		() =>
			enumsTypeCategory.dataSelect
				.filter((item) => !item.disabled)
				.map((item) => ({
					...item,
					label: shortLabels[item.value] ?? item.label,
				})),
		[enumsTypeCategory.dataSelect],
	);
	const [type, setType] = useState<string>(data[0]?.value as string);

	return (
		<>
			<Template.Title>Статьи</Template.Title>
			<Template slot="header">
				<SegmentedControl
					size="xs"
					radius="xl"
					color={type === 'income' ? 'teal' : 'red'}
					data={data}
					value={type}
					onChange={setType}
				/>
			</Template>
			<CategotyAdd mt="md" account_id={Number(id)} type={type} />
			<CategoryList mt="md" account_id={Number(id)} type={type} />
		</>
	);
}
