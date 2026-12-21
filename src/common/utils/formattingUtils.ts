export function formatValueOrElse(value: string | null | undefined, fallback: string = "-"): string {
	return value ?? fallback;
}