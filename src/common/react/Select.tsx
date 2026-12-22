import { autoUpdate, flip, offset, shift, size, useFloating } from "@floating-ui/react";
import { useState, type ReactNode } from "react";

export interface SelectOption {
	id: string;
	label: string;
	// Optional leading visual for the trigger and each option, e.g. a character
	// portrait. Select stays presentation-only; callers own what the icon is.
	icon?: ReactNode;
}

export interface SelectProps {
	label: string;
	value: string;
	options: SelectOption[];
	onChange: (id: string) => void;
	onClear?: () => void;
}

export function Select({ label, value, options, onChange, onClear }: SelectProps) {
	const [open, setOpen] = useState(false);
	const current = options.find((o) => o.id === value);
	const { refs, floatingStyles } = useFloating({
		open,
		onOpenChange: setOpen,
		placement: "bottom-start",
		whileElementsMounted: autoUpdate,
		middleware: [
			offset(4),
			flip({ padding: 8 }),
			shift({ padding: 8 }),
			size({
				apply({ rects, elements }) {
					elements.floating.style.width = `${rects.reference.width}px`;
				},
			}),
		],
	});

	return (
		<div className="flex items-center gap-2 text-sm">
			<span className="font-medium text-white">{label}:</span>
			<div className="relative">
				<div
					ref={(node) => {
						refs.setReference(node);
					}}
					className="relative flex h-9 w-[200px] items-center rounded-md border border-white/20 bg-white/5 transition-colors hover:bg-white/10 focus-within:border-white/50"
					onKeyDown={(e) => {
						if (e.key === "Escape") setOpen(false);
					}}
				>
					<button
						type="button"
						onClick={() => setOpen((v) => !v)}
						aria-haspopup="listbox"
						aria-expanded={open}
						aria-label={`${label}: ${current?.label ?? "None"}`}
						className="absolute inset-0 cursor-pointer rounded-md outline-none"
					/>
					<span className="pointer-events-none flex min-w-0 flex-1 items-center gap-2 pl-3 text-white">
						{current?.icon && (
							<span className="flex h-8 w-8 shrink-0 items-center justify-center">
								{current.icon}
							</span>
						)}
						<span className="truncate">{current?.label ?? "None"}</span>
					</span>
					{onClear && (
						<button
							type="button"
							aria-label={`Clear ${label.toLowerCase()}`}
							onClick={onClear}
							className="relative z-10 cursor-pointer rounded p-1 text-white/40 transition-colors hover:text-white"
						>
							<svg
								viewBox="0 0 16 16"
								className="h-3.5 w-3.5"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.5"
								aria-hidden="true"
							>
								<path d="M4 4l8 8M12 4l-8 8" />
							</svg>
						</button>
					)}
					<svg
						viewBox="0 0 12 12"
						className={`pointer-events-none relative mr-2.5 h-3 w-3 shrink-0 text-white/50 transition-transform ${open ? "rotate-180" : ""}`}
						fill="none"
						stroke="currentColor"
						strokeWidth="1.5"
						aria-hidden="true"
					>
						<path d="M2 4l4 4 4-4" />
					</svg>
				</div>
				{open && (
					<>
						<div
							className="fixed inset-0 z-10"
							onClick={() => setOpen(false)}
							aria-hidden="true"
						/>
						<ul
							ref={(node) => {
							refs.setFloating(node);
						}}
							role="listbox"
							style={floatingStyles}
							className="z-20 max-h-72 overflow-y-auto rounded-md border border-white/20 bg-[#12131c] py-1 shadow-xl"
						>
							{options.map((o) => (
								<li key={o.id} role="option" aria-selected={o.id === value}>
									<button
										type="button"
										onClick={() => {
											onChange(o.id);
											setOpen(false);
										}}
										className={`flex min-h-[44px] w-full cursor-pointer items-center gap-2 py-1.5 pr-2.5 text-left text-sm text-white hover:bg-white/10 ${
											o.id === value ? "border-l-2 border-uni-accent pl-2" : "pl-2.5"
										}`}
									>
										{o.icon && (
											<span className="flex h-8 w-8 shrink-0 items-center justify-center">
												{o.icon}
											</span>
										)}
										{o.label}
									</button>
								</li>
							))}
						</ul>
					</>
				)}
			</div>
		</div>
	);
}
