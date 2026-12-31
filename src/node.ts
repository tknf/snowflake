import type {
	SnowflakeConfig,
	SnowflakeEncoding,
	SnowflakeGeneratorFactory,
	SnowflakeIdFactory,
} from "./index.js";
import { createSnowflake, generateSnowflakeId } from "./index.js";
import { resolveLayout } from "./layout.js";

/**
 * Environment variable names for Snowflake configuration
 */
export const ENV_VARS = {
	EPOCH: "SNOWFLAKE_EPOCH",
	DATACENTER_ID: "SNOWFLAKE_DATACENTER_ID",
	WORKER_ID: "SNOWFLAKE_WORKER_ID",
} as const;

/**
 * Parse environment variable as integer with validation
 */
const parseEnvInt = (
	value: string | undefined,
	min: number,
	max: number,
	name: string
): number | undefined => {
	if (!value) return undefined;

	const parsed = Number.parseInt(value, 10);
	if (Number.isNaN(parsed)) {
		throw new Error(`Environment variable ${name} must be a valid integer`);
	}
	if (parsed < min || parsed > max) {
		throw new Error(`Environment variable ${name} must be between ${min} and ${max}`);
	}
	return parsed;
};

/**
 * Load Snowflake configuration from environment variables
 *
 * When `bits` is given, datacenter/worker IDs are validated against those widths and
 * `bits` is included in the returned config.
 */
export const loadConfigFromEnv = ({
	bits,
}: Pick<SnowflakeConfig, "bits"> = {}): SnowflakeConfig => {
	const config: SnowflakeConfig = bits ? { bits } : {};
	const { maxDatacenterId, maxWorkerId } = resolveLayout(bits);

	// Load epoch from environment
	const epochStr = process.env[ENV_VARS.EPOCH];
	if (epochStr) {
		const epoch = Number.parseInt(epochStr, 10);
		if (Number.isNaN(epoch)) {
			throw new Error(`Environment variable ${ENV_VARS.EPOCH} must be a valid integer timestamp`);
		}
		if (epoch < 0) {
			throw new Error(`Environment variable ${ENV_VARS.EPOCH} must not be negative`);
		}
		if (epoch > Date.now()) {
			throw new Error(`Environment variable ${ENV_VARS.EPOCH} must not be in the future`);
		}
		config.epoch = epoch;
	}

	// Load datacenter ID from environment
	config.datacenterId = parseEnvInt(
		process.env[ENV_VARS.DATACENTER_ID],
		0,
		maxDatacenterId,
		ENV_VARS.DATACENTER_ID
	);

	// Load worker ID from environment
	config.workerId = parseEnvInt(
		process.env[ENV_VARS.WORKER_ID],
		0,
		maxWorkerId,
		ENV_VARS.WORKER_ID
	);

	return config;
};

/**
 * Create a Snowflake ID generator with configuration loaded from environment variables
 */
export const createSnowflakeFromEnv: SnowflakeGeneratorFactory = <
	E extends SnowflakeEncoding = "decimal",
>(
	overrides: SnowflakeConfig<E> = {}
) => {
	const envConfig = loadConfigFromEnv({ bits: overrides.bits });
	const finalConfig = { ...envConfig, ...overrides, encoding: overrides.encoding };
	return createSnowflake(finalConfig);
};

/**
 * Generate a single Snowflake ID with configuration from environment variables
 *
 * Delegates to `generateSnowflakeId`, which shares a cached generator per
 * resolved config, so consecutive calls remain unique within the same millisecond.
 */
export const generateFromEnv: SnowflakeIdFactory = <E extends SnowflakeEncoding = "decimal">(
	overrides: SnowflakeConfig<E> = {}
) => {
	const envConfig = loadConfigFromEnv({ bits: overrides.bits });
	const finalConfig = { ...envConfig, ...overrides, encoding: overrides.encoding };
	return generateSnowflakeId(finalConfig);
};
