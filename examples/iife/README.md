# Snowflake IIFE Example

Browser example for `@tknf/snowflake` using the IIFE (Immediately Invoked Function Expression) build.

## Setup

1. Build the Snowflake library first (from the project root):
   ```bash
   pnpm run build
   ```
   This automatically copies the IIFE build (`snowflake.min.js`) to this example directory.

2. Serve the example directory:
   ```bash
   npx serve
   ```

3. Open your browser and navigate to:
   ```
   http://localhost:3000
   ```

## Features Demonstrated

### Basic ID Generation
- Single and batch Snowflake ID generation

### Browser Configuration
- Browser fingerprint display
- Automatic datacenter and worker ID assignment from browser characteristics
- ID generation using browser-specific configuration

### LocalStorage Integration
- Saving, loading, and clearing configuration in `localStorage`
- ID generation using stored configuration

### Custom Configuration
- Custom epoch, datacenter ID, and worker ID configuration with validation
- ID generation with custom parameters

### ID Analysis
- Parsing Snowflake IDs into components (including custom epochs)
- Extracting timestamps and converting IDs to dates

### Performance Testing
- Batch ID generation and throughput measurement
- Uniqueness verification

## Browser Compatibility

The IIFE build works in browsers that support:
- ES2020 features
- BigInt
- `localStorage` (optional)
- Performance API (for timing)

## Usage Notes

- The library detects browser capabilities and falls back when `localStorage` is unavailable.
- Browser fingerprinting assigns worker and datacenter IDs automatically.
- All browser-specific utilities are included in the IIFE build.

## Keyboard Shortcuts

- `Ctrl+Enter` / `Cmd+Enter`: Generate a basic ID
- `Escape`: Clear all output areas
