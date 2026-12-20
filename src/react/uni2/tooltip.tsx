"use client";

import {
	arrow,
	autoUpdate,
	flip,
	FloatingArrow,
	FloatingPortal,
	offset,
	safePolygon,
	shift,
	useDismiss,
	useFloating,
	useFocus,
	useHover,
	useInteractions,
	type Placement,
} from "@floating-ui/react";
import { useRef, useState, type ReactNode } from "react";
import { ACTIVE_UI_ENABLED } from "#react/uni2/flags";

// Themed popover for critical details. Native `title` tooltips are invisible
// until the browser decides to show them and cannot be styled, so detail text
// goes through this instead. Placement is handled by floating-ui: the popover
// tracks its trigger (autoUpdate), flips/shifts to stay inside the viewport,
// and draws an arrow at the trigger. It opens on hover or keyboard focus and,
// where requested, pins open on click until dismissed (outside press or Esc).
export function Tooltip({
	content,
	children,
	align = "center",
	side = "top",
	pinnable = false,
}: {
	content: ReactNode;
	children: ReactNode;
	align?: "center" | "right";
	side?: "top" | "bottom";
	pinnable?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [pinned, setPinned] = useState(false);
	const arrowRef = useRef<SVGSVGElement | null>(null);

	const placement: Placement =
		side === "bottom"
			? align === "right"
				? "bottom-end"
				: "bottom"
			: align === "right"
				? "top-end"
				: "top";

	const { refs, floatingStyles, context } = useFloating({
		open,
		onOpenChange: (o) => {
			setOpen(o);
			if (!o) setPinned(false);
		},
		placement,
		whileElementsMounted: autoUpdate,
		middleware: [
			offset(6),
			flip({ padding: 8 }),
			shift({ padding: 8 }),
			// floating-ui reads the ref while positioning the arrow.
			// eslint-disable-next-line react-hooks/refs
			arrow({ element: arrowRef }),
		],
	});

	const hover = useHover(context, {
		enabled: !pinned,
		move: false,
		// Keep the popover open while the pointer is inside it, so
		// arbitrary interactive JSX content stays usable.
		handleClose: safePolygon(),
	});
	const focus = useFocus(context, { enabled: !pinned });
	const dismiss = useDismiss(context, {
		enabled: pinned,
		escapeKey: true,
		outsidePressEvent: "pointerdown",
	});
	const { getReferenceProps, getFloatingProps } = useInteractions([
		hover,
		focus,
		dismiss,
	]);

	// Callback refs: passing the methods directly trips the React refs lint.
	const setReference = (node: HTMLSpanElement | null): void => {
		refs.setReference(node);
	};
	const setFloating = (node: HTMLSpanElement | null): void => {
		refs.setFloating(node);
	};

	function togglePin(): void {
		if (!pinnable) return;
		if (pinned) {
			setPinned(false);
			setOpen(false);
		} else {
			setPinned(true);
			setOpen(true);
		}
	}

	return (
		<>
			<span
				ref={setReference}
				{...getReferenceProps({ onClick: togglePin })}
				className="inline-flex"
			>
				{children}
			</span>
			{open && (
				<FloatingPortal>
					<span
						ref={setFloating}
						style={floatingStyles}
						{...getFloatingProps()}
						role="tooltip"
						className="z-50 w-max max-w-[calc(100vw-1rem)] rounded-md border border-white/20 bg-[#12131c] px-2.5 py-1.5 text-left font-sans text-sm font-normal normal-case tracking-normal text-white shadow-lg"
					>
						{content}
						<FloatingArrow
							context={context}
							ref={arrowRef}
							className="fill-[#12131c]"
							stroke="rgba(255,255,255,0.2)"
							strokeWidth={1}
							width={10}
							height={5}
						/>
					</span>
				</FloatingPortal>
			)}
		</>
	);
}

// Info trigger placed next to values or headers that need an explanation.
export function InfoIcon({
	content,
	label,
	align,
	side,
}: {
	content: ReactNode;
	label: string;
	align?: "center" | "right";
	side?: "top" | "bottom";
}) {
	return (
		<Tooltip content={content} align={align} side={side} pinnable>
			<button
				type="button"
				aria-label={label}
				className="inline-flex translate-y-[1px] cursor-pointer items-center text-white/40 transition-colors hover:text-white"
			>
				<svg
					viewBox="0 0 16 16"
					className="block h-4 w-4"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.6"
					aria-hidden="true"
				>
					<circle cx="8" cy="8" r="6.5" />
					<path d="M8 7.4v3.8" />
					<circle cx="8" cy="4.8" r="1" fill="currentColor" stroke="none" />
				</svg>
			</button>
		</Tooltip>
	);
}

// The one labelled switch used by table filters (canonical Headless UI
// pattern: flex-centred knob translated horizontally).
export function Switch({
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
			className="inline-flex cursor-pointer items-center gap-2 text-sm leading-none text-white disabled:cursor-not-allowed disabled:opacity-40"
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

// The one active-players switch used everywhere plus its label.
export function ActiveSwitch({
	// Hidden until the active-player data is trusted.
	on,
	onChange,
	disabled,
}: {
	on: boolean;
	onChange: (v: boolean) => void;
	disabled?: boolean;
}) {
	if (!ACTIVE_UI_ENABLED) return null;
	return (
		<Switch
			on={on}
			onChange={onChange}
			disabled={disabled}
			label="Active players only"
		/>
	);
}
