# Snowflake Service Worker Example

Service Worker example for `@tknf/snowflake`. Running ID generation in a Service Worker keeps it off the main browser thread.

## Setup

1. Install dependencies and build the library from the project root:
   ```bash
   vp install
   vp pack
   ```
   The build copies the IIFE bundle (`snowflake.min.js`) to this example directory.

2. Serve this directory:
   ```bash
   pnpm run start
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
- One ID every 500 ms, stopping automatically after 20 IDs
- Start/stop controls

## Browser Compatibility

Browsers with Service Worker, BigInt and ES2020 support:
- Chrome 80+
- Firefox 74+
- Safari 14+
- Edge 80+

The page must be served over HTTPS or from `localhost`.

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
// Handle response
navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data.type === 'ID_GENERATED') {
        console.log('Generated ID:', event.data.data.id);
    }
});

// Register Service Worker
await navigator.serviceWorker.register('/sw.js');

// Wait for activation
const registration = await navigator.serviceWorker.ready;

// Generate ID
registration.active.postMessage({
    type: 'GENERATE_ID'
});
```
