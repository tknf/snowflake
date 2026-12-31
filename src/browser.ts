import type {
	SnowflakeConfig,
	SnowflakeEncoding,
	SnowflakeGeneratorFactory,
	SnowflakeIdFactory,
} from "./index.js";
import { createSnowflake, generateSnowflakeId } from "./index.js";
import { resolveLayout } from "./layout.js";

/**
 * Browser-specific configuration keys for localStorage
 */
export const BROWSER_CONFIG_KEYS = {
	EPOCH: "snowflake.epoch",
	DATACENTER_ID: "snowflake.datacenterId",
	WORKER_ID: "snowflake.workerId",
} as const;

/**
 * Generate a browser-specific worker ID based on various browser characteristics
 *
 * Note: This ID is derived from a browser fingerprint, so multiple tabs of the same
 * browser (or environments with identical characteristics) can end up with the same
 * worker ID, and each tab keeps its own independent sequence state. This can cause ID
 * collisions within the same millisecond across tabs. If you need to generate IDs from
 * multiple concurrent contexts, prefer `mode: "edge"` instead.
 */
const generateBrowserWorkerId = (maxWorkerId: number): number => {
	const navigator = globalThis.navigator;
	const screen = globalThis.screen;

	if (!navigator || !screen) {
		// Fallback for environments without navigator/screen
		const buffer = new Uint32Array(1);
		crypto.getRandomValues(buffer);
		return buffer[0] & maxWorkerId;
	}

	// Create a simple hash from browser characteristics
	const characteristics = [
		navigator.userAgent || "",
		navigator.language || "",
		screen.width?.toString() || "",
		screen.height?.toString() || "",
		screen.colorDepth?.toString() || "",
		navigator.hardwareConcurrency?.toString() || "",
	].join("|");

	// Simple hash function to convert string to number 0-maxWorkerId
	let hash = 0;
	for (let i = 0; i < characteristics.length; i++) {
		const char = characteristics.charCodeAt(i);
		hash = (hash << 5) - hash + char;
		hash = hash & hash; // Convert to 32-bit integer
	}

	return Math.abs(hash) % (maxWorkerId + 1);
};

/**
 * Generate a datacenter ID based on timezone and other factors
 *
 * Note: This ID is derived from a browser fingerprint (timezone), so multiple tabs of
 * the same browser (or environments with identical characteristics) can end up with the
 * same datacenter ID. If you need to generate IDs from multiple concurrent contexts,
 * prefer `mode: "edge"` instead.
 */
const generateBrowserDatacenterId = (maxDatacenterId: number): number => {
	const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

	// Simple hash of timezone to generate datacenter ID
	let hash = 0;
	for (let i = 0; i < timezone.length; i++) {
		const char = timezone.charCodeAt(i);
		hash = (hash << 5) - hash + char;
		hash = hash & hash;
	}

	return Math.abs(hash) % (maxDatacenterId + 1);
};

/**
 * Parse value from localStorage as integer with validation
 * Exported for testing purposes
 */
export const parseLocalStorageInt = (key: string, min: number, max: number): number | undefined => {
	if (typeof localStorage === "undefined") {
		return undefined;
	}

	const value = localStorage.getItem(key);
	if (!value) return undefined;

	const parsed = Number.parseInt(value, 10);
	if (Number.isNaN(parsed)) {
		console.warn(`localStorage value for ${key} must be a valid integer`);
		return undefined;
	}
	if (parsed < min || parsed > max) {
		console.warn(`localStorage value for ${key} must be between ${min} and ${max}`);
		return undefined;
	}
	return parsed;
};

/**
 * Load Snowflake configuration from localStorage
 *
 * `bits` is not stored in localStorage. When it is given, datacenter/worker IDs are
 * validated against those widths and `bits` is included in the returned config.
 */
export const loadConfigFromStorage = ({
	bits,
}: Pick<SnowflakeConfig, "bits"> = {}): SnowflakeConfig => {
	const config: SnowflakeConfig = bits ? { bits } : {};
	const { maxDatacenterId, maxWorkerId } = resolveLayout(bits);

	if (typeof localStorage === "undefined") {
		return config;
	}

	// Load epoch from localStorage
	const epochStr = localStorage.getItem(BROWSER_CONFIG_KEYS.EPOCH);
	if (epochStr) {
		const epoch = Number.parseInt(epochStr, 10);
		if (Number.isNaN(epoch)) {
			console.warn(
				`localStorage value for ${BROWSER_CONFIG_KEYS.EPOCH} must be a valid integer timestamp`
			);
		} else if (epoch < 0) {
			console.warn(`localStorage value for ${BROWSER_CONFIG_KEYS.EPOCH} must not be negative`);
		} else if (epoch > Date.now()) {
			console.warn(`localStorage value for ${BROWSER_CONFIG_KEYS.EPOCH} must not be in the future`);
		} else {
			config.epoch = epoch;
		}
	}

	// Load datacenter ID from localStorage
	// Leave the key out when there is no valid value, so that it does not override fallbacks when merged
	const datacenterId = parseLocalStorageInt(BROWSER_CONFIG_KEYS.DATACENTER_ID, 0, maxDatacenterId);
	if (datacenterId !== undefined) {
		config.datacenterId = datacenterId;
	}

	// Load worker ID from localStorage
	const workerId = parseLocalStorageInt(BROWSER_CONFIG_KEYS.WORKER_ID, 0, maxWorkerId);
	if (workerId !== undefined) {
		config.workerId = workerId;
	}

	return config;
};

