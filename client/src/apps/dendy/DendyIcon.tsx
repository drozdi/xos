export function DendyIcon({ size = 24 }: { size?: number }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
			<rect width="24" height="24" rx="4" fill="#c0392b" />
			<rect x="4" y="7" width="16" height="10" rx="2" fill="#2c2c2c" />
			<circle cx="8" cy="12" r="1.4" fill="#f1c40f" />
			<circle cx="16" cy="11" r="1.1" fill="#e74c3c" />
			<circle cx="18" cy="13" r="1.1" fill="#3498db" />
		</svg>
	);
}
