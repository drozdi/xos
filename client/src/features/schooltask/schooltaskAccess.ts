import { useMemo } from 'react';

import { useAuthStore } from '@/core/auth/authStore';
import { canAccessApp, getUserRoles, isAppRoot, isRoot, isScopeRoot } from '@/core/auth/coreRoles';
import { getCanScope, getLevelScope } from '@/core/auth/coreScopes';

/** Доступ к модулю schooltask по списку ролей (ответ login/me). */
export function canAccessSchooltaskFromRoles(roles: string[] | undefined): boolean {
	if (!roles?.length) {
		return false;
	}
	if (roles.includes('ROLE_ROOT')) {
		return true;
	}
	return (
		roles.includes('ROLE_SCHOOLTASK') ||
		roles.includes('ROLE_SCHOOLTASK_ROOT') ||
		roles.includes('ROLE_SCHOOLTASK_ADMIN') ||
		roles.includes('ROLE_SCHOOLTASK_SUBJECT_ROOT') ||
		roles.includes('ROLE_SCHOOLTASK_CLASS_ROOT') ||
		roles.includes('ROLE_SCHOOLTASK_EVENT_ROOT') ||
		roles.includes('ROLE_SCHOOLTASK_ZAM_ROOT')
	);
}

function canAccessSchooltaskModule(): boolean {
	return canAccessApp('schooltask') || canAccessSchooltaskFromRoles(getUserRoles());
}

function canSchooltaskScope(scopePath: string, actionScope: string): boolean {
	if (!canAccessSchooltaskModule()) {
		return false;
	}
	if (isRoot() || isAppRoot('schooltask') || isScopeRoot(scopePath)) {
		return true;
	}

	return Boolean(getLevelScope(scopePath) & getCanScope(actionScope));
}

function useSchooltaskAccess(check: () => boolean): boolean {
	const scopes = useAuthStore((state) => state.scopes);
	const roles = useAuthStore((state) => state.user?.roles);

	return useMemo(() => check(), [scopes, roles, check]);
}

function createSchooltaskCrudAccess(scopePath: string) {
	const can = (action: string) => canSchooltaskScope(scopePath, `${action}.${scopePath}`);

	return {
		canRead: () => can('can_read'),
		canCreate: () => can('can_create'),
		canUpdate: () => can('can_update'),
		canDelete: () => can('can_delete'),
		useCanRead: () => useSchooltaskAccess(() => can('can_read')),
		useCanCreate: () => useSchooltaskAccess(() => can('can_create')),
		useCanUpdate: () => useSchooltaskAccess(() => can('can_update')),
		useCanDelete: () => useSchooltaskAccess(() => can('can_delete')),
	};
}

const SUBJECT_SCOPE = 'schooltask.subject';
const CLASS_SCOPE = 'schooltask.class';
const EVENT_SCOPE = 'schooltask.event';
const ZAM_SCOPE = 'schooltask.zam';

const subjectCrud = createSchooltaskCrudAccess(SUBJECT_SCOPE);
const classCrud = createSchooltaskCrudAccess(CLASS_SCOPE);
const eventCrud = createSchooltaskCrudAccess(EVENT_SCOPE);
const zamCrud = createSchooltaskCrudAccess(ZAM_SCOPE);

export const canReadSchooltaskSubject = subjectCrud.canRead;
export const canCreateSchooltaskSubject = subjectCrud.canCreate;
const canUpdateSchooltaskSubject = subjectCrud.canUpdate;
const canDeleteSchooltaskSubject = subjectCrud.canDelete;
export const useCanReadSchooltaskSubject = subjectCrud.useCanRead;
export const useCanCreateSchooltaskSubject = subjectCrud.useCanCreate;
export const useCanUpdateSchooltaskSubject = subjectCrud.useCanUpdate;
export const useCanDeleteSchooltaskSubject = subjectCrud.useCanDelete;

export const canReadSchooltaskClass = classCrud.canRead;
export const canCreateSchooltaskClass = classCrud.canCreate;
const canUpdateSchooltaskClass = classCrud.canUpdate;
const canDeleteSchooltaskClass = classCrud.canDelete;
export const useCanReadSchooltaskClass = classCrud.useCanRead;
export const useCanCreateSchooltaskClass = classCrud.useCanCreate;
export const useCanUpdateSchooltaskClass = classCrud.useCanUpdate;
export const useCanDeleteSchooltaskClass = classCrud.useCanDelete;

export const canReadSchooltaskEvent = eventCrud.canRead;
const canCreateSchooltaskEvent = eventCrud.canCreate;
export const canUpdateSchooltaskEvent = eventCrud.canUpdate;
const canDeleteSchooltaskEvent = eventCrud.canDelete;
export const useCanReadSchooltaskEvent = eventCrud.useCanRead;
export const useCanCreateSchooltaskEvent = eventCrud.useCanCreate;
export const useCanUpdateSchooltaskEvent = eventCrud.useCanUpdate;
const useCanDeleteSchooltaskEvent = eventCrud.useCanDelete;

/**
 * Календари класса / список: event scopes или доступ к модулю
 * (член класса / тьютор — как на backend).
 */
export function canAccessSchooltaskCalendars(): boolean {
	return (
		canAccessSchooltaskModule() ||
		isScopeRoot(EVENT_SCOPE) ||
		canReadSchooltaskEvent() ||
		canUpdateSchooltaskEvent() ||
		canCreateSchooltaskEvent()
	);
}

export function useCanAccessSchooltaskCalendars(): boolean {
	return useSchooltaskAccess(() => canAccessSchooltaskCalendars());
}

export const canReadSchooltaskZam = zamCrud.canRead;
const canCreateSchooltaskZam = zamCrud.canCreate;
const canUpdateSchooltaskZam = zamCrud.canUpdate;
const canDeleteSchooltaskZam = zamCrud.canDelete;
const useCanReadSchooltaskZam = zamCrud.useCanRead;
const useCanCreateSchooltaskZam = zamCrud.useCanCreate;
export const useCanUpdateSchooltaskZam = zamCrud.useCanUpdate;
const useCanDeleteSchooltaskZam = zamCrud.useCanDelete;
