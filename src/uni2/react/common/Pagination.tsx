"use client";

// Page controls shared by the ranking tables: first/prev, a jump-to-page
// field, next/last. Renders nothing when there is a single page.
export function Pagination({
	page,
	pageCount,
	onChange,
}: {
	// 0-based, already clamped to the valid range.
	page: number;
	pageCount: number;
	onChange: (page: number) => void;
}) {
	if (pageCount <= 1) return null;

	// Jump-to-page: Enter in the field (or blur) commits; out-of-range
	// values clamp, garbage resets to the current page.
	function jumpToPage(input: HTMLInputElement): void {
		const n = Number.parseInt(input.value, 10);
		if (Number.isNaN(n)) {
			input.value = String(page + 1);
			return;
		}
		const target = Math.min(pageCount, Math.max(1, n)) - 1;
		onChange(target);
		input.value = String(target + 1);
	}

	return (
		<div className="mt-4 flex items-center justify-between gap-1 sm:gap-3">
			<div className="flex items-center gap-1 sm:gap-2">
				<button
					type="button"
					disabled={page === 0}
					onClick={() => onChange(0)}
					aria-label="First page"
					className="rounded-md border border-white/25 px-2 py-1.5 text-sm font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent sm:px-3 sm:py-2"
				>
					<svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
						<path d="M4 4v8" />
						<path d="M11 4L6 8l5 4" />
					</svg>
				</button>
				<button
					type="button"
					disabled={page === 0}
					onClick={() => onChange(page - 1)}
					aria-label="Previous page"
					className="rounded-md border border-white/25 px-2 py-1.5 text-sm font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent sm:px-3 sm:py-2"
				>
					<svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
						<path d="M11 4L6 8l5 4" />
					</svg>
				</button>
			</div>
			<form
				className="flex items-center gap-1 text-xs text-white/60 sm:gap-2 sm:text-sm"
				onSubmit={(e) => {
					e.preventDefault();
					jumpToPage(
						e.currentTarget.elements.namedItem(
							"page",
						) as HTMLInputElement,
					);
				}}
			>
				<span>Page</span>
				<input
					name="page"
					// Remounts per page so the field always shows
					// the current page after a button jump.
					key={page}
					defaultValue={page + 1}
					inputMode="numeric"
					aria-label="Page number"
					onBlur={(e) => jumpToPage(e.currentTarget)}
					className="w-10 rounded-md border border-white/20 bg-white/5 px-1 py-1 text-center text-xs tabular-nums text-white outline-none focus:border-white/50 sm:w-16 sm:px-2 sm:py-1.5 sm:text-sm"
				/>
				<span>of {pageCount.toLocaleString()}</span>
			</form>
			<div className="flex items-center gap-1 sm:gap-2">
				<button
					type="button"
					disabled={page === pageCount - 1}
					onClick={() => onChange(page + 1)}
					aria-label="Next page"
					className="rounded-md border border-white/25 px-2 py-1.5 text-sm font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent sm:px-3 sm:py-2"
				>
					<svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
						<path d="M5 4l5 4-5 4" />
					</svg>
				</button>
				<button
					type="button"
					disabled={page === pageCount - 1}
					onClick={() => onChange(pageCount - 1)}
					aria-label="Last page"
					className="rounded-md border border-white/25 px-2 py-1.5 text-sm font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent sm:px-3 sm:py-2"
				>
					<svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
						<path d="M5 4l5 4-5 4" />
						<path d="M12 4v8" />
					</svg>
				</button>
			</div>
		</div>
	);
}
