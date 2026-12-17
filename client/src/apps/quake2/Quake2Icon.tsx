export function Quake2Icon({ size = 24 }: { size?: number }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
			<rect width="24" height="24" rx="4" fill="#1d3d4a" />
			<text x="12" y="16" textAnchor="middle" fontSize="8" fill="#fff" fontFamily="sans-serif">Q2</text>
		</svg>
	);
}
