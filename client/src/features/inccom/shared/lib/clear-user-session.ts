import { useStoreAccounts } from '@inccom/entities/account/model/store';
import { useStoreCategories } from '@inccom/entities/transaction-category/model/store';
import { useStoreUserProfile } from '@inccom/entities/user/model/store-profile';
import { queryClient } from '@inccom/shared/api/query-client';

export function clearUserSession() {
	queryClient.clear();
	useStoreUserProfile.getState().reset();
	useStoreAccounts.setState({
		list: [],
		isLoading: false,
		error: '',
	});
	useStoreCategories.setState({
		list: [],
		loadedAccountIds: [],
		isLoading: false,
		error: '',
	});
}
