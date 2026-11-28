import { Template } from '@inccom/layouts';
import { AccountListWidget, BalanceSummaryWidget } from '@inccom/widgets';
import { DefaultAccountBar } from './default-account-bar';

export function AccountsListPage() {
	return (
		<>
			<Template.Title>Счета</Template.Title>
			<DefaultAccountBar />
			<BalanceSummaryWidget />
			<AccountListWidget />
		</>
	);
}
