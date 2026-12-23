import { Center, Loader, Text } from '@mantine/core';
import { useEffect, useState } from 'react';

import { extractApiErrorMessage } from '@/core/api/apiError';
import { rdpApi } from '@/core/api/endpoints/rdpApi';
import { useWindowTitle } from '@/core/hooks/useWindowTitle';

export function RdpMudeskSession({ connectionId, title }: { connectionId: number; title: string }) {
	useWindowTitle(title);
	const [error, setError] = useState<string | null>(null);
	const [launchUrl, setLaunchUrl] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			try {
				const session = await rdpApi.openSession({
					connection_id: connectionId,
					width: window.innerWidth,
					height: window.innerHeight,
				});
				if (cancelled) {
					return;
				}
				if (session.transport !== 'mudesk' || !('launch_url' in session) || !session.launch_url) {
					setError('Сервер не вернул URL MuDesk');
					return;
				}
				setLaunchUrl(session.launch_url);
			} catch (reason) {
				if (!cancelled) {
					setError(extractApiErrorMessage(reason));
				}
			}
		})();

		return () => {
			cancelled = true;
			void rdpApi.closeSession({ connection_id: connectionId }).catch(() => undefined);
		};
	}, [connectionId]);

	if (error) {
		return (
			<Center h="100%">
				<Text c="red" size="sm">
					{error}
				</Text>
			</Center>
		);
	}

	if (!launchUrl) {
		return (
			<Center h="100%">
				<Loader size="sm" />
			</Center>
		);
	}

	return (
		<iframe
			title={title}
			src={launchUrl}
			style={{ border: 'none', width: '100%', height: '100%', display: 'block' }}
			allow="clipboard-read; clipboard-write; microphone; camera; fullscreen"
		/>
	);
}