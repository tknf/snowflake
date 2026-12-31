import { ID_BITS, resolveLayout, type SnowflakeBits } from "./layout.js";

export type { SnowflakeBits };

/**
 * Snowflake ID generation mode
 *
 * - `"default"`: Ensures uniqueness via an assigned `(datacenterId, workerId)` and a sequence.
 *   If the system clock moves backwards, the generator **throws** rather than risk emitting a
 *   duplicate or out-of-order ID.
 * - `"edge"`: Fills the non-timestamp bits (22 by default) with cryptographic randomness (entropy).
 *   Useful for serverless/edge environments where a stable worker number cannot be assigned.
 *   Unlike `"default"`, this mode does **not** check for backwards clock movement and never
 *   throws for it; generation always continues. Because each ID already carries 22 bits of
 *   entropy, the collision risk from a backwards clock jump is negligible in practice, and
 *   edge mode is meant to keep generating IDs without throwing in ephemeral runtimes.
 *   If you need strict monotonicity even under clock skew, enable `monotonic: true`
 *   (see {@link SnowflakeConfig.monotonic}).
 */
export type SnowflakeMode = "default" | "edge";

/**
 * The type of a generated ID for each output encoding
 *
 * - `"decimal"`: Decimal numeric string.
 * - `"bigint"`: Native `bigint`, e.g. for writing to a `BIGINT` column without conversion.
 * - `"base62"`: URL-safe string (`0-9A-Za-z`), zero-padded to 11 characters so that
 *   lexicographic (code point) order matches generation order. It is **case-sensitive**.
 */
export interface SnowflakeIdByEncoding {
	decimal: string;
	bigint: bigint;
	base62: string;
}

/**
 * Snowflake ID output encoding
 */
export type SnowflakeEncoding = keyof SnowflakeIdByEncoding;

/**
 * Snowflake ID configuration
 */
export interface SnowflakeConfig<E extends SnowflakeEncoding = "decimal"> {
	/**
	 * Custom epoch in milliseconds (defaults to 2020-01-01T00:00:00.000Z)
	 *
	 * Must be an integer, non-negative, and not in the future (i.e. `<= Date.now()`).
	 */
	epoch?: number;
	/** Datacenter ID (0-31 unless `bits` is set). Ignored when `mode` is `"edge"`. */
	datacenterId?: number;
	/** Worker ID (0-31 unless `bits` is set). Ignored when `mode` is `"edge"`. */
	workerId?: number;
	/** Generation mode (defaults to `"default"`) */
	mode?: SnowflakeMode;
	/**
	 * Enable monotonic entropy for `"edge"` mode (defaults to `false`).
	 *
	 * When `true`, the generator increments the entropy value within the same millisecond
	 * instead of drawing a fresh random value, guaranteeing strict uniqueness and
	 * generation-order sortability within that generator.
	 * Across separate generators (or separate isolates), uniqueness remains
	 * probabilistic as in regular edge mode.
	 *
	 * Only meaningful when `mode` is `"edge"`; it is ignored in `"default"` mode.
	 */
	monotonic?: boolean;
	/**
	 * Output encoding of generated IDs (defaults to `"decimal"`).
	 *
	 * This only changes the representation; the underlying 63-bit value is the same.
	 */
	encoding?: E;
	/**
	 * Bit widths of the ID components (defaults to datacenter 5 / worker 5 / sequence 12).
	 *
	 * In `"edge"` mode the total of the widths is used as the entropy width.
	 * All generators that share an ID space, and the code that parses the IDs, must use
	 * the same widths.
	 */
	bits?: SnowflakeBits;
}

/**
 * Function that creates a generator whose ID type follows `encoding`
 *
 * The non-generic signature comes last so that `ReturnType` resolves to `() => string`.
 */
export interface SnowflakeGeneratorFactory {
	<E extends SnowflakeEncoding = "decimal">(
		config?: SnowflakeConfig<E>
	): () => SnowflakeIdByEncoding[E];
	(config?: SnowflakeConfig): () => string;
}

/**
 * Function that generates a single ID whose type follows `encoding`
 *
 * The non-generic signature comes last so that `ReturnType` resolves to `string`.
 */
export interface SnowflakeIdFactory {
	<E extends SnowflakeEncoding = "decimal">(config?: SnowflakeConfig<E>): SnowflakeIdByEncoding[E];
	(config?: SnowflakeConfig): string;
}

