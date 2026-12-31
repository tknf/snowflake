<div align="center">
  <img src="https://raw.githubusercontent.com/tknf/snowflake/main/docs/snowflake.png" alt="Snowflake Logo" width="250" height="auto">
  <h1>@tknf/snowflake</h1>
  <p>A zero-dependency TypeScript library for generating sortable unique IDs for distributed systems</p>
</div>

<hr />

[![Github Workflow Status](https://img.shields.io/github/actions/workflow/status/tknf/snowflake/ci.yaml?branch=main)](https://github.com/tknf/snowflake/actions)
[![Github](https://img.shields.io/github/license/tknf/snowflake)](https://github.com/tknf/snowflake/blob/main/LICENSE)
[![npm](https://img.shields.io/npm/v/@tknf/snowflake)](https://www.npmjs.com/package/@tknf/snowflake)
[![npm bundle size](https://img.shields.io/bundlephobia/min/@tknf/snowflake)](https://bundlephobia.com/package/@tknf/snowflake)
[![npm bundle size](https://img.shields.io/bundlephobia/minzip/@tknf/snowflake)](https://bundlephobia.com/package/@tknf/snowflake)
[![Github commit activity](https://img.shields.io/github/commit-activity/m/tknf/snowflake)](https://github.com/tknf/snowflake/pulse)
[![GitHub last commit](https://img.shields.io/github/last-commit/tknf/snowflake)](https://github.com/tknf/snowflake/commits/main)
[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/tknf/snowflake)

## Features

- Runs in browsers, Node.js, Service Workers, and Edge Workers (such as Cloudflare Workers)
- Supports an opt-in edge mode (`mode: 'edge'`) that fills the non-timestamp bits with cryptographic randomness instead of assigned worker IDs
- Outputs decimal strings (default), native `bigint`, or URL-safe `base62`
- Supports custom bit layouts for the datacenter, worker, and sequence fields (for example, more than 32 workers)
- Has a function-based API without classes and no runtime dependencies
- Produces chronologically sortable IDs

## Installation

```bash
npm install @tknf/snowflake
```

## Quick Start

### Basic Usage

```typescript
import { createSnowflake, generateSnowflakeId } from '@tknf/snowflake';

// Create a generator function
const generateId = createSnowflake();
const id1 = generateId(); // "926321432391057408"
const id2 = generateId(); // "926321432391057409"

// Or generate a single ID
const id = generateSnowflakeId(); // "926321432399446016"
```

> Create one generator and reuse it. Each `createSnowflake` generator has its own sequence, so two
> generators with the same `datacenterId` and `workerId` can return the same ID within the same
> millisecond. `generateSnowflakeId` shares one generator per config, but not with the generators
> returned by `createSnowflake`.

### Custom Configuration

```typescript
import { createSnowflake } from '@tknf/snowflake';

const generateId = createSnowflake({
  epoch: 1640995200000,     // Custom epoch (2022-01-01)
  datacenterId: 1,          // Datacenter ID (0-31)
  workerId: 5               // Worker ID (0-31)
});

const id = generateId();
```

### Edge Mode (Entropy)

For serverless / edge runtimes (e.g. Cloudflare Workers) where you **cannot assign a stable
`workerId`** to each ephemeral isolate, use `mode: 'edge'`. The non-timestamp bits (22 by default)
are filled with **cryptographic randomness** (`crypto.getRandomValues`) instead of an assigned
`(datacenterId, workerId)` and sequence. This removes the need for worker-id assignment and
provides **probabilistic** uniqueness via "timestamp + 22-bit entropy".

```typescript
import { createSnowflake } from '@tknf/snowflake';

// No datacenterId / workerId required
const generateId = createSnowflake({ mode: 'edge', epoch: 1640995200000 });
const id = generateId(); // "529448671645794301" (numeric string, chronologically sortable)
```

- `mode` defaults to `'default'` (the existing assigned worker-id behavior). `'edge'` is opt-in.
- In edge mode `datacenterId` / `workerId` are **ignored** (even if provided).
- The output format is the same as in default mode: by default, a numeric string that fits in a 63-bit positive integer (storable in a
  SQLite / Turso `INTEGER` column) and remains chronologically sortable at millisecond granularity.

> **Uniqueness is probabilistic.** With the default layout, 22 bits = 4,194,304 possibilities per millisecond. When `k` IDs
> are generated within the same millisecond, the collision probability (birthday bound) is
> approximately `k² / (2·2²²)` (e.g. ~0.12% at 100 IDs/ms). Because of this, consumers **should add
> a DB `UNIQUE` constraint and retry-on-collision as a backstop** so that even a theoretical
> collision causes no actual harm.

#### Clock-backwards behavior

- **`default` mode**: if the system clock moves backwards, the generator **throws** an
  error (`"Clock moved backwards. Refusing to generate id"`) to avoid emitting a duplicate or
  out-of-order ID.
- **`edge` mode**: backwards clock movement is **not** checked, and generation **continues**
  regardless. This is intentional: edge mode is meant to keep working in ephemeral/serverless
  environments without throwing, and the entropy (22 bits by default) already makes the resulting
  collision risk negligible.

Approximate collision probability for `n` IDs generated within the same millisecond in edge
mode with the default bit layout (birthday approximation, `p ≈ n² / 2²³`):

| IDs per millisecond | Collision probability |
| -------------------- | ---------------------- |
| 10                    | ~0.001%                |
| 100                   | ~0.12%                 |
| 1,000                 | ~11%                   |

If you need to generate a large volume of IDs from a single long-lived process, prefer
`default` mode (with an assigned `datacenterId` / `workerId`), which avoids this probabilistic
risk entirely. If you need strict monotonicity without a stable worker id, see
[Monotonic edge mode](#monotonic-edge-mode) below.

#### Monotonic edge mode

Pass `monotonic: true` alongside `mode: 'edge'` to guarantee strict uniqueness and
generation-order sortability **within a single generator**:

```typescript
import { createSnowflake } from '@tknf/snowflake';

const generateId = createSnowflake({ mode: 'edge', monotonic: true });
const id1 = generateId();
const id2 = generateId();
// id1 < id2 is guaranteed, even when generated within the same millisecond
```

- Within the same millisecond, instead of drawing a fresh random entropy value each time,
  the generator increments the previous entropy value. This makes every ID produced by a
  single `createSnowflake` generator strictly unique and sorted in generation order.
- If the entropy space (22 bits by default) is exhausted within a millisecond, the generator waits for
  the next millisecond and draws a fresh random entropy value.
- If the system clock moves backwards, the generator does **not** throw; it keeps using
  the last observed timestamp so IDs keep increasing monotonically instead of duplicating
  or going out of order.
- Uniqueness and ordering guarantees apply **per generator**. Across multiple independent
  generators (e.g. multiple edge isolates), uniqueness remains probabilistic, the same as
  regular edge mode.

### Output Encoding

IDs are decimal strings by default. Pass `encoding` to change the representation; the
underlying 63-bit value stays the same:

```typescript
import { createSnowflake, parseSnowflakeId } from '@tknf/snowflake';

createSnowflake()();                       // "926321432391057408" (string)
createSnowflake({ encoding: 'bigint' })(); // 926321432391057408n (bigint)
createSnowflake({ encoding: 'base62' })(); // "16QYqHSCt3g" (string)

// Pass the same encoding when parsing base62 IDs
parseSnowflakeId('16QYqHSCt3g', { encoding: 'base62' });
```

- `'bigint'` can be written to a `BIGINT` column without converting from a string. Note that
  `JSON.stringify` cannot serialize `bigint` values.
- `'base62'` uses `0-9A-Za-z` and is always 11 characters (zero-padded), so sorting by code
  point matches the numeric order.

> base62 IDs are **case-sensitive**. Store them in a column with a case-sensitive (binary)
> collation; a case-insensitive one treats distinct IDs as equal and breaks the sort order.

### Custom Bit Layout

Use `bits` to trade off the number of nodes, the throughput and the usable period. This is
useful when 32 workers are not enough, such as in a large Kubernetes cluster:

```typescript
import { createSnowflake, parseSnowflakeId } from '@tknf/snowflake';

const config = {
  epoch: 1735689600000, // 2025-01-01
  workerId: 40000,
  bits: {
    datacenter: 0, // Not used
    worker: 16,    // 65,536 workers
    sequence: 6    // 64 IDs per millisecond per worker
  }
};

const id = createSnowflake(config)();

// Pass the same layout when parsing
parseSnowflakeId(id, config).workerId; // 40000
```

- Omitted widths keep their defaults (datacenter 5 / worker 5 / sequence 12).
- The timestamp uses the rest of the 63 bits. The total of the three widths must not exceed 31.
- In edge mode the total of the three widths is the entropy width, so narrowing them raises the
  collision probability.

| Total of the three widths | Timestamp | Usable period from `epoch` |
| ------------------------- | --------- | -------------------------- |
| 22 (default)              | 41 bits   | ~69 years                  |
| 24                        | 39 bits   | ~17 years                  |
| 26                        | 37 bits   | ~4 years                   |

An error is thrown once the time elapsed since `epoch` no longer fits in the timestamp bits.

> Timestamps are always in milliseconds, so IDs are not compatible with Sonyflake, which uses
> 10 ms units. The layout is not embedded in the ID: do not mix layouts in the same ID space, and
> do not change the layout of an existing one, because uniqueness and ordering would be lost.

### Node.js Environment Variables

```typescript
// src/node.ts - Node.js specific utilities
import { createSnowflakeFromEnv, generateFromEnv } from '@tknf/snowflake/node';

// Set environment variables
process.env.SNOWFLAKE_EPOCH = '1640995200000';
process.env.SNOWFLAKE_DATACENTER_ID = '1';
process.env.SNOWFLAKE_WORKER_ID = '5';

// Create generator from environment
const generateId = createSnowflakeFromEnv();
const id1 = generateId();

// Or generate single ID from environment
const id2 = generateFromEnv();

// Override environment with custom config
const id3 = generateFromEnv({ workerId: 10 });
```

### Browser Usage

```typescript
// src/browser.ts - Browser specific utilities
import { 
  createSnowflakeFromStorage, 
  generateFromStorage,
  initializeBrowserConfig,
  saveConfigToStorage 
} from '@tknf/snowflake/browser';

// Initialize browser-specific config (auto-generated from browser characteristics)
const config = initializeBrowserConfig({ 
  save: true, // Save to localStorage
  config: { epoch: 1640995200000 } // Optional custom config
});

// Create generator using localStorage + browser fingerprint
const generateId = createSnowflakeFromStorage();
const id1 = generateId();

// Or generate single ID from storage
const id2 = generateFromStorage();

// Manual config management
saveConfigToStorage({ datacenterId: 5, workerId: 10 });
const id3 = generateFromStorage();
```

## API Reference

### Core Functions

#### `createSnowflake(config?)`

Creates a Snowflake ID generator function.

**Parameters:**
- `config` (optional): Configuration object
  - `epoch` (number): Custom epoch timestamp in milliseconds (default: 2020-01-01)
  - `datacenterId` (number): Datacenter ID (0-31, default: 0). Ignored when `mode` is `'edge'`.
  - `workerId` (number): Worker ID (0-31, default: 0). Ignored when `mode` is `'edge'`.
  - `mode` (`'default' | 'edge'`): Generation mode (default: `'default'`). See [Edge Mode (Entropy)](#edge-mode-entropy).
  - `monotonic` (boolean): Monotonic entropy for `'edge'` mode (default: `false`). Ignored in `'default'` mode. See [Monotonic edge mode](#monotonic-edge-mode).
  - `encoding` (`'decimal' | 'bigint' | 'base62'`): Output encoding (default: `'decimal'`). See [Output Encoding](#output-encoding).
  - `bits` (`{ datacenter?, worker?, sequence? }`): Bit widths of the components (default: 5 / 5 / 12). Changes the ID ranges above. See [Custom Bit Layout](#custom-bit-layout).

**Returns:** Function that generates Snowflake IDs as strings (or `bigint` when `encoding` is `'bigint'`)

```typescript
const generator = createSnowflake({
  epoch: 1577836800000,
  datacenterId: 1,
  workerId: 2
});

const id = generator(); // "264905530269638656"
```

#### `generateSnowflakeId(config?)`

Generates a single Snowflake ID.

**Parameters:**
- `config` (optional): Same as `createSnowflake`

**Returns:** Snowflake ID as string (or `bigint` when `encoding` is `'bigint'`)

```typescript
const id = generateSnowflakeId({
  datacenterId: 1,
  workerId: 2
});
```

#### `parseSnowflakeId(id, epoch?, mode?)` / `parseSnowflakeId(id, options?)`

Parses a Snowflake ID into its components.

**Parameters:**
- `id` (string | bigint): Snowflake ID to parse
- `options` (optional): `{ epoch, mode, encoding, bits }`. The config used for generation can be passed as is. `encoding` is required for base62 IDs, because they cannot be told apart from decimal IDs; `bigint` IDs are always accepted.
- `epoch` (number, optional): Epoch used for generation (default: 2020-01-01)
- `mode` (`'default' | 'edge'`, optional): Mode the ID was generated with (default: `'default'`). `mode` in `options` takes precedence. Edge IDs are bit-indistinguishable from default IDs, so you must pass the mode you generated with.

**Returns (default mode):** Object containing:
- `timestamp` (number): Generation timestamp
- `datacenterId` (number): Datacenter ID
- `workerId` (number): Worker ID
- `sequence` (number): Sequence number
- `entropy` (null): Always `null` in default mode
- `date` (Date): Generation date

**Returns (edge mode):** In edge mode the non-timestamp bits are random, so the worker fields are
**meaningless**. They are returned as `null` and the raw value is returned as `entropy`:
- `timestamp` (number): Generation timestamp
- `datacenterId` / `workerId` / `sequence` (null): Not meaningful in edge mode
- `entropy` (number): The random value (0–4,194,303 with the default bit layout)
- `date` (Date): Generation date

```typescript
// default mode
const parsed = parseSnowflakeId("264905530269638656");
// { timestamp: 1640995200123, datacenterId: 1, workerId: 2, sequence: 0, entropy: null, date: ... }

// base62
const base62Parsed = parseSnowflakeId("16QYqHSCt3g", { encoding: "base62" });

// edge mode
const edgeParsed = parseSnowflakeId("529448671645794301", 1640995200000, "edge");
// { timestamp: 1767225600000, datacenterId: null, workerId: null, sequence: null, entropy: 4194301, date: ... }
```

> `getSnowflakeTimestamp` and `snowflakeToDate` read only the timestamp bits, so they work
> identically for both default and edge IDs (no `mode` argument needed).

#### `safeParseSnowflakeId(id, epoch?, mode?)` / `safeParseSnowflakeId(id, options?)`

Same as `parseSnowflakeId`, but returns `null` instead of throwing when the ID is invalid. Invalid
`bits` still throw.

```typescript
safeParseSnowflakeId("invalid"); // null
safeParseSnowflakeId("16QYqHSCt3g", { encoding: "base62" })?.date;
```

#### `isValidSnowflakeId(id)`

Checks whether a decimal string or `bigint` is a non-negative integer that fits in 63 bits. It
does not accept base62 IDs; use `safeParseSnowflakeId` with `encoding: 'base62'` for those.

**Returns:** `boolean`

```typescript
isValidSnowflakeId("264905530269638656"); // true
isValidSnowflakeId("invalid");            // false
```

#### `getSnowflakeTimestamp(id, epochOrOptions?)`

Extracts timestamp from a Snowflake ID.

**Parameters:**
- `id` (string | bigint): Snowflake ID
- `epochOrOptions` (number | object, optional): Epoch used for generation, or the same options as `parseSnowflakeId`

**Returns:** Timestamp in milliseconds

```typescript
const timestamp = getSnowflakeTimestamp("264905530269638656");
console.log(timestamp); // 1640995200123
```

#### `snowflakeToDate(id, epochOrOptions?)`

Converts a Snowflake ID to a Date object.

**Parameters:**
- `id` (string | bigint): Snowflake ID
- `epochOrOptions` (number | object, optional): Epoch used for generation, or the same options as `parseSnowflakeId`

**Returns:** Date object

```typescript
const date = snowflakeToDate("264905530269638656");
console.log(date); // 2022-01-01T00:00:00.123Z
```

### Node.js Utilities

Import from `@tknf/snowflake/node` for Node.js-specific features:

#### Environment Variables

- `SNOWFLAKE_EPOCH`: Custom epoch timestamp
- `SNOWFLAKE_DATACENTER_ID`: Datacenter ID (0-31)
- `SNOWFLAKE_WORKER_ID`: Worker ID (0-31)

The ranges change when you pass [`bits`](#custom-bit-layout).

#### `loadConfigFromEnv({ bits }?)`

Loads configuration from environment variables. Pass `bits` to validate the IDs against a
[custom bit layout](#custom-bit-layout) instead of 0-31.

```typescript
const config = loadConfigFromEnv();
// Returns SnowflakeConfig object based on environment variables
```

#### `createSnowflakeFromEnv(overrides?)`

Creates a generator with environment configuration.

```typescript
const generator = createSnowflakeFromEnv({ workerId: 5 });
```

#### `generateFromEnv(overrides?)`

Generates a single ID with environment configuration.

```typescript
const id = generateFromEnv({ datacenterId: 2 });
```

### Browser Utilities

Import from `@tknf/snowflake/browser` for browser-specific features:

> Fingerprint-derived IDs (datacenter/worker) can collide across multiple tabs of the
> same browser or environments with identical characteristics, since sequence state is
> independent per tab. If you generate IDs from multiple concurrent contexts, prefer
> `mode: 'edge'` instead. See [Edge Mode (Entropy)](#edge-mode-entropy).

#### LocalStorage Keys

- `snowflake.epoch`: Custom epoch timestamp
- `snowflake.datacenterId`: Datacenter ID (0-31)
- `snowflake.workerId`: Worker ID (0-31)

The ranges change when you pass [`bits`](#custom-bit-layout).

#### `generateBrowserConfig({ bits }?)`

Generates browser-specific configuration based on browser characteristics (user agent, timezone, screen properties, etc.).

```typescript
const config = generateBrowserConfig();
// Returns consistent config for the same browser environment
```

#### `loadConfigFromStorage({ bits }?)`

Loads configuration from localStorage. `bits` is not stored, so pass it when you use a
[custom bit layout](#custom-bit-layout).

```typescript
const config = loadConfigFromStorage();
// Returns SnowflakeConfig object from localStorage
```

#### `saveConfigToStorage(config)`

Saves configuration to localStorage.

```typescript
saveConfigToStorage({ datacenterId: 5, workerId: 10 });
```

#### `createSnowflakeFromStorage(overrides?)`

Creates a generator with localStorage configuration and browser fingerprinting fallback.

```typescript
const generator = createSnowflakeFromStorage({ epoch: 1640995200000 });
```

#### `generateFromStorage(overrides?)`

Generates a single ID with localStorage configuration and browser fingerprinting fallback.

```typescript
const id = generateFromStorage({ workerId: 15 });
```

#### `initializeBrowserConfig(options?)`

Initializes browser-specific configuration with optional localStorage persistence.

**Parameters:**
- `options.save` (boolean): Whether to save to localStorage (default: false)
- `options.config` (SnowflakeConfig): Custom configuration to merge

```typescript
const config = initializeBrowserConfig({
  save: true,
  config: { epoch: 1640995200000 }
});
```

#### `clearStoredConfig()`

Clears all stored configuration from localStorage.

```typescript
clearStoredConfig();
```

#### `getBrowserFingerprint()`

Gets the browser fingerprint for debugging.

```typescript
const fingerprint = getBrowserFingerprint();
// Returns object with datacenterId, workerId, timezone, userAgent, screen info, etc.
```

## ID Format

Snowflake IDs are 64-bit integers. The default layout is shown below; the widths of all fields except
the unused bit change with [`bits`](#custom-bit-layout).

```
 1 bit   |  41 bits  |  5 bits   |  5 bits  | 12 bits
unused   | timestamp | datacenter| worker   | sequence
```

- **Timestamp (41 bits)**: Milliseconds since custom epoch
- **Datacenter ID (5 bits)**: Identifies the datacenter (0-31)
- **Worker ID (5 bits)**: Identifies the worker process (0-31)  
- **Sequence (12 bits)**: Counter for same-millisecond generation (0-4095)

In **edge mode** (`mode: 'edge'`), the `datacenter | worker | sequence` block is replaced by 22 bits
of cryptographic randomness:

```
 1 bit   |  41 bits  |        22 bits
unused   | timestamp |   random entropy (crypto)
  0      |  ms-epoch |   getRandomValues
```

- **Timestamp (41 bits)**: Milliseconds since custom epoch (same position as default mode)
- **Entropy (22 bits)**: `crypto.getRandomValues` (0-4,194,303)

## Examples

### High-Frequency Generation

```typescript
const generator = createSnowflake({ workerId: 1 });

// Generate 1000 IDs quickly
const ids = [];
for (let i = 0; i < 1000; i++) {
  ids.push(generator());
}

// All IDs are unique and sortable
console.log(ids.length === new Set(ids).size); // true
```

### Multiple Workers

```typescript
const worker1 = createSnowflake({ workerId: 1 });
const worker2 = createSnowflake({ workerId: 2 });

const id1 = worker1(); // From worker 1
const id2 = worker2(); // From worker 2

// IDs from different workers are still unique
console.log(id1 !== id2); // true
```

### Browser Application

```typescript
// React/Vue/etc. application
import { initializeBrowserConfig, createSnowflakeFromStorage } from '@tknf/snowflake/browser';

// Initialize on app startup
const config = initializeBrowserConfig({ 
  save: true, // Persist across browser sessions
  config: { epoch: 1640995200000 }
});

const generator = createSnowflakeFromStorage();

// Use in your app
function createNewRecord() {
  const id = generator();
  console.log('New record ID:', id);
  return id;
}
```

### Service Workers

```typescript
// Service Worker example
// sw.js
importScripts('https://unpkg.com/@tknf/snowflake/dist/snowflake.min.js');

// Create once, not per message, so that IDs stay unique within the same millisecond
const generator = Snowflake.createSnowflake({
  datacenterId: 1,
  workerId: 5
});

self.addEventListener('message', (event) => {
  if (event.data.type === 'GENERATE_ID') {
    const id = generator();
    
    // Send back to main thread
    self.clients.matchAll().then(clients => {
      for (const client of clients) {
        client.postMessage({
          type: 'ID_GENERATED',
          data: { id }
        });
      }
    });
  }
});

// Main thread
const registration = await navigator.serviceWorker.ready;
registration.active.postMessage({
  type: 'GENERATE_ID'
});
```

### Cloudflare Workers & Durable Objects

#### Workers (stateless)

In Workers your code runs across many ephemeral isolates, so you cannot assign a stable `workerId`
(reading `env.WORKER_ID` gives every isolate the same value, which risks collisions). Use
`mode: 'edge'` so uniqueness comes from cryptographic entropy instead of an assigned worker number.

Create the generator **once at module scope**, not per request. This lets a reused isolate keep
its state (and, for monotonic edge mode below, its ordering guarantees) instead of paying setup
cost on every invocation:

```typescript
import { createSnowflake } from '@tknf/snowflake';

// Create once at module scope, not per-request
const generateId = createSnowflake({ mode: 'edge' });

export default {
  async fetch(request): Promise<Response> {
    return new Response(generateId());
  },
} satisfies ExportedHandler;
```

> Edge mode is probabilistic; pair it with a DB `UNIQUE` constraint and retry-on-collision
> (e.g. when using a single-writer Turso/SQLite). See [Edge Mode (Entropy)](#edge-mode-entropy).

#### High-throughput single context: monotonic edge mode

If a single isolate needs to generate many IDs in quick succession (e.g. a batch job or a
hot request path), add `monotonic: true`:

```typescript
const generateId = createSnowflake({ mode: 'edge', monotonic: true });
```

Within the same isolate, IDs are guaranteed to be strictly unique and sorted in generation
order, even when produced in the same millisecond. See
[Monotonic edge mode](#monotonic-edge-mode) for the full guarantees and behavior when the
entropy space is exhausted.

#### Durable Objects

A Durable Object instance processes requests serially (one at a time, single-threaded), so
the collision risk that motivates edge mode does not apply within a single DO; `default` mode is
safe to use there. Derive a stable `workerId` from the DO's own ID so IDs generated by the same
instance share a consistent worker identity:

```typescript
import { DurableObject } from 'cloudflare:workers';
import { createSnowflake } from '@tknf/snowflake';

export class IdGenerator extends DurableObject {
  // Derive a stable workerId from the DO's own ID
  #generate = createSnowflake({
    workerId: Number(BigInt('0x' + this.ctx.id.toString().slice(0, 8)) % 32n),
  });

  async newId(): Promise<string> {
    return this.#generate();
  }
}
```

> This only guarantees uniqueness within one DO instance. `workerId` has 32 (0-31) possible values,
> so any two instances have a 1 in 32 chance of deriving the same one, and can then return the same
> ID. If IDs must be unique across instances, use `mode: 'edge'` instead.

#### Service Worker

See [`examples/worker`](examples/worker) for a runnable Service Worker example.

### Browser Fingerprinting

```typescript
import { getBrowserFingerprint, generateBrowserConfig } from '@tknf/snowflake/browser';

// Get detailed browser information
const fingerprint = getBrowserFingerprint();
console.log('Browser fingerprint:', fingerprint);

// Consistent config for same browser
const config1 = generateBrowserConfig();
const config2 = generateBrowserConfig();
console.log(config1.workerId === config2.workerId); // true - same browser = same workerId
```

## Example Usage

The repository includes examples for different environments:

- **`examples/browser/`**: Browser example with Vite+ and TypeScript
- **`examples/iife/`**: IIFE browser example with localStorage integration
- **`examples/node/`**: Node.js example with environment variables
- **`examples/worker/`**: Service Worker example with background generation

### Running Examples

The examples are part of the pnpm workspace, so install dependencies and build the library once from
the repository root:

```bash
vp install
vp pack
```

Then start an example from its directory (`browser`, `iife`, `node` or `worker`):

```bash
cd examples/browser
pnpm run start
```

## Development

This project uses [Vite+](https://viteplus.dev) as its unified toolchain: bundling with tsdown, linting with Oxlint, formatting with Oxfmt, and testing with Vitest, all driven by the `vp` CLI.

### Setup

```bash
git clone git@github.com:tknf/snowflake.git
cd snowflake
vp install
```

### Commands

```bash
# Build the library
vp pack

# Run tests
vp test run

# Run tests with coverage
vp test run --coverage

# Format + lint + type-check in one pass
vp check

# Lint only / format only
vp lint
vp fmt
```

### Project Structure

```
src/
├── index.ts         # Core Snowflake logic (platform-agnostic)
├── layout.ts        # Bit layout calculation (internal)
├── node.ts          # Node.js-specific utilities
├── browser.ts       # Browser-specific utilities
├── iife.ts          # IIFE build for browser usage
├── index.test.ts    # Core functionality tests
├── node.test.ts     # Node.js utilities tests
└── browser.test.ts  # Browser utilities tests

examples/
├── browser/         # Browser example (Vite+)
├── iife/            # IIFE browser example
├── node/            # Node.js example
└── worker/          # Service Worker example
```

## Requirements

- **Runtime**: An environment with `BigInt`. Edge mode also needs a global `crypto.getRandomValues`,
  which is available by default in Node.js 20 and later
- **Development**: Node.js 22.13+ (required by pnpm 11)

## License

MIT License - see [LICENSE](LICENSE) file for details.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Ensure checks pass: `vp check`
5. Ensure tests pass: `vp test run`
6. Submit a pull request
