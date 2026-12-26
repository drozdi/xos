interface AxiosLikeError {
	response?: {
		data?:
			| { detail?: string; error?: string; message?: string }
			| Record<string, string>;
		detail?: string;
	};
	message?: string;
}

function isAxiosLikeError(error: unknown): error is AxiosLikeError {
	return typeof error === 'object' && error !== null;
}

export function getErrorMessage(
	error: unknown,
	fallback = 'Неизвестная ошибка',
): string {
	if (typeof error === 'string') {
		return error;
	}
	if (!isAxiosLikeError(error)) {
		return fallback;
	}

	const data = error.response?.data;
	if (data && typeof data === 'object' && !Array.isArray(data)) {
		const fieldMessages = Object.values(data).filter(
			(value): value is string => typeof value === 'string' && value.length > 0,
		);
		if (
			fieldMessages.length > 0 &&
			!('detail' in data) &&
			!('error' in data) &&
			!('message' in data)
		) {
			return fieldMessages.join('; ');
		}
	}

	return (
		(typeof data === 'object' && data && 'detail' in data
			? String((data as { detail?: string }).detail ?? '')
			: '') ||
		(typeof data === 'object' && data && 'error' in data
			? String((data as { error?: string }).error ?? '')
			: '') ||
		(typeof data === 'object' && data && 'message' in data
			? String((data as { message?: string }).message ?? '')
			: '') ||
		error.response?.detail ||
		error.message ||
		fallback
	);
}
