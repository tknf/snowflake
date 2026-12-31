import { beforeEach, describe, expect, expectTypeOf, it, test, vi } from "vite-plus/test";
import {
	createSnowflake,
	generateSnowflakeId,
	getSnowflakeTimestamp,
	isValidSnowflakeId,
	parseSnowflakeId,
	safeParseSnowflakeId,
	type SnowflakeConfig,
	snowflakeToDate,
} from "./index.js";

/** edge モード用の設定を生成するファクトリ */
const createEdgeConfig = (overrides: Partial<SnowflakeConfig> = {}): SnowflakeConfig => ({
	mode: "edge",
	...overrides,
});

describe("Snowflake ID Generator", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("createSnowflake", () => {
		it("should create a generator function", () => {
			const generator = createSnowflake();
			expect(typeof generator).toBe("function");
		});

		it("should generate unique IDs", () => {
			const generator = createSnowflake();
			const id1 = generator();
			const id2 = generator();
			expect(id1).not.toBe(id2);
			expect(typeof id1).toBe("string");
			expect(typeof id2).toBe("string");
		});

		it("should generate sortable IDs", () => {
			const generator = createSnowflake();
			const id1 = generator();
			// Wait a bit to ensure different timestamp
			vi.useFakeTimers();
			vi.advanceTimersByTime(1);
			const id2 = generator();
			vi.useRealTimers();

			expect(BigInt(id1)).toBeLessThan(BigInt(id2));
		});

		it("should accept custom configuration", () => {
			const config = {
				epoch: 1000000000000,
				datacenterId: 5,
				workerId: 10,
			};
			const generator = createSnowflake(config);
			const id = generator();

			const parsed = parseSnowflakeId(id, config.epoch);
			expect(parsed.datacenterId).toBe(5);
			expect(parsed.workerId).toBe(10);
		});

		it("should throw error for invalid datacenter ID", () => {
			expect(() => createSnowflake({ datacenterId: -1 })).toThrow(
				"Datacenter ID must be between 0 and 31"
			);
			expect(() => createSnowflake({ datacenterId: 32 })).toThrow(
				"Datacenter ID must be between 0 and 31"
			);
		});

		it("should throw error for invalid worker ID", () => {
			expect(() => createSnowflake({ workerId: -1 })).toThrow("Worker ID must be between 0 and 31");
			expect(() => createSnowflake({ workerId: 32 })).toThrow("Worker ID must be between 0 and 31");
		});

		it("should handle sequence overflow", () => {
			const generator = createSnowflake();

			// Mock Date.now to return same timestamp multiple times, then increment
			let callCount = 0;
			const mockTimestamp = Date.now();
			vi.spyOn(Date, "now").mockImplementation(() => {
				if (callCount < 4096) {
					callCount++;
					return mockTimestamp;
				}
				// Simulate waiting for next millisecond
				if (callCount === 4096) {
					callCount++;
					return mockTimestamp; // Same timestamp to trigger wait loop
				}
				return mockTimestamp + 1; // Next millisecond
			});

			// Generate enough IDs to overflow sequence in same millisecond
			const ids: string[] = [];
			for (let i = 0; i < 4097; i++) {
				ids.push(generator());
			}

			// All IDs should be unique
			const uniqueIds = new Set(ids);
			expect(uniqueIds.size).toBe(ids.length);

			vi.restoreAllMocks();
		});

		it("should handle sequence overflow with waiting", () => {
			const generator = createSnowflake();

			// Mock Date.now to simulate sequence overflow and waiting
			let callCount = 0;
			const mockTimestamp = Date.now();
			vi.spyOn(Date, "now").mockImplementation(() => {
				if (callCount < 4096) {
					callCount++;
					return mockTimestamp;
				}
				// First call after overflow returns same timestamp (triggers wait)
				if (callCount === 4096) {
					callCount++;
					return mockTimestamp;
				}
				// Second call returns next millisecond (exits wait loop)
				return mockTimestamp + 1;
			});

			// Generate enough IDs to overflow sequence
			const ids: string[] = [];
			for (let i = 0; i < 4097; i++) {
				ids.push(generator());
			}

			// All IDs should be unique
			const uniqueIds = new Set(ids);
			expect(uniqueIds.size).toBe(ids.length);

			vi.restoreAllMocks();
		});

		it("未来の epoch を指定すると例外を投げる", () => {
			expect(() => createSnowflake({ epoch: Date.now() + 1000000 })).toThrow(
				"Epoch must not be in the future"
			);
		});

		it("負の epoch を指定すると例外を投げる", () => {
			expect(() => createSnowflake({ epoch: -1 })).toThrow("Epoch must not be negative");
		});

		it("非整数の epoch を指定すると例外を投げる", () => {
			expect(() => createSnowflake({ epoch: 1.5 })).toThrow(
				"Epoch must be an integer timestamp in milliseconds"
			);
		});

		it("edge モードでも未来の epoch を指定すると例外を投げる", () => {
			expect(() => createSnowflake(createEdgeConfig({ epoch: Date.now() + 1000000 }))).toThrow(
				"Epoch must not be in the future"
			);
		});

		it("有効な過去の epoch では正常に生成され ID が負にならない", () => {
			const generator = createSnowflake({ epoch: 1577836800000 });
			const id = generator();
			expect(id.startsWith("-")).toBe(false);
		});

		it("should throw error when clock moves backwards", () => {
			const generator = createSnowflake();

			// Generate first ID
			generator();

			// Mock Date.now to return earlier timestamp
			const originalNow = Date.now;
			vi.spyOn(Date, "now").mockReturnValue(originalNow() - 1000);

			expect(() => generator()).toThrow("Clock moved backwards. Refusing to generate id");

			vi.restoreAllMocks();
		});
	});

	describe("generateSnowflakeId", () => {
		it("should generate a single ID with default config", () => {
			const id = generateSnowflakeId();
			expect(typeof id).toBe("string");
			expect(id.length).toBeGreaterThan(0);
		});

		it("should generate a single ID with custom config", () => {
			const config = { datacenterId: 1, workerId: 2 };
			const id = generateSnowflakeId(config);

			const parsed = parseSnowflakeId(id);
			expect(parsed.datacenterId).toBe(1);
			expect(parsed.workerId).toBe(2);
		});

		it("同一ミリ秒内で連続呼び出ししても異なる ID になる", () => {
			const fixed = Date.now();
			vi.spyOn(Date, "now").mockReturnValue(fixed);

			const config = { datacenterId: 3, workerId: 4 };
			const id1 = generateSnowflakeId(config);
			const id2 = generateSnowflakeId(config);

			vi.restoreAllMocks();

			expect(id1).not.toBe(id2);
		});

		it("同一設定で 1000 回連続呼び出ししても全件ユニークになる", () => {
			const config = { datacenterId: 6, workerId: 7 };
			const ids = Array.from({ length: 1000 }, () => generateSnowflakeId(config));

			expect(new Set(ids).size).toBe(ids.length);
		});

		it("異なる設定では別のジェネレータが使われ、workerId が反映される", () => {
			const idA = generateSnowflakeId({ datacenterId: 8, workerId: 9 });
			const idB = generateSnowflakeId({ datacenterId: 8, workerId: 10 });

			const parsedA = parseSnowflakeId(idA);
			const parsedB = parseSnowflakeId(idB);

			expect(parsedA.workerId).toBe(9);
			expect(parsedB.workerId).toBe(10);
			expect(idA).not.toBe(idB);
		});
	});

	describe("parseSnowflakeId", () => {
		it("should parse ID components correctly", () => {
			const config = {
				epoch: 1577836800000,
				datacenterId: 5,
				workerId: 10,
			};
			const generator = createSnowflake(config);
			const id = generator();

			const parsed = parseSnowflakeId(id, config.epoch);
			expect(parsed.datacenterId).toBe(5);
			expect(parsed.workerId).toBe(10);
			expect(parsed.sequence).toBeGreaterThanOrEqual(0);
			expect(parsed.sequence).toBeLessThanOrEqual(4095);
			expect(parsed.timestamp).toBeGreaterThan(config.epoch);
			expect(parsed.date).toBeInstanceOf(Date);
		});

		it("should use default epoch when not provided", () => {
			const id = generateSnowflakeId();
			const parsed = parseSnowflakeId(id);

			expect(parsed.timestamp).toBeGreaterThan(1577836800000);
			expect(parsed.datacenterId).toBe(0);
			expect(parsed.workerId).toBe(0);
		});

		it("should handle maximum values correctly", () => {
			const config = {
				epoch: 1577836800000,
				datacenterId: 31,
				workerId: 31,
			};
			const generator = createSnowflake(config);
			const id = generator();

			const parsed = parseSnowflakeId(id, config.epoch);
			expect(parsed.datacenterId).toBe(31);
			expect(parsed.workerId).toBe(31);
		});
	});

	describe("getSnowflakeTimestamp", () => {
		it("should extract timestamp from ID", () => {
			const generator = createSnowflake();
			const beforeGeneration = Date.now();
			const id = generator();
			const afterGeneration = Date.now();

			const timestamp = getSnowflakeTimestamp(id);
			expect(timestamp).toBeGreaterThanOrEqual(beforeGeneration);
			expect(timestamp).toBeLessThanOrEqual(afterGeneration);
		});

		it("should use custom epoch", () => {
			const customEpoch = 1000000000000;
			const config = { epoch: customEpoch };
			const generator = createSnowflake(config);
			const id = generator();

			const timestamp = getSnowflakeTimestamp(id, customEpoch);
			expect(timestamp).toBeGreaterThan(customEpoch);
		});

		it("should use default epoch when not provided", () => {
			const id = generateSnowflakeId();
			const timestamp = getSnowflakeTimestamp(id);
			expect(timestamp).toBeGreaterThan(1577836800000);
		});
	});

	describe("snowflakeToDate", () => {
		it("should convert ID to Date object", () => {
			const generator = createSnowflake();
			const beforeGeneration = new Date();
			const id = generator();
			const afterGeneration = new Date();

			const date = snowflakeToDate(id);
			expect(date).toBeInstanceOf(Date);
			expect(date.getTime()).toBeGreaterThanOrEqual(beforeGeneration.getTime());
			expect(date.getTime()).toBeLessThanOrEqual(afterGeneration.getTime());
		});

		it("should use custom epoch", () => {
			const customEpoch = 1000000000000;
			const config = { epoch: customEpoch };
			const generator = createSnowflake(config);
			const id = generator();

			const date = snowflakeToDate(id, customEpoch);
			expect(date.getTime()).toBeGreaterThan(customEpoch);
		});

		it("should use default epoch when not provided", () => {
			const id = generateSnowflakeId();
			const date = snowflakeToDate(id);
			expect(date.getTime()).toBeGreaterThan(1577836800000);
		});
	});

	describe("isValidSnowflakeId", () => {
		it("生成した有効な ID は true を返す", () => {
			const id = generateSnowflakeId();
			expect(isValidSnowflakeId(id)).toBe(true);
		});

		it("'0' は true を返す", () => {
			expect(isValidSnowflakeId("0")).toBe(true);
		});

		it("文字列以外が渡された場合は false を返す（実行時の型不正への防御）", () => {
			const isValidSnowflakeIdUnsafe = isValidSnowflakeId as (id: unknown) => boolean;
			expect(isValidSnowflakeIdUnsafe(123)).toBe(false);
		});

		it.each(["abc", "", "-1", "1.5", " 1", (2n ** 63n).toString()])(
			"'%s' は false を返す",
			(input) => {
				expect(isValidSnowflakeId(input)).toBe(false);
			}
		);
	});

	describe("不正な ID を渡した場合のエラーハンドリング", () => {
		it.each(["abc", "", "-1"])(
			"parseSnowflakeId('%s') は Invalid Snowflake ID を含む Error を投げる",
			(input) => {
				expect(() => parseSnowflakeId(input)).toThrow(/Invalid Snowflake ID/);
				try {
					parseSnowflakeId(input);
				} catch (e) {
					expect(e).toBeInstanceOf(Error);
					expect(e).not.toBeInstanceOf(SyntaxError);
				}
			}
		);

		it.each(["abc", "", "-1"])(
			"getSnowflakeTimestamp('%s') は Invalid Snowflake ID を含む Error を投げる",
			(input) => {
				expect(() => getSnowflakeTimestamp(input)).toThrow(/Invalid Snowflake ID/);
				try {
					getSnowflakeTimestamp(input);
				} catch (e) {
					expect(e).toBeInstanceOf(Error);
					expect(e).not.toBeInstanceOf(SyntaxError);
				}
			}
		);

		it.each(["abc", "", "-1"])(
			"snowflakeToDate('%s') は Invalid Snowflake ID を含む Error を投げる",
			(input) => {
				expect(() => snowflakeToDate(input)).toThrow(/Invalid Snowflake ID/);
				try {
					snowflakeToDate(input);
				} catch (e) {
					expect(e).toBeInstanceOf(Error);
					expect(e).not.toBeInstanceOf(SyntaxError);
				}
			}
		);
	});

	describe("safeParseSnowflakeId", () => {
		it.each(["abc", "", "-1"])("不正な ID '%s' の場合は null を返す", (input) => {
			expect(safeParseSnowflakeId(input)).toBeNull();
		});

		it("有効な ID の場合は parseSnowflakeId と同一の結果を返す", () => {
			const config = { epoch: 1577836800000, datacenterId: 5, workerId: 10 };
			const generator = createSnowflake(config);
			const id = generator();

			expect(safeParseSnowflakeId(id, config.epoch)).toEqual(parseSnowflakeId(id, config.epoch));
		});

		it("edge モードでも従来どおり動く", () => {
			const epoch = 1640995200000;
			const id = createSnowflake(createEdgeConfig({ epoch }))();

			expect(safeParseSnowflakeId(id, epoch, "edge")).toEqual(parseSnowflakeId(id, epoch, "edge"));
		});
	});

	describe("Integration tests", () => {
		it("should maintain chronological order across multiple generators", () => {
			const generator1 = createSnowflake({ workerId: 1 });
			const generator2 = createSnowflake({ workerId: 2 });

			const ids: string[] = [];
			// Generate IDs sequentially to ensure proper ordering
			for (let i = 0; i < 5; i++) {
				ids.push(generator1());
				ids.push(generator2());
			}

			// All IDs should be unique
			const uniqueIds = new Set(ids);
			expect(uniqueIds.size).toBe(ids.length);

			// Parse timestamps to verify chronological order
			const timestamps = ids.map((id) => getSnowflakeTimestamp(id));
			for (let i = 1; i < timestamps.length; i++) {
				expect(timestamps[i]).toBeGreaterThanOrEqual(timestamps[i - 1]);
			}
		});

		it("should handle high-frequency generation", () => {
			const generator = createSnowflake();
			const ids: string[] = [];

			// Generate many IDs quickly
			for (let i = 0; i < 1000; i++) {
				ids.push(generator());
			}

			// All IDs should be unique
			const uniqueIds = new Set(ids);
			expect(uniqueIds.size).toBe(ids.length);

			// IDs should be in ascending order
			for (let i = 1; i < ids.length; i++) {
				expect(BigInt(ids[i])).toBeGreaterThanOrEqual(BigInt(ids[i - 1]));
			}
		});
	});

	describe("edge モード（エントロピー）", () => {
		// 22bit エントロピーの最大値（datacenter + worker + sequence = 22bit）
		const MAX_ENTROPY = 2 ** 22 - 1; // 4194303

		it("worker-id を指定せずにジェネレータ関数を返す", () => {
			const generate = createSnowflake(createEdgeConfig());
			expect(typeof generate).toBe("function");
		});

		it("数値文字列の ID を生成する", () => {
			const id = createSnowflake(createEdgeConfig())();
			expect(typeof id).toBe("string");
			expect(id).toMatch(/^\d+$/);
		});

		it("生成 ID は 63bit の正の整数になる", () => {
			const id = createSnowflake(createEdgeConfig())();
			const value = BigInt(id);
			expect(value).toBeGreaterThan(0n);
			expect(value).toBeLessThan(1n << 63n);
		});

		it("datacenterId / workerId を無視する（範囲外でも例外を投げない）", () => {
			const generate = createSnowflake(createEdgeConfig({ datacenterId: 999, workerId: -10 }));
			expect(generate()).toMatch(/^\d+$/);
		});

		it("同一ミリ秒内でもエントロピーにより ID がばらつく", () => {
			const fixed = Date.now();
			vi.spyOn(Date, "now").mockReturnValue(fixed);

			const generate = createSnowflake(createEdgeConfig());
			// タイムスタンプ固定なので、ID の差分はエントロピーのみに依存する
			const ids = Array.from({ length: 1000 }, () => generate());

			vi.restoreAllMocks();

			// 22bit 乱数のため 1000 件中の重複は理論上ごく僅か（~0.12 件）。十分にばらつくことを確認
			expect(new Set(ids).size).toBeGreaterThanOrEqual(990);
		});

		it("時刻が進む高頻度生成では全 ID がユニークかつ昇順になる", () => {
			let current = Date.now();
			vi.spyOn(Date, "now").mockImplementation(() => current++);

			const generate = createSnowflake(createEdgeConfig());
			const ids: string[] = [];
			for (let i = 0; i < 10000; i++) {
				ids.push(generate());
			}

			vi.restoreAllMocks();

			expect(new Set(ids).size).toBe(ids.length);
			for (let i = 1; i < ids.length; i++) {
				expect(BigInt(ids[i])).toBeGreaterThan(BigInt(ids[i - 1]));
			}
		});

		it("カスタム epoch を反映する", () => {
			const epoch = 1640995200000; // 2022-01-01
			const before = Date.now();
			const id = createSnowflake(createEdgeConfig({ epoch }))();
			const after = Date.now();

			const timestamp = getSnowflakeTimestamp(id, epoch);
			expect(timestamp).toBeGreaterThanOrEqual(before);
			expect(timestamp).toBeLessThanOrEqual(after);
		});

		it("getSnowflakeTimestamp / snowflakeToDate が edge ID でも正しく動く", () => {
			const before = Date.now();
			const id = createSnowflake(createEdgeConfig())();
			const after = Date.now();

			const timestamp = getSnowflakeTimestamp(id);
			expect(timestamp).toBeGreaterThanOrEqual(before);
			expect(timestamp).toBeLessThanOrEqual(after);

			const date = snowflakeToDate(id);
			expect(date).toBeInstanceOf(Date);
			expect(date.getTime()).toBe(timestamp);
		});

		it("parseSnowflakeId は edge ID を entropy として返し worker 系を null にする", () => {
			const epoch = 1640995200000;
			const id = createSnowflake(createEdgeConfig({ epoch }))();

			const parsed = parseSnowflakeId(id, epoch, "edge");
			expect(parsed.datacenterId).toBeNull();
			expect(parsed.workerId).toBeNull();
			expect(parsed.sequence).toBeNull();
			expect(parsed.entropy).toBeGreaterThanOrEqual(0);
			expect(parsed.entropy).toBeLessThanOrEqual(MAX_ENTROPY);
			expect(parsed.timestamp).toBeGreaterThan(epoch);
			expect(parsed.date).toBeInstanceOf(Date);
		});

		it("parseSnowflakeId は default モードでは entropy を null にする", () => {
			const id = generateSnowflakeId({ datacenterId: 1, workerId: 2 });
			const parsed = parseSnowflakeId(id);
			expect(parsed.entropy).toBeNull();
			expect(parsed.datacenterId).toBe(1);
			expect(parsed.workerId).toBe(2);
		});

		it("generateSnowflakeId で edge モードの単発 ID を生成できる", () => {
			const id = generateSnowflakeId(createEdgeConfig());
			expect(id).toMatch(/^\d+$/);
		});
	});

	describe("monotonic edge モード", () => {
		// 22bit エントロピーの最大値（datacenter + worker + sequence = 22bit）
		const MAX_ENTROPY = 2 ** 22 - 1; // 4194303

		it("10000 件生成しても全件ユニークになる", () => {
			const generate = createSnowflake(createEdgeConfig({ monotonic: true }));
			const ids = Array.from({ length: 10000 }, () => generate());

			expect(new Set(ids).size).toBe(ids.length);
		});

		it("生成順と辞書順ソートが一致し単調増加する", () => {
			const generate = createSnowflake(createEdgeConfig({ monotonic: true }));
			const ids = Array.from({ length: 10000 }, () => generate());

			for (let i = 1; i < ids.length; i++) {
				expect(BigInt(ids[i])).toBeGreaterThan(BigInt(ids[i - 1]));
			}
		});

		it("同一ミリ秒内ではエントロピーが 1 ずつインクリメントされる", () => {
			const fixed = Date.now();
			vi.spyOn(Date, "now").mockReturnValue(fixed);

			const generate = createSnowflake(createEdgeConfig({ monotonic: true }));
			const id1 = generate();
			const id2 = generate();
			const id3 = generate();

			vi.restoreAllMocks();

			expect(BigInt(id2) - BigInt(id1)).toBe(1n);
			expect(BigInt(id3) - BigInt(id2)).toBe(1n);
		});

		it("同一ミリ秒で MAX_ENTROPY に到達すると次のミリ秒へ進む", () => {
			const start = Date.now();
			// Date.now は同一ミリ秒（start）を返し続け、エントロピー枯渇時の busy-wait でのみ
			// 呼び出し回数を進めて次ミリ秒（start + 1）に到達させる（無限ループを避ける）。
			// なお createSnowflake 内の epoch バリデーションでも Date.now が 1 回呼ばれる点を考慮する。
			let callCount = 0;
			vi.spyOn(Date, "now").mockImplementation(() => {
				callCount += 1;
				return callCount <= 4 ? start : start + 1;
			});
			// crypto.getRandomValues を MAX_ENTROPY - 1 に固定し、
			// 1 回のインクリメントで MAX_ENTROPY へ到達させる（数百万回のループを回避）
			vi.spyOn(crypto, "getRandomValues").mockImplementation(((buffer: Uint32Array) => {
				buffer[0] = MAX_ENTROPY - 1;
				return buffer;
			}) as typeof crypto.getRandomValues);

			const generate = createSnowflake(createEdgeConfig({ monotonic: true }));

			const firstId = generate(); // lastEntropy = MAX_ENTROPY - 1
			const secondId = generate(); // lastEntropy = MAX_ENTROPY（枯渇せずぎりぎり収まる）
			const overflowedId = generate(); // 枯渇し、busy-wait を経て次ミリ秒へ

			vi.restoreAllMocks();

			expect(BigInt(secondId) - BigInt(firstId)).toBe(1n);

			const firstTimestamp = getSnowflakeTimestamp(firstId);
			const overflowedTimestamp = getSnowflakeTimestamp(overflowedId);
			expect(overflowedTimestamp).toBeGreaterThan(firstTimestamp);
			expect(BigInt(overflowedId)).toBeGreaterThan(BigInt(secondId));
		});

		it("クロック巻き戻り時も throw せず ID が単調増加する", () => {
			const start = Date.now();
			let current = start;
			vi.spyOn(Date, "now").mockImplementation(() => current);

			const generate = createSnowflake(createEdgeConfig({ monotonic: true }));

			const id1 = generate();

			// クロックを巻き戻す
			current = start - 1000;
			const id2 = generate();
			const id3 = generate();

			vi.restoreAllMocks();

			expect(() => id2).not.toThrow();
			expect(BigInt(id2)).toBeGreaterThan(BigInt(id1));
			expect(BigInt(id3)).toBeGreaterThan(BigInt(id2));
		});
	});

	describe("encoding", () => {
		const epoch = 1577836800000;
		const MAX_ID = 2n ** 63n - 1n;

		test("encoding ごとに同じ値を異なる形式で返す", () => {
			const dateSpy = vi.spyOn(Date, "now").mockReturnValue(1767225600000);
			const config = { epoch, datacenterId: 3, workerId: 7 };
			const decimal = createSnowflake(config)();
			const bigint = createSnowflake({ ...config, encoding: "bigint" })();
			const base62 = createSnowflake({ ...config, encoding: "base62" })();
			dateSpy.mockRestore();

			expect(createSnowflake({ ...config, encoding: "decimal" })()).toMatch(/^\d+$/);
			expect(bigint).toBe(BigInt(decimal));
			expect(base62).toMatch(/^[0-9A-Za-z]{11}$/);
			expect(parseSnowflakeId(base62, { epoch, encoding: "base62" })).toEqual(
				parseSnowflakeId(decimal, epoch)
			);
			expect(parseSnowflakeId(bigint, epoch)).toEqual(parseSnowflakeId(decimal, epoch));
		});

		test("戻り値の型が encoding に対応し、未指定の場合は string のままになる", () => {
			const config: SnowflakeConfig = {};
			expectTypeOf(createSnowflake()).returns.toEqualTypeOf<string>();
			expectTypeOf(createSnowflake(config)).returns.toEqualTypeOf<string>();
			expectTypeOf(createSnowflake({ mode: "edge" })).returns.toEqualTypeOf<string>();
			expectTypeOf(createSnowflake({ encoding: "base62" })).returns.toEqualTypeOf<string>();
			expectTypeOf(createSnowflake({ encoding: "bigint" })).returns.toEqualTypeOf<bigint>();
			expectTypeOf(generateSnowflakeId({ encoding: "bigint" })).toEqualTypeOf<bigint>();
			expectTypeOf<ReturnType<typeof createSnowflake>>().toEqualTypeOf<() => string>();
			expectTypeOf<ReturnType<typeof generateSnowflakeId>>().toEqualTypeOf<string>();
		});

		test("base62 の辞書順が生成順と一致する", () => {
			const generate = createSnowflake({ mode: "edge", monotonic: true, encoding: "base62" });
			const ids = Array.from({ length: 5000 }, () => generate());

			expect(new Set(ids).size).toBe(ids.length);
			expect([...ids].sort()).toEqual(ids);
		});

		test.each([
			["00000000000", 0n],
			["0000000000z", 61n],
			["00000000010", 62n],
			["AzL8n0Y58m7", MAX_ID],
		])("base62 の '%s' を %s として解釈する", (id, value) => {
			expect(parseSnowflakeId(id, { encoding: "base62" })).toEqual(parseSnowflakeId(value));
		});

		test("時刻が epoch と同じ場合も base62 は 11 文字になる", () => {
			const dateSpy = vi.spyOn(Date, "now").mockReturnValue(epoch);
			const id = createSnowflake({ epoch, encoding: "base62" })();
			dateSpy.mockRestore();

			expect(id).toBe("00000000000");
		});

		test.each(["", "0", "000000000000", "0000000000-", "AzL8n0Y58m8", "zzzzzzzzzzz"])(
			"base62 として不正な '%s' を拒否する",
			(id) => {
				expect(safeParseSnowflakeId(id, { encoding: "base62" })).toBeNull();
				expect(() => parseSnowflakeId(id, { encoding: "base62" })).toThrow(/Invalid Snowflake ID/);
			}
		);

		test("bigint は 63bit の範囲内だけを有効とする", () => {
			expect(isValidSnowflakeId(0n)).toBe(true);
			expect(isValidSnowflakeId(MAX_ID)).toBe(true);
			expect(isValidSnowflakeId(-1n)).toBe(false);
			expect(isValidSnowflakeId(MAX_ID + 1n)).toBe(false);
		});

		test("生成時の config をそのまま解析に渡せる", () => {
			const config = { epoch: 1640995200000, mode: "edge", encoding: "base62" } as const;
			const id = generateSnowflakeId(config);
			const parsed = parseSnowflakeId(id, config);

			expect(parsed.workerId).toBeNull();
			expect(parsed.entropy).toBeGreaterThanOrEqual(0);
			expect(getSnowflakeTimestamp(id, config)).toBe(parsed.timestamp);
			expect(snowflakeToDate(id, config)).toEqual(parsed.date);
			expect(safeParseSnowflakeId(id, config)).toEqual(parsed);
		});

		test("generateSnowflakeId は encoding が異なる呼び出しでも同じ ID を発行しない", () => {
			const dateSpy = vi.spyOn(Date, "now").mockReturnValue(1767225600000);
			const config = { datacenterId: 9, workerId: 9 };
			const first = generateSnowflakeId({ ...config, encoding: "bigint" });
			const second = generateSnowflakeId(config);
			dateSpy.mockRestore();

			expect(BigInt(second) - first).toBe(1n);
		});
	});

	describe("bits", () => {
		const epoch = 1735689600000; // 2025-01-01
		const bits = { datacenter: 0, worker: 16, sequence: 6 };

		test("指定したビット幅で生成した ID を同じ config で解析できる", () => {
			const config = { epoch, workerId: 65535, bits };
			const generate = createSnowflake(config);
			const id = generate();

			expect(isValidSnowflakeId(id)).toBe(true);
			expect(parseSnowflakeId(id, config)).toMatchObject({ datacenterId: 0, workerId: 65535 });
			expect(getSnowflakeTimestamp(id, config)).toBe(parseSnowflakeId(id, config).timestamp);
			expect(snowflakeToDate(id, config)).toEqual(parseSnowflakeId(id, config).date);
		});

		test("合計がデフォルトと異なるビット幅でも各値を復元できる", () => {
			const now = epoch + 123_456_789;
			const dateSpy = vi.spyOn(Date, "now").mockReturnValue(now);
			const config = {
				epoch,
				datacenterId: 5,
				workerId: 1000,
				bits: { datacenter: 3, worker: 10, sequence: 4 },
				encoding: "base62",
			} as const;
			const generate = createSnowflake(config);
			generate();
			const id = generate();
			dateSpy.mockRestore();

			expect(parseSnowflakeId(id, config)).toMatchObject({
				timestamp: now,
				datacenterId: 5,
				workerId: 1000,
				sequence: 1,
			});
		});

		test("一部だけ指定した場合は残りにデフォルト値を使用する", () => {
			const config = { epoch, datacenterId: 31, workerId: 255, bits: { worker: 8 } };

			expect(parseSnowflakeId(createSnowflake(config)(), config)).toMatchObject({
				datacenterId: 31,
				workerId: 255,
			});
		});

		test("デフォルトと同じビット幅を指定した場合は未指定と同じ ID になる", () => {
			const dateSpy = vi.spyOn(Date, "now").mockReturnValue(epoch + 1000);
			const config = { epoch, datacenterId: 3, workerId: 7 };
			const id = createSnowflake(config)();
			const idWithBits = createSnowflake({
				...config,
				bits: { datacenter: 5, worker: 5, sequence: 12 },
			})();
			dateSpy.mockRestore();

			expect(idWithBits).toBe(id);
		});

		test("sequence を使い切ると次のミリ秒へ進む", () => {
			let calls = 0;
			// 生成器の作成と最初の 3 回の生成は同じ時刻を返し、その後に時刻を進める
			const dateSpy = vi.spyOn(Date, "now").mockImplementation(() => epoch + (calls++ < 4 ? 0 : 1));
			const config = { epoch, bits: { sequence: 1 } };
			const generate = createSnowflake(config);
			const ids = [generate(), generate(), generate()];
			dateSpy.mockRestore();

			expect(ids.map((id) => parseSnowflakeId(id, config))).toMatchObject([
				{ timestamp: epoch, sequence: 0 },
				{ timestamp: epoch, sequence: 1 },
				{ timestamp: epoch + 1, sequence: 0 },
			]);
		});

		test("edge モードではビット幅の合計をエントロピーに使用する", () => {
			const config = {
				epoch,
				mode: "edge",
				bits: { worker: 0, datacenter: 0, sequence: 8 },
			} as const;
			const generate = createSnowflake(config);
			const entropies = Array.from(
				{ length: 200 },
				() => parseSnowflakeId(generate(), config).entropy ?? -1
			);

			expect(Math.min(...entropies)).toBeGreaterThanOrEqual(0);
			expect(Math.max(...entropies)).toBeLessThanOrEqual(255);
			expect(new Set(entropies).size).toBeGreaterThan(1);
		});

		test("monotonic edge モードは狭いエントロピーを使い切っても単調増加する", () => {
			const config = {
				epoch,
				mode: "edge",
				monotonic: true,
				encoding: "bigint",
				bits: { datacenter: 0, worker: 0, sequence: 4 },
			} as const;
			const generate = createSnowflake(config);
			const ids = Array.from({ length: 100 }, () => generate());

			expect(ids.every((id, i) => i === 0 || id > ids[i - 1])).toBe(true);
		});

		test.each([
			[{ worker: -1 }, "Bit width of worker must be a non-negative integer"],
			[{ sequence: 1.5 }, "Bit width of sequence must be a non-negative integer"],
			[{ datacenter: Number.NaN }, "Bit width of datacenter must be a non-negative integer"],
			[{ worker: 16 }, "must not exceed 31 (got 33)"],
		])("不正なビット幅 %o は例外を投げる", (invalidBits, message) => {
			expect(() => createSnowflake({ epoch, bits: invalidBits })).toThrow(message);
			expect(() => parseSnowflakeId("1", { bits: invalidBits })).toThrow(message);
		});

		test("ID の上限はビット幅に応じて変わる", () => {
			expect(() => createSnowflake({ epoch, workerId: 65536, bits })).toThrow(
				"Worker ID must be between 0 and 65535"
			);
			expect(() => createSnowflake({ epoch, datacenterId: 1, bits })).toThrow(
				"Datacenter ID must be between 0 and 0"
			);
		});

		test("epoch からの経過時間が timestamp のビット幅を超える場合は例外を投げる", () => {
			const message = "Time elapsed since epoch does not fit in the timestamp bits";
			const wideBits = { datacenter: 0, worker: 16, sequence: 15 }; // timestamp は 32bit
			expect(() => createSnowflake({ epoch: 0, bits: wideBits })).toThrow(message);

			const dateSpy = vi.spyOn(Date, "now").mockReturnValue(epoch + 2 ** 32 - 1);
			const generate = createSnowflake({ epoch, workerId: 65535, bits: wideBits });
			expect(isValidSnowflakeId(generate())).toBe(true);
			dateSpy.mockReturnValue(epoch + 2 ** 32);
			expect(() => generate()).toThrow(message);
			dateSpy.mockRestore();
		});

		test("generateSnowflakeId はビット幅ごとに別の生成器を使用する", () => {
			const config = { epoch, workerId: 20, bits };

			expect(parseSnowflakeId(generateSnowflakeId({ epoch, workerId: 20 }), epoch).workerId).toBe(
				20
			);
			expect(parseSnowflakeId(generateSnowflakeId(config), config).workerId).toBe(20);
		});
	});
});
