// The one labelled switch used by table filters (canonical Headless UI
// pattern: flex-centred knob translated horizontally).
export function ToggleSwitch({
	on,
	onChange,
	label,
	disabled,
}: {
	on: boolean;
	onChange: (v: boolean) => void;
	label: string;
	disabled?: boolean;
}) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={on}
			disabled={disabled}
			onClick={() => onChange(!on)}
			className="inline-flex cursor-pointer items-center gap-2 text-xs sm:text-sm leading-none text-white disabled:cursor-not-allowed disabled:opacity-40"
		>
			<span
				className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full px-0.5 transition-colors ${
					on ? "bg-uni-accent" : "bg-white/20"
				}`}
			>
				<span
					className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
						on ? "translate-x-4" : "translate-x-0"
					}`}
				/>
			</span>
			{label}
		</button>
	);
}