import type {
	ReactNode,
	TdHTMLAttributes,
	ThHTMLAttributes,
} from "react";

// Shared table primitives for the UNI2 pages. Every table goes through these
// so the responsive text sizes and cell padding are defined once.

const CELL = "px-2 py-1.5 sm:px-4 sm:py-2.5";
const CELL_TIGHT = "px-2 py-1.5 sm:px-4 sm:py-2";

export function Table({
	children,
	className = "",
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<table
			className={`w-max min-w-full border-collapse text-left ${className}`}
		>
			{children}
		</table>
	);
}

export function TableHead({ children }: { children: ReactNode }) {
	return <thead>{children}</thead>;
}

export function TableBody({
	children,
	className = "",
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<tbody className={`text-xs sm:text-base ${className}`}>{children}</tbody>
	);
}

export function TableHeadRow({ children }: { children: ReactNode }) {
	return (
		<tr className="border-b border-white/25 text-sm font-bold text-white sm:text-lg">
			{children}
		</tr>
	);
}

export function TableRow({
	children,
	className = "",
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<tr className={`border-b border-white/10 ${className}`}>{children}</tr>
	);
}

export function TableHeaderCell({
	children,
	className = "",
	...rest
}: ThHTMLAttributes<HTMLTableCellElement>) {
	return (
		<th scope="col" className={`${CELL} ${className}`} {...rest}>
			{children}
		</th>
	);
}

export function TableCell({
	children,
	className = "",
	tight = false,
	...rest
}: TdHTMLAttributes<HTMLTableCellElement> & { tight?: boolean }) {
	return (
		<td className={`${tight ? CELL_TIGHT : CELL} ${className}`} {...rest}>
			{children}
		</td>
	);
}
