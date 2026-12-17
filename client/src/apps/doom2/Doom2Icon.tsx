export function Doom2Icon({ size = 24 }: { size?: number }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
			<rect width="24" height="24" rx="4" fill="#8a3b12" />
			<text x="12" y="16" textAnchor="middle" fontSize="8" fill="#fff" fontFamily="sans-serif">II</text>
		</svg>
	);
}
