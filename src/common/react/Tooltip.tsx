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
						className="z-50 w-max max-w-[calc(100vw-1rem)] rounded-md border border-white/20 bg-[#12131c] px-2.5 py-1.5 text-left font-sans text-sm font-normal normal-case tracking-normal text-white text-balance shadow-lg"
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