/**
 * Options describing how an ID was generated, used to parse it back.
 *
 * A `SnowflakeConfig` can be passed as is.
 */
export interface SnowflakeParseOptions {
	/** Epoch used for generation (defaults to 2020-01-01T00:00:00.000Z) */
	epoch?: number;
	/** Mode the ID was generated with (defaults to `"default"`) */
	mode?: SnowflakeMode;
	/**
	 * Encoding of string IDs (defaults to `"decimal"`).
	 *
	 * A base62 ID can consist of digits only and cannot be distinguished from a decimal ID,
	 * so `encoding` must be specified explicitly. `bigint` IDs are accepted regardless of this option.
	 */
	encoding?: SnowflakeEncoding;
	/** Bit widths the ID was generated with (defaults to datacenter 5 / worker 5 / sequence 12) */
	bits?: SnowflakeBits;
}

/**
 * Default epoch: 2020-01-01T00:00:00.000Z
 */
const DEFAULT_EPOCH = 1577836800000;

/**
 * Generate cryptographic randomness for edge mode, between 0 and `maxEntropy`.
 * Uses the global `crypto.getRandomValues` (Workers, browsers, Node 18+).
 */
const generateEntropy = (maxEntropy: number): number => {
	const buffer = new Uint32Array(1);
	crypto.getRandomValues(buffer);
	return buffer[0] & maxEntropy;
};

/**
 * Snowflake IDs are positive 63-bit integers, so they are always below this value
 */
const ID_LIMIT = 2n ** BigInt(ID_BITS);

/**
 * Base62 alphabet in ascending ASCII order, so that encoded IDs sort correctly
 */
const BASE62_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * Number of base62 digits required to represent any 63-bit integer
 */
const BASE62_LENGTH = 11;

const encodeBase62 = (id: bigint): string => {
	let encoded = "";
	for (let rest = id; rest > 0n; rest /= 62n) {
		encoded = BASE62_ALPHABET[Number(rest % 62n)] + encoded;
	}
	return encoded.padStart(BASE62_LENGTH, "0");
};

const decodeBase62 = (id: string): bigint => {
	let decoded = 0n;
	for (const char of id) {
		decoded = decoded * 62n + BigInt(BASE62_ALPHABET.indexOf(char));
	}
	return decoded;
};

const encoders = {
	decimal: (id) => id.toString(),
	bigint: (id) => id,
	base62: encodeBase62,
} satisfies { [K in SnowflakeEncoding]: (id: bigint) => SnowflakeIdByEncoding[K] };

const encodeId = <E extends SnowflakeEncoding>(id: bigint, encoding?: E) =>
	encoders[encoding ?? "decimal"](id) as SnowflakeIdByEncoding[E];

/**
 * Convert an ID to its underlying integer, or `null` if it is not a valid Snowflake ID
 */
const decodeId = (id: string | bigint, encoding: SnowflakeEncoding = "decimal"): bigint | null => {
	let value: bigint;
	if (typeof id === "bigint") {
		value = id;
	} else if (typeof id !== "string") {
		return null;
	} else if (encoding === "base62") {
		if (!/^[0-9A-Za-z]{11}$/.test(id)) {
			return null;
		}
		value = decodeBase62(id);
	} else {
		if (!/^\d+$/.test(id)) {
			return null;
		}
		value = BigInt(id);
	}
	return value >= 0n && value < ID_LIMIT ? value : null;
};

/**
 * Create a generator that returns the raw integer ID, before encoding
 */
