# Snowflake Node.js Example

Node.js example for `@tknf/snowflake` covering ID generation, environment variable configuration, parsing, and benchmarks.

## Setup

1. Install dependencies and build the library from the project root:
   ```bash
   vp install
   vp pack
   ```

2. Run the example from this directory:
   ```bash
   pnpm run start
   ```

## Features Demonstrated

### Basic ID Generation
- Single ID generation and batch generation with the same generator
- Uniqueness verification and basic error handling

### Environment Variable Configuration
- Loading configuration from `SNOWFLAKE_EPOCH`, `SNOWFLAKE_DATACENTER_ID`, and `SNOWFLAKE_WORKER_ID`
- Dynamic environment variable testing and validation

### Custom Configuration
- Custom epoch, datacenter ID, and worker ID configuration
- Validation and error handling for invalid configurations

### ID Analysis and Parsing
- Parsing Snowflake IDs into components (including custom epochs)
- Extracting timestamps and converting IDs to dates

### Performance Testing
- Batch generation benchmarks (1K, 10K, 100K IDs) with throughput reporting
- Uniqueness verification at scale

### Concurrency Testing
- Generators with different worker IDs, run one after another in a single process
- Uniqueness verification across the workers and throughput measurement

### Node.js Specific Features
- Process-based worker ID generation
- Platform-specific datacenter ID assignment
- Environment variable test scenarios
- Process information logging

### Error Handling
- Configuration validation
- Invalid ID parsing
- Environment variable validation

## Environment Variables

The library supports the following environment variables:

```bash
# Custom epoch timestamp (milliseconds)
export SNOWFLAKE_EPOCH=1577836800000

# Datacenter ID (0-31 with the default bit layout)
export SNOWFLAKE_DATACENTER_ID=5

# Worker ID (0-31 with the default bit layout)
export SNOWFLAKE_WORKER_ID=10
```

## Example Usage

```typescript
import { createSnowflake, generateSnowflakeId } from "@tknf/snowflake";
import { loadConfigFromEnv, generateFromEnv } from "@tknf/snowflake/node";

// Basic usage
const id = generateSnowflakeId();

// Using environment configuration
const envId = generateFromEnv();

// Custom configuration
const generator = createSnowflake({
  epoch: 1609459200000, // 2021-01-01
  datacenterId: 1,
  workerId: 1
});
const customId = generator();
```

## Performance

With the default bit layout, a generator returns at most 4,096 IDs per millisecond and waits for the
next millisecond after that, so 100,000 IDs take at least about 24 ms. Actual timings depend on the
machine and are shown in the results.

## Output Format

The example provides structured logging with timestamps and categories:
```
[2024-06-17T10:00:00.000Z] ✅ [BASIC] Generated single ID: 590480828006400000
[2024-06-17T10:00:00.001Z] ✅ [PERF] Generated 10,000 IDs in 5.23ms
[2024-06-17T10:00:00.002Z] ✅ [PERF] Performance: 1,912,046 IDs/second
```

## Requirements

- Node.js 22.13+ (required by pnpm 11)
- Built Snowflake library (`vp pack` in the project root)
