/**
 * Bit widths of the non-timestamp ID components
 *
 * The timestamp uses the rest of the 63 bits (41 bits with the defaults), so widening
 * these components shortens the period that can be represented from the epoch.
 * The total must not exceed 31 bits.
 */
export interface SnowflakeBits {
	/** Datacenter ID width (defaults to 5) */
	datacenter?: number;
	/** Worker ID width (defaults to 5) */
	worker?: number;
	/** Sequence width (defaults to 12) */
	sequence?: number;
}

/**
 * Snowflake IDs are positive 63-bit integers
 */
export const ID_BITS = 63;

/**
 * Upper limit for the total of the non-timestamp bits, so that each component can be
 * handled with 32-bit signed bitwise operations
 */
const MAX_NON_TIMESTAMP_BITS = 31;

const maxValue = (bits: number): number => 2 ** bits - 1;

const createLayout = ({ datacenter = 5, worker = 5, sequence = 12 }: SnowflakeBits) => {
	for (const [name, bits] of Object.entries({ datacenter, worker, sequence })) {
		if (!Number.isInteger(bits) || bits < 0) {
			throw new Error(`Bit width of ${name} must be a non-negative integer`);
		}
	}

	const total = datacenter + worker + sequence;
	if (total > MAX_NON_TIMESTAMP_BITS) {
		throw new Error(
			`Total bit width of datacenter, worker and sequence must not exceed ${MAX_NON_TIMESTAMP_BITS} (got ${total})`
		);
	}

	return {
		/** Identifies the layout, e.g. `"5/5/12"` */
		key: `${datacenter}/${worker}/${sequence}`,
		maxDatacenterId: maxValue(datacenter),
		maxWorkerId: maxValue(worker),
		maxSequence: maxValue(sequence),
		/** In edge mode all of the non-timestamp bits are filled with entropy */
		maxEntropy: maxValue(total),
		/** Maximum milliseconds from the epoch */
		maxElapsed: maxValue(ID_BITS - total),
		workerShift: BigInt(sequence),
		datacenterShift: BigInt(sequence + worker),
		timestampShift: BigInt(total),
	};
};

const DEFAULT_LAYOUT = createLayout({});

/**
 * Resolve bit widths into the limits and shifts of each component
 *
 * @throws {Error} if the bit widths are invalid
 */
export const resolveLayout = (bits?: SnowflakeBits) => (bits ? createLayout(bits) : DEFAULT_LAYOUT);
