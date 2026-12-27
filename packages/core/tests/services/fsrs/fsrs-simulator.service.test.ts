import { describe, expect, it } from "vitest";

import { DEFAULT_FSRS_WEIGHTS } from "../../../src/constants";
import { FSRSSimulatorService } from "../../../src/services/fsrs/fsrs-simulator.service";

describe("FSRSSimulatorService", () => {
	it("keeps the initial stability at 0.1 or more for a small w0", () => {
		const weights = [0.01, ...DEFAULT_FSRS_WEIGHTS.slice(1)];

		const [simulation] = new FSRSSimulatorService().simulate(
			["1"],
			weights,
			0.9,
		);

		expect(simulation?.reviews[1]?.stability).toBe(0.1);
	});
});
