import { formatValueOrElse } from "#src/common/utils/formattingUtils";

export function calculatePercentage(numerator: number | null, denominator: number | null): number | null {
	if (numerator == null || denominator == null) {
		return null;
	}

	const result = numerator * 100 / denominator;
	if (!Number.isFinite(result)) {
		return null;
	}

	return result;
}

export function formatPercentage(numerator: number | null, denominator: number | null, decimalPoints: number = 1): string {
	const percentage = calculatePercentage(numerator, denominator);
	let percentageStr = null;
	if (percentage != null) {
		percentageStr = `${percentage.toFixed(decimalPoints)}%`;
	}

	return formatValueOrElse(percentageStr);
}