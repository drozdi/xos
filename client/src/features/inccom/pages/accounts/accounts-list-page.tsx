import { Template } from '@inccom/layouts';
import { AccountListWidget, BalanceSummaryWidget } from '@inccom/widgets';

export function AccountsListPage() {
	return (
		<>
			<Template.Title>Обзор</Template.Title>
			<BalanceSummaryWidget />
			<AccountListWidget />
		</>
	);
}
