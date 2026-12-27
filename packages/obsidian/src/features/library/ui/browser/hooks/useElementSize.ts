import type { RefObject } from "preact";
import { useLayoutEffect, useState } from "preact/hooks";

interface ElementSize {
	width: number;
	height: number;
}

/** Zero until the element is laid out, for example in a hidden tab. */
export function useElementSize(
	ref: RefObject<HTMLElement | null>,
): ElementSize {
	const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 });
	useLayoutEffect(() => {
		const element = ref.current;
		if (!element) return;
		const measure = () => {
			const { clientWidth: width, clientHeight: height } = element;
			// A hidden tab measures 0; keep the last size for the way back.
			if (width === 0) return;
			setSize((current) =>
				current.width === width && current.height === height
					? current
					: { width, height },
			);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [ref]);
	return size;
}
