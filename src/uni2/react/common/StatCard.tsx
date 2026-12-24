// One number card in a stats grid.
export function StatCard({ label, value }: { label: string; value: string }) {
	return (
		<div className="relative rounded-lg border border-white/15 bg-white/[0.03] px-3 py-2 sm:px-4 sm:py-3">
			<div className="text-xs text-white/60 sm:text-sm">{label}</div>
			<div className="mt-0.5 text-xl font-semibold tabular-nums text-white sm:text-2xl">
				{value}
			</div>
		</div>
	);
}