const createRawGenerator = (config: SnowflakeConfig<SnowflakeEncoding>): (() => bigint) => {
	const {
		epoch = DEFAULT_EPOCH,
		datacenterId = 0,
		workerId = 0,
		mode = "default",
		monotonic = false,
	} = config;
	const layout = resolveLayout(config.bits);
	const now = Date.now();

	// Validate epoch (applies to both "default" and "edge" modes)
	if (!Number.isInteger(epoch)) {
		throw new Error("Epoch must be an integer timestamp in milliseconds");
	}
	if (epoch < 0) {
		throw new Error("Epoch must not be negative");
	}
	if (epoch > now) {
		throw new Error("Epoch must not be in the future");
	}

	// Place the timestamp in the upper bits, refusing to exceed 63 bits in total
	const toTimestampPart = (timestamp: number): bigint => {
		const elapsed = timestamp - epoch;
		if (elapsed > layout.maxElapsed) {
			throw new Error("Time elapsed since epoch does not fit in the timestamp bits");
		}
		return BigInt(elapsed) << layout.timestampShift;
	};
	toTimestampPart(now);

	// Edge mode: fill the non-timestamp bits with cryptographic randomness.
	// datacenterId / workerId are ignored (and not validated) in this mode.
	if (mode === "edge") {
		if (!monotonic) {
			return (): bigint => {
				return toTimestampPart(Date.now()) | BigInt(generateEntropy(layout.maxEntropy));
			};
		}

		// Monotonic edge mode: increment entropy within the same millisecond to
		// guarantee strict uniqueness and generation-order sortability for this
		// generator. The generator does not throw if the clock moves backwards; it keeps
		// `lastTimestamp` so IDs stay monotonically non-decreasing instead of risking a duplicate.
		let lastTimestamp = -1;
		let lastEntropy = 0;

		return (): bigint => {
			let timestamp = Date.now();

			if (timestamp < lastTimestamp) {
				timestamp = lastTimestamp;
			}

			if (timestamp === lastTimestamp) {
				lastEntropy += 1;
				// Entropy space exhausted for this millisecond; wait for the next one.
				if (lastEntropy > layout.maxEntropy) {
					while (timestamp <= lastTimestamp) {
						timestamp = Date.now();
					}
					lastEntropy = generateEntropy(layout.maxEntropy);
				}
			} else {
				lastEntropy = generateEntropy(layout.maxEntropy);
			}

			lastTimestamp = timestamp;

			return toTimestampPart(timestamp) | BigInt(lastEntropy);
		};
	}

	// Validate configuration
	if (datacenterId < 0 || datacenterId > layout.maxDatacenterId) {
		throw new Error(`Datacenter ID must be between 0 and ${layout.maxDatacenterId}`);
	}
	if (workerId < 0 || workerId > layout.maxWorkerId) {
		throw new Error(`Worker ID must be between 0 and ${layout.maxWorkerId}`);
	}

	let lastTimestamp = -1;
	let sequence = 0;

	return (): bigint => {
		let timestamp = Date.now();

		// Check for clock moving backwards
		if (timestamp < lastTimestamp) {
			throw new Error("Clock moved backwards. Refusing to generate id");
		}

		// Handle same millisecond
		if (timestamp === lastTimestamp) {
			sequence = (sequence + 1) & layout.maxSequence;
			// If sequence overflows, wait for next millisecond
			if (sequence === 0) {
				while (timestamp <= lastTimestamp) {
					timestamp = Date.now();
				}
			}
		} else {
			sequence = 0;
		}

		lastTimestamp = timestamp;

		// Combine all components into a single ID
		return (
			toTimestampPart(timestamp) |
			(BigInt(datacenterId) << layout.datacenterShift) |
			(BigInt(workerId) << layout.workerShift) |
			BigInt(sequence)
		);
	};
};

/**
 * Create a Snowflake ID generator function
 *
 * The generated ID type follows `encoding`: `bigint` for `"bigint"`, otherwise `string`.
 */
export const createSnowflake: SnowflakeGeneratorFactory = <E extends SnowflakeEncoding = "decimal">(
	config: SnowflakeConfig<E> = {}
) => {
	const { encoding } = config;
	const generate = createRawGenerator(config);
	return () => encodeId(generate(), encoding);
};

/**
 * Cache of generators keyed by resolved config, so repeated calls to
 * `generateSnowflakeId` with equivalent configs share sequence state.
 *
 * Raw generators are cached so that calls differing only in `encoding` also share
 * sequence state; otherwise they could emit the same ID in different encodings.
 */
const generatorCache = new Map<string, () => bigint>();

/**
 * Generate a single Snowflake ID with default configuration
 *
 * Generators for the same resolved config are shared internally (cached by
 * `epoch`, `datacenterId`, `workerId`, `mode`, `monotonic`, and `bits`), so consecutive
 * calls preserve sequence state and remain unique even within the same millisecond.
 */
export const generateSnowflakeId: SnowflakeIdFactory = <E extends SnowflakeEncoding = "decimal">(
	config: SnowflakeConfig<E> = {}
) => {
	const {
		epoch = DEFAULT_EPOCH,
		datacenterId = 0,
		workerId = 0,
		mode = "default",
		monotonic = false,
	} = config;
	const key = `${epoch}|${datacenterId}|${workerId}|${mode}|${monotonic}|${resolveLayout(config.bits).key}`;

	let generator = generatorCache.get(key);
	if (!generator) {
		generator = createRawGenerator(config);
		generatorCache.set(key, generator);
	}

	return encodeId(generator(), config.encoding);
};

