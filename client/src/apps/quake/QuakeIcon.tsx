export function QuakeIcon({ size = 24 }: { size?: number }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
			<rect width="24" height="24" rx="4" fill="#3d4a28" />
			<text x="12" y="16" textAnchor="middle" fontSize="9" fill="#fff" fontFamily="sans-serif">Q</text>
		</svg>
	);
}
