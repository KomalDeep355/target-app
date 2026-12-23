# Target App
 
A TypeScript backend utility library, built as the benchmark codebase for [NightGate](https://github.com/KomalDeep355/Nightgate), an overnight mutation-test hardening crew.
 
It is a library, not a network service. It needs no credentials and makes no external calls.
 
## Modules
 
| Module | What it does | Boundaries worth testing |
|---|---|---|
| `InvoiceCalculator` | Line totals, discounts, tax, shipping | Discount thresholds, rounding |
| `RateLimiter` | Per-client request windows and blocking | Window edges, limit off-by-one |
| `TokenValidator` | Signs and validates HS256 tokens and claims | Expiry, tampered signatures |
| `InventoryLedger` | Stock, reservations, reorder checks, audit log | Insufficient stock, reorder point |
| `RetryPolicy` | Bounded exponential backoff | Attempt count, delay cap |
| `InputSanitizer` | Trims and transforms input, validates email-like values | Length limits, nested objects |
 
`InputSanitizer` is not a complete defense against XSS or injection. `TokenValidator` does not handle authorization.
 
## Architecture
 
```mermaid
flowchart LR
    A[src: six modules] --> J[Jest tests]
    A --> S[Stryker mutation report]
    J --> S
    S --> N[NightGate]
    N -->|new test under tests/| J
    J --> C[coverage/lcov.info] --> Q[SonarQube Cloud]
```
 
## Quick start
 
Requires Node.js 20 or newer.
 
```bash
git clone https://github.com/KomalDeep355/target-app.git
cd target-app
npm ci
npm test
npm run test:coverage
npm run mutation
npm run build
```
 
## Baseline
 
Measured with `jest --coverage` on 23 December 2026:
 
| Tests | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| 36 passing | 94.01% | 91.02% | 100% | 93.87% |
 
High coverage does not mean the assertions are strong. `npm run mutation` shows which mutants survive and writes `reports/mutation/mutation.json`.
 
## Contract with NightGate
 
- NightGate adds only new test files under `tests/`. It does not edit source or existing tests.
- Each generated test includes `NIGHTGATE_MUTANT_ID: <id>`.
- Tests must be deterministic, with no filesystem, network, environment or child-process access.
 
## SonarQube Cloud
 
`sonar-project.properties` sets source, test and coverage paths. Supply the project key, organization and token from your environment, and never commit them.
 
