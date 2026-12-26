import { ProtectedRoute } from '@inccom/features/auth/protected-route';

import {

	AccountCreatePage,

	AccountDetailPage,

} from '@inccom/pages/accounts';

import { SignInPage } from '@inccom/pages/auth/sign-in-page';

import { SignOutPage } from '@inccom/pages/auth/sign-out-page';

import { SignUpPage } from '@inccom/pages/auth/sign-up-page';

import { CategoriesPage } from '@inccom/pages/categories/categories-page';

import { DictionariesPage } from '@inccom/pages/dictionaries';

import { BudgetPage } from '@inccom/pages/budget/budget-page';
import { SearchPage } from '@inccom/pages/search';
import { ReportsPage } from '@inccom/pages/reports/reports-page';
import { SettingsPage } from '@inccom/pages/settings/settings-page';
import { ItemFormPage } from '@inccom/pages/items';

import { MainPage } from '@inccom/pages/main-page';

import {

	TransactionCreatePage,
	LegacyTransactionCreateRedirect,

	TransactionEditPage,

	TransactionsListPage,

	LegacyTransferCreateRedirect,
	TransferEditPage,

} from '@inccom/pages/transactions';

import { AuthLayout, MainLayout } from '@inccom/layouts';

import { Navigate, Outlet, useLocation, useParams, useRoutes, useSearchParams } from 'react-router-dom';

function LegacyAccountRedirect() {
	const { id } = useParams();
	return <Navigate to={`/accounts/${id}`} replace />;
}

function LegacyJournalAccountRedirect() {
	const { id } = useParams();
	return <Navigate to={`/journal?account=${id}`} replace />;
}

function LegacyJournalRedirect() {
	const [params] = useSearchParams();
	const next = new URLSearchParams(params);
	const accountId = next.get('accountId');
	if (accountId && !next.get('account')) {
		next.set('account', accountId);
	}
	next.delete('accountId');
	const query = next.toString();
	return <Navigate to={query ? `/journal?${query}` : '/journal'} replace />;
}

function LegacyCategoryRedirect() {
	const { id } = useParams();
	return <Navigate to={`/dictionaries/categories/${id}`} replace />;
}

function LegacyOperationNewRedirect() {
	const location = useLocation();
	const [params] = useSearchParams();
	const next = new URLSearchParams(params);
	const accountId = next.get('accountId') ?? next.get('fromAccountId');
	if (accountId && !next.get('account')) {
		next.set('account', accountId);
	}
	next.delete('accountId');
	next.delete('fromAccountId');
	if (location.pathname.includes('transfer')) {
		next.set('type', 'transfer');
	}
	const query = next.toString();
	return <Navigate to={query ? `/operation/new?${query}` : '/operation/new'} replace />;
}

function LegacyOperationEditRedirect() {
	const { id } = useParams();
	return <Navigate to={`/operation/${id}/edit`} replace />;
}

function LegacyTransferEditRedirect() {
	const { id } = useParams();
	return <Navigate to={`/transfer/${id}/edit`} replace />;
}

export function AppRouters() {

	const routesElement = useRoutes([

		{

			path: '/auth',

			element: <AuthLayout />,

			children: [

				{

					path: '',

					element: <Navigate to="/auth/sign-in" />,

				},

				{

					path: 'sign-in',

					element: <SignInPage />,

				},

				{

					path: 'sign-up',

					element: <SignUpPage />,

				},

				{

					path: 'sign-out',

					element: <SignOutPage />,

				},

			],

		},

		{

			path: '/',

			element: (

				<ProtectedRoute>

					<MainLayout />

				</ProtectedRoute>

			),

			children: [

				{

					path: '',

					element: <MainPage />,

				},

				{ path: 'lk', element: <Navigate to="/settings?section=profile" replace /> },
				{ path: 'fns', element: <Navigate to="/settings?section=receipts" replace /> },
				{ path: 'settings', element: <SettingsPage /> },
				{ path: 'budget', element: <BudgetPage /> },
				{ path: 'reports', element: <ReportsPage /> },
				{ path: 'journal', element: <TransactionsListPage /> },
				{ path: 'search', element: <SearchPage /> },

				{

					path: 'accounts',

					element: <Outlet />,

					children: [

						{ path: '', element: <Navigate to="/" replace /> },

						{ path: 'new', element: <AccountCreatePage /> },

						{ path: ':id', element: <AccountDetailPage /> },

						{

							path: ':id/transactions',

							element: <Outlet />,

							children: [

								{ path: '', element: <LegacyJournalAccountRedirect /> },

								{
									path: 'new',
									element: <LegacyTransactionCreateRedirect />,
								},

							],

						},

						{ path: ':id/transfers/new', element: <LegacyTransferCreateRedirect /> },

						{ path: ':id/categories', element: <CategoriesPage /> },

					],

				},

				{
					path: 'operation',
					element: <Outlet />,
					children: [
						{ path: 'new', element: <TransactionCreatePage /> },
						{ path: ':id/edit', element: <TransactionEditPage /> },
					],
				},
				{
					path: 'transfer/:id/edit',
					element: <TransferEditPage />,
				},
				{
					path: 'transactions',
					element: <Outlet />,
					children: [
						{ path: '', element: <LegacyJournalRedirect /> },
						{ path: 'new', element: <LegacyOperationNewRedirect /> },
						{ path: ':id/edit', element: <LegacyOperationEditRedirect /> },
					],
				},
				{

					path: 'transfers',

					element: <Outlet />,

					children: [

						{ path: 'new', element: <LegacyOperationNewRedirect /> },

						{ path: ':id/edit', element: <LegacyTransferEditRedirect /> },

					],

				},

				{
					path: 'dictionaries',
					element: <Outlet />,
					children: [
						{ path: '', element: <Navigate to="/dictionaries/categories" replace /> },
						{ path: 'categories', element: <DictionariesPage activeTab="categories" /> },
						{ path: 'categories/:id', element: <DictionariesPage activeTab="categories" /> },
						{ path: 'items', element: <DictionariesPage activeTab="items" /> },
						{ path: 'items/new', element: <ItemFormPage /> },
						{ path: 'items/:id', element: <ItemFormPage /> },
					],
				},

				{
					path: 'items',
					element: <Outlet />,
					children: [
						{ path: '', element: <Navigate to="/dictionaries/items" replace /> },
						{ path: 'new', element: <ItemFormPage /> },
						{ path: ':id', element: <ItemFormPage /> },
					],
				},

				{

					path: 'item-categories',

					element: <Navigate to="/categories" replace />,

				},

				{

					path: 'categories',

					element: <Outlet />,

					children: [

						{ path: '', element: <Navigate to="/dictionaries/categories" replace /> },

						{ path: ':id', element: <LegacyCategoryRedirect /> },

					],

				},

				{ path: 'account', element: <Navigate to="/" replace /> },
				{ path: '*', element: <Navigate to="/" replace /> },

				{ path: 'account/new', element: <Navigate to="/accounts/new" replace /> },

				{
					path: 'account/:id',
					element: <LegacyAccountRedirect />,
				},

			],

		},

	]);

	return routesElement;

}