/**
 * Save Snowflake configuration to localStorage
 */
export const saveConfigToStorage = (config: SnowflakeConfig): void => {
	if (typeof localStorage === "undefined") {
		console.warn("localStorage is not available");
		return;
	}

	if (config.epoch !== undefined) {
		localStorage.setItem(BROWSER_CONFIG_KEYS.EPOCH, config.epoch.toString());
	}
	if (config.datacenterId !== undefined) {
		localStorage.setItem(BROWSER_CONFIG_KEYS.DATACENTER_ID, config.datacenterId.toString());
	}
	if (config.workerId !== undefined) {
		localStorage.setItem(BROWSER_CONFIG_KEYS.WORKER_ID, config.workerId.toString());
	}
};

/**
 * Generate browser-specific configuration automatically
 *
 * Note: Fingerprint-derived IDs can collide across multiple tabs of the same browser
 * or environments with identical characteristics. If you need to generate IDs from
 * multiple concurrent contexts, prefer `mode: "edge"` instead.
 */
export const generateBrowserConfig = ({
	bits,
}: Pick<SnowflakeConfig, "bits"> = {}): SnowflakeConfig => {
	const { maxDatacenterId, maxWorkerId } = resolveLayout(bits);
	return {
		...(bits && { bits }),
		datacenterId: generateBrowserDatacenterId(maxDatacenterId),
		workerId: generateBrowserWorkerId(maxWorkerId),
	};
};

/**
 * Create a Snowflake ID generator with configuration loaded from localStorage,
 * with automatic browser-specific fallbacks
 *
 * Note: Fingerprint-derived IDs can collide across multiple tabs of the same browser
 * or environments with identical characteristics. If you need to generate IDs from
 * multiple concurrent contexts, prefer `mode: "edge"` instead.
 */
export const createSnowflakeFromStorage: SnowflakeGeneratorFactory = <
	E extends SnowflakeEncoding = "decimal",
>(
	overrides: SnowflakeConfig<E> = {}
) => {
	const { bits } = overrides;
	const storageConfig = loadConfigFromStorage({ bits });
	const browserConfig = generateBrowserConfig({ bits });

	// Merge configs: overrides > localStorage > browser-generated > defaults
	const finalConfig: SnowflakeConfig<E> = {
		...browserConfig,
		...storageConfig,
		...overrides,
		encoding: overrides.encoding,
	};

	return createSnowflake(finalConfig);
};

/**
 * Generate a single Snowflake ID with configuration from localStorage and browser characteristics
 *
 * Delegates to `generateSnowflakeId`, which shares a cached generator per
 * resolved config, so consecutive calls remain unique within the same millisecond.
 *
 * Note: Fingerprint-derived IDs can collide across multiple tabs of the same browser
 * or environments with identical characteristics. If you need to generate IDs from
 * multiple concurrent contexts, prefer `mode: "edge"` instead.
 */
export const generateFromStorage: SnowflakeIdFactory = <E extends SnowflakeEncoding = "decimal">(
	overrides: SnowflakeConfig<E> = {}
) => {
	const { bits } = overrides;
	const storageConfig = loadConfigFromStorage({ bits });
	const browserConfig = generateBrowserConfig({ bits });

	// Merge configs: overrides > localStorage > browser-generated > defaults
	const finalConfig: SnowflakeConfig<E> = {
		...browserConfig,
		...storageConfig,
		...overrides,
		encoding: overrides.encoding,
	};

	return generateSnowflakeId(finalConfig);
};

/**
 * Initialize browser-specific configuration and optionally save to localStorage
 */
export const initializeBrowserConfig = (
	options: {
		save?: boolean;
		config?: Partial<SnowflakeConfig>;
	} = {}
): SnowflakeConfig => {
	const { save = false, config: userConfig = {} } = options;

	const browserConfig = generateBrowserConfig({ bits: userConfig.bits });
	const finalConfig = { ...browserConfig, ...userConfig };

	if (save) {
		saveConfigToStorage(finalConfig);
	}

	return finalConfig;
};

/**
 * Clear stored Snowflake configuration from localStorage
 */
export const clearStoredConfig = (): void => {
	if (typeof localStorage === "undefined") {
		return;
	}

	localStorage.removeItem(BROWSER_CONFIG_KEYS.EPOCH);
	localStorage.removeItem(BROWSER_CONFIG_KEYS.DATACENTER_ID);
	localStorage.removeItem(BROWSER_CONFIG_KEYS.WORKER_ID);
};

/**
 * Get current browser fingerprint for debugging
 *
 * This is intended for debugging/diagnostic purposes only, not as a source of
 * cryptographically unique identifiers.
 */
export const getBrowserFingerprint = (): {
	datacenterId: number;
	workerId: number;
	timezone: string;
	userAgent: string;
	screen: {
		width: number;
		height: number;
		colorDepth: number;
	};
	navigator: {
		language: string;
		hardwareConcurrency: number;
	};
} => {
	const navigator = globalThis.navigator;
	const screen = globalThis.screen;
	const { maxDatacenterId, maxWorkerId } = resolveLayout();

	return {
		datacenterId: generateBrowserDatacenterId(maxDatacenterId),
		workerId: generateBrowserWorkerId(maxWorkerId),
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		userAgent: navigator?.userAgent || "",
		screen: {
			width: screen?.width || 0,
			height: screen?.height || 0,
			colorDepth: screen?.colorDepth || 0,
		},
		navigator: {
			language: navigator?.language || "",
			hardwareConcurrency: navigator?.hardwareConcurrency || 0,
		},
	};
};
