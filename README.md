# Target App

Target App is a TypeScript utility library for common backend concerns. It also provides a reproducible Jest and Stryker mutation-testing baseline for NightGate. It is a library, not a network service, and makes no external service calls.

## Modules

- `InvoiceCalculator` calculates line totals, discounts, tax, shipping, and invoice totals.
- `RateLimiter` tracks per-client request windows, optional blocking, and manual resets.
- `TokenValidator` generates and validates locally signed HS256 tokens and their required claims. It does not decide whether a caller is authorized for a role; applications must enforce authorization separately.
- `InventoryLedger` maintains warehouse stock, reservations, reorder checks, and an audit log.
- `RetryPolicy` retries asynchronous operations using bounded exponential backoff.
- `InputSanitizer` trims and transforms strings, validates email-like values, and recursively processes objects.

`InputSanitizer` provides basic transformations only; it is not a complete defense against XSS, SQL injection, or other injection attacks. Use context-aware output encoding, parameterized database queries, and application-specific validation.

## Requirements and installation

Use Node.js 20 or newer and npm.

```sh
npm ci
```

Jest, ts-jest, TypeScript, Stryker, and the Stryker Jest runner are development dependencies. The modules use Node's built-in crypto API and do not require credentials or external services.

## Build and use

Build the library to `dist/`:

```sh
npm run build
```

For example, from a CommonJS consumer:

```js
const { InvoiceCalculator } = require('./dist');

const invoice = new InvoiceCalculator();
console.log(invoice.calculate([
  { id: 'item-1', description: 'Widget', quantity: 2, unitPrice: 12.5, taxRate: 0.1 }
]));
```

There is no server entry point to launch. Import the built utility modules in a backend application.

## Jest tests and coverage

Jest runs serially in the Node environment and discovers `*.test.ts` files under `tests/`. ts-jest transforms TypeScript tests. The Jest roots setting intentionally excludes generated output and Stryker sandboxes.

```sh
npm test
npm run test:coverage
```

Coverage output is written to the ignored `coverage/` directory, including `coverage/lcov.info` for SonarQube Cloud.

## Mutation testing

Run the real source mutations against the Jest suite:

```sh
npm run mutation
```

Stryker mutates only `src/**/*.ts`, including the existing utility behavior, and writes its JSON report to `reports/mutation/mutation.json`. The `reports/` and `.stryker-tmp/` directories are generated and ignored by Git. The report records real mutant IDs and statuses; it is not checked in or synthesized.

Some mutants can survive the baseline tests. That is expected benchmark input, not a desired mutation score: investigate survivors and add behavior-specific tests instead of asserting unconditionally or changing production logic to influence the score.

NightGate may add isolated Jest files under `tests/` without editing the baseline tests or production files. Each generated file should include `NIGHTGATE_MUTANT_ID: <mutant-id>` and test the behavior of that real mutant. Keep tests deterministic and free of network, filesystem, credential, and child-process access.

## SonarQube Cloud

`sonar-project.properties` configures source, test, exclusion, and LCOV paths. No project key, organization, or token is committed. Generate coverage first, then supply the project identifiers and token through your local environment / CI secret store when invoking the SonarScanner. For example, in PowerShell:

```powershell
npm run test:coverage
$env:SONAR_TOKEN = '<token from your secret store>'
npx sonar-scanner `
  "-Dsonar.projectKey=$env:SONAR_PROJECT_KEY" `
  "-Dsonar.organization=$env:SONAR_ORGANIZATION" `
  "-Dsonar.token=$env:SONAR_TOKEN"
```

Set `SONAR_PROJECT_KEY`, `SONAR_ORGANIZATION`, and `SONAR_TOKEN` in the environment before running the scanner; never commit their values. SonarScanner and remote quality-gate credentials are optional and are not installed or exercised by the local test commands. This repository configuration does not claim that a remote analysis or quality gate has passed.
