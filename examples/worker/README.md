# Snowflake Service Worker Example

Service Worker example for `@tknf/snowflake`. Running ID generation in a Service Worker keeps it off the main browser thread.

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

4. Register Service Worker:
   Click "Register Service Worker" to initialize the worker

## Features Demonstrated

### Basic ID Generation
- Single and batch Snowflake ID generation
- Uniqueness verification

### Custom Configuration
- Custom datacenter ID (0-31) and worker ID (0-31) configuration

### Performance Testing
- Batch generation benchmarks (100-10,000 IDs) and throughput measurement
- Uniqueness verification at scale

### ID Analysis
- Parsing Snowflake IDs into components
- Extracting timestamps and converting IDs to dates

### Background Generation
- Continuous non-blocking generation in the background
- Automatic rate limiting
- Start/stop controls

## Browser Compatibility

Service Workers are supported in:
- Chrome 40+
- Firefox 44+
- Safari 11.1+
- Edge 17+

Requirements:
- HTTPS or localhost environment
- Browser with Service Worker support
- ES2020 features (BigInt support)

## Security Considerations

- Service Workers require a secure context (HTTPS or `localhost`).
- Service Workers cannot access `localStorage` and have more limited API access than the main thread.
- Cross-origin restrictions apply.

## Development Notes

### Debugging
- Registrations can be inspected in browser DevTools → Application → Service Workers.
- Console logs appear in the Service Worker DevTools context.
- The Network tab shows Service Worker network activity.

### Lifecycle
- Service Workers persist between page visits.
- The browser updates the worker automatically when `sw.js` changes.
- Workers can be unregistered manually.

### Performance
- Service Workers add minimal overhead.
- ID generation performance is similar to the main thread.
- Message passing adds a small latency cost.
- Background generation does not block the UI.

## Common Issues

1. **HTTPS Requirement**: Service Workers require HTTPS (except on `localhost`).
2. **Caching**: The browser may cache the Service Worker script.
3. **Scope**: A Service Worker's scope affects what it can control.
4. **Registration**: You must wait for registration to complete.

## Integration

To integrate Service Worker ID generation in your application:

```javascript
// Register Service Worker
const registration = await navigator.serviceWorker.register('/sw.js');

// Wait for activation
await navigator.serviceWorker.ready;

// Generate ID
navigator.serviceWorker.controller.postMessage({
    type: 'GENERATE_ID'
});

// Handle response
navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data.type === 'ID_GENERATED') {
        console.log('Generated ID:', event.data.data.id);
    }
});
```
