# Snowflake Node.js Example

Node.js example for `@tknf/snowflake` covering ID generation, environment variable configuration, parsing, and benchmarks.

## Setup

1. Build the Snowflake library first (from the project root):
   ```bash
   pnpm run build
   ```
   This automatically copies the built files to `node_modules/@tknf/snowflake/dist/` for this example.

2. Run the example:
   ```bash
   npx tsx main.ts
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
- Multiple concurrent generators with different worker IDs
- Uniqueness verification and throughput under load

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

# Datacenter ID (0-31)
export SNOWFLAKE_DATACENTER_ID=5

# Worker ID (0-31)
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

## Performance Expectations

Typical timings:
- **1,000 IDs**: ~1-2ms
- **10,000 IDs**: ~5-10ms  
- **100,000 IDs**: ~50-100ms
- **Throughput**: 1-2 million IDs/second

## Output Format

The example provides structured logging with timestamps and categories:
```
[2024-06-17T10:00:00.000Z] ✅ [BASIC] Generated single ID: 1234567890123456789
[2024-06-17T10:00:00.001Z] ✅ [PERF] Generated 10,000 IDs in 5.23ms
[2024-06-17T10:00:00.002Z] ✅ [PERF] Performance: 1,912,046 IDs/second
```

## Requirements

- Node.js 18+ (for ES modules and performance.now())
- TypeScript support via tsx
- Built Snowflake library (automatically copied during build)
