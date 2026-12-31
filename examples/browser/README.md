# Snowflake Browser Example

Browser example for `@tknf/snowflake` built with Vite+ and TypeScript, using `localStorage` persistence and browser fingerprinting.

## Setup

1. Install dependencies and build the library from the project root:
   ```bash
   vp install
   vp pack
   ```

2. Start the development server from this directory:
   ```bash
   pnpm run start
   ```

3. Open your browser and navigate to:
   ```
   http://localhost:3000
   ```

## Features Demonstrated

### Basic ID Generation
- Single ID generation and batch generation with the same generator
- Custom configuration with epoch, datacenter ID, and worker ID, with validation

### Browser-Specific Features
- Automatic datacenter and worker ID assignment from browser characteristics (consistent for the same browser environment)
- Browser and device information display
- Automatic browser configuration with optional persistence

### LocalStorage Integration
- Saving, loading, and clearing configuration in `localStorage` across sessions
- Fallback to browser fingerprinting when storage is empty
- Configuration validation and error handling

### ID Analysis and Parsing
- Parsing Snowflake IDs into timestamp, datacenter, worker, and sequence components (including custom epochs)
- Extracting timestamps and converting IDs to dates
- ID comparison, chronological sorting, and visual ID structure breakdown

### Performance Testing
- Batch generation benchmarks (1K-100K IDs) measured in IDs/second across configurations
- Uniqueness verification at scale
- Memory usage analysis and garbage collection pressure testing

### UI and Diagnostics
- Tabbed interface with keyboard shortcuts
- Performance test statistics and memory usage (Chrome only)

## Technology Stack

- Vite+
- TypeScript (ES Modules)
- Browser APIs: `localStorage`, `performance.memory`, `navigator`

## Browser Compatibility

Browsers with ES2020 support:
- Chrome 80+
- Firefox 74+
- Safari 14+
- Edge 80+

Requirements:
- BigInt support
- ES2020 features
- Performance API
- `localStorage` (optional; falls back when unavailable)

## Performance

With the default bit layout, a generator returns at most 4,096 IDs per millisecond and waits for the
next millisecond after that, so 100,000 IDs take at least about 24 ms. Actual timings depend on the
machine and are shown in the results.

## Example Usage

```typescript
import { 
  createSnowflakeFromStorage,
  initializeBrowserConfig,
  getBrowserFingerprint 
} from '@tknf/snowflake/browser';

// Initialize browser-specific configuration
const config = initializeBrowserConfig({ 
  save: true,
  config: { epoch: 1577836800000 }
});

// Create generator with storage + fingerprint fallback
const generator = createSnowflakeFromStorage();

// Generate IDs
const id1 = generator();
const id2 = generator();

// Get browser fingerprint for debugging
const fingerprint = getBrowserFingerprint();
console.log('Browser fingerprint:', fingerprint);
```

## Available Scripts

```bash
# Development server with hot reload
pnpm run dev

# Production build
pnpm run build

# Preview production build
pnpm run preview

# Start development server (alias for dev)
pnpm run start
```

## Browser-Specific Utilities

### Automatic Configuration
- Browser fingerprinting for consistent worker/datacenter IDs
- Timezone-based datacenter assignment
- Hardware characteristics for worker ID generation

### Storage Management
- `localStorage` persistence with validation
- Fallback when storage is unavailable
- Clearing the stored configuration

## Integration

To integrate this pattern in your application:

```typescript
// App initialization
import { initializeBrowserConfig } from '@tknf/snowflake/browser';

const config = initializeBrowserConfig({ save: true });

// In your components
import { generateFromStorage } from '@tknf/snowflake/browser';

function createRecord() {
  const id = generateFromStorage();
  // Use the ID in your application
  return { id, ...recordData };
}
```

## Troubleshooting

### Common Issues

1. **Module Resolution**: Incorrect import paths for browser utilities cause module resolution errors.
2. **Storage Errors**: `localStorage` may be disabled in private/incognito mode.
3. **Performance**: Generating a large batch of IDs may block the UI thread.
4. **Memory**: Generating many IDs increases memory usage.

### Debug Information

The example displays debug information:
- Browser fingerprint details
- Configuration sources and values
- Performance metrics and timing
- Memory usage statistics

## Requirements

- Node.js 22.13+ (for development)
- Browser with ES2020 support
- Built Snowflake library (`vp pack` in the project root)