/**
 * Check whether a value is a valid Snowflake ID.
 *
 * A valid Snowflake ID is a non-negative integer that fits within 63 bits
 * (i.e. `< 2n ** 63n`), given as a decimal string (digits only, no sign, no decimal
 * point) or a `bigint`. To validate a base62 ID, use `safeParseSnowflakeId` with
 * `encoding: "base62"`.
 */
export const isValidSnowflakeId = (id: string | bigint): boolean => decodeId(id) !== null;

const decodeIdOrThrow = (id: string | bigint, encoding?: SnowflakeEncoding): bigint => {
	const value = decodeId(id, encoding);
	if (value === null) {
		throw new Error(`Invalid Snowflake ID: ${id}`);
	}
	return value;
};

const toParseOptions = (epochOrOptions: number | SnowflakeParseOptions): SnowflakeParseOptions =>
	typeof epochOrOptions === "number" ? { epoch: epochOrOptions } : epochOrOptions;

/**
 * Parse a Snowflake ID into its components
 *
 * The second argument is either the epoch or a {@link SnowflakeParseOptions} object.
 * `mode` in the options takes precedence over the third argument.
 *
 * In `"edge"` mode the non-timestamp bits are random, so `datacenterId`, `workerId`,
 * and `sequence` are returned as `null` and the raw value (22 bits by default) is returned as `entropy`.
 * In `"default"` mode the worker fields are returned and `entropy` is `null`.
 *
 * @throws {Error} if `id` is not a valid Snowflake ID
 */
export const parseSnowflakeId = (
	id: string | bigint,
	epochOrOptions: number | SnowflakeParseOptions = {},
	mode: SnowflakeMode = "default"
) => {
	const options = toParseOptions(epochOrOptions);
	const layout = resolveLayout(options.bits);
	const value = decodeIdOrThrow(id, options.encoding);

	const timestamp = Number(value >> layout.timestampShift) + (options.epoch ?? DEFAULT_EPOCH);
	const date = new Date(timestamp);

	if ((options.mode ?? mode) === "edge") {
		return {
			timestamp,
			datacenterId: null,
			workerId: null,
			sequence: null,
			entropy: Number(value & BigInt(layout.maxEntropy)),
			date,
		};
	}

	// Extract components using bit operations
	const datacenterId = Number((value >> layout.datacenterShift) & BigInt(layout.maxDatacenterId));
	const workerId = Number((value >> layout.workerShift) & BigInt(layout.maxWorkerId));
	const sequence = Number(value & BigInt(layout.maxSequence));

	return {
		timestamp,
		datacenterId,
		workerId,
		sequence,
		entropy: null,
		date,
	};
};

/**
 * Parse a Snowflake ID into its components without throwing.
 *
 * Same arguments and return shape as `parseSnowflakeId`, but returns `null`
 * instead of throwing when `id` is not a valid Snowflake ID.
 */
export const safeParseSnowflakeId = (
	id: string | bigint,
	epochOrOptions: number | SnowflakeParseOptions = {},
	mode: SnowflakeMode = "default"
): ReturnType<typeof parseSnowflakeId> | null => {
	if (decodeId(id, toParseOptions(epochOrOptions).encoding) === null) {
		return null;
	}
	return parseSnowflakeId(id, epochOrOptions, mode);
};

/**
 * Get the timestamp from a Snowflake ID
 *
 * @throws {Error} if `id` is not a valid Snowflake ID
 */
export const getSnowflakeTimestamp = (
	id: string | bigint,
	epochOrOptions: number | SnowflakeParseOptions = {}
): number => {
	const { epoch = DEFAULT_EPOCH, encoding, bits } = toParseOptions(epochOrOptions);
	return Number(decodeIdOrThrow(id, encoding) >> resolveLayout(bits).timestampShift) + epoch;
};

/**
 * Convert Snowflake ID to Date object
 *
 * @throws {Error} if `id` is not a valid Snowflake ID
 */
export const snowflakeToDate = (
	id: string | bigint,
	epochOrOptions: number | SnowflakeParseOptions = {}
): Date => new Date(getSnowflakeTimestamp(id, epochOrOptions));
