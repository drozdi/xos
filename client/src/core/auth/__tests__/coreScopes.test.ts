import { beforeEach, describe, expect, it } from 'vitest';

import {
	checkHasScope,
	extractRolePrefixFromScope,
	getCanScope,
	getLevelScope,
	joinLevel,
	joinScopes,
	resetScopes,
	setLevelScopes,
	setMapScopes,
} from '@/core/auth/coreScopes';
import { resetUserRoles, setUserRoles } from '@/core/auth/coreRoles';

describe('coreScopes', () => {
	beforeEach(() => {
		resetScopes();
		resetUserRoles();
	});

	it('resolves level scopes with bitwise OR along path', () => {
		setLevelScopes({
			app: 1,
			'app.users': 2,
		});

		expect(getLevelScope('app.users.read')).toBe(3);
	});

	it('joinLevel merges additional levels', () => {
		setLevelScopes({ app: 1 });
		joinLevel({ 'app.write': 4 });

		expect(getLevelScope('app.write')).toBe(5);
	});

	it('resolves can_ scopes from nested app map', () => {
		setMapScopes({
			main: {
				users: {
					can_read: 1,
					can_write: 2,
				},
			},
		});

		expect(getCanScope('can_read.main.users')).toBe(1);
		expect(getCanScope('can_write.main.users')).toBe(2);
	});

	it('checkHasScope requires both level and can flags', () => {
		setLevelScopes({ read: 1, 'read.app': 1 });
		setMapScopes({
			app: {
				users: { can_read: 1 },
			},
		});

		expect(checkHasScope('can_read.app.users')).toBe(true);
		expect(checkHasScope('can_write.app.users')).toBe(false);
	});

	it('checkHasScope supports negation prefix', () => {
		setLevelScopes({ read: 0 });
		setMapScopes({ app: { can_read: 0 } });

		expect(checkHasScope('!can_read.app')).toBe(true);
	});

	it('checkHasScope bypasses scope checks for full app access role', () => {
		setUserRoles(['ROLE_MAIN_ROOT']);
		setLevelScopes({ 'read.main': 0 });
		setMapScopes({ main: { can_read: 1 } });

		expect(checkHasScope('can_read.main')).toBe(true);
		resetUserRoles();
	});

	it('extractRolePrefixFromScope returns first path segment', () => {
		expect(extractRolePrefixFromScope('can_read.main.user')).toBe('main');
	});

	it('resets scopes and cache on logout flow', () => {
		setLevelScopes({ app: 1 });
		setMapScopes({ app: { can_read: 1 } });
		resetScopes();

		expect(getLevelScope('app.read')).toBe(0);
		expect(getCanScope('can_read.app')).toBe(0);
	});

	it('reads bit from map-access objects', () => {
		joinScopes('main', {
			user: {
				can_update: { bit: 4, title: 'Изменение' },
				can_password: { bit: 128, title: 'Пароль' },
			},
		});

		expect(getCanScope('can_update.main.user')).toBe(4);
		expect(getCanScope('can_password.main.user')).toBe(128);
	});

	it('joinScopes stores nested can_ keys per app', () => {
		joinScopes('settings', {
			profile: {
				can_edit: 1,
				nested: { can_view: 2 },
			},
		});

		expect(getCanScope('can_edit.settings.profile')).toBe(1);
		expect(getCanScope('can_view.settings.profile.nested')).toBe(2);
	});
});
