# UniBank testing guide

Use Node.js 24. From a clean checkout, install dependencies and the Chromium build used by Playwright.

```sh
npm ci
npx playwright install chromium
npm run test:all
npm run build
```

On Linux CI machines use `npx playwright install --with-deps chromium` to install browser prerequisites as well.

## Automated checks

| Command | Coverage |
| --- | --- |
| `npm test` | Original 39 contract cases plus exact maturity, pause and revocation recovery, and independent permissions |
| `npm run test:ui` | Vitest and React Testing Library check amount precision, permissions, review, fee failures, empty states and maturity |
| `npm run test:e2e` | Playwright drives Chromium against the real Solidity contract on a fresh isolated node |
| `npm run test:all` | All three automated layers in order |
| `npm run test:wallet -- --check-extension` | Separately verifies that the real MetaMask extension loads and injects its provider |

The browser suite uses the same deployment and seed routines as the classroom. One worker manages its own ephemeral ports. Each case restores a Hardhat snapshot. A test-only browser provider forwards RPC calls to that node, selects a test account and can simulate rejection or disconnection. Production code has no signer shortcut. The test clock advances by mining blocks. Amount checks include transaction fees and reserve movements.

The test titles map the planned E01–E20 scenarios to customer, administrator and owner journeys. Desktop and mobile run the same deposit and withdrawal workflow. Mobile tests use a narrow Chromium viewport. They do not operate the native MetaMask mobile app.

Run `npm run test:e2e -- --grep E16` to isolate the reserve-shortfall scenario. On failure, see `test-results/` and open the saved trace with `npx playwright show-trace <trace.zip>`.

## Real wallet smoke test

Run `npm run test:wallet` separately in an interactive terminal on a desktop with Chromium installed through Playwright and the `unzip` command available. The first run downloads MetaMask 12.20.1 from the project's GitHub release, verifies the pinned archive digest and caches the unpacked extension under `.local/`. This pinned extension is exclusively for the isolated classroom test.

The script opens a new temporary Chromium profile and a separate local blockchain. Follow the prompts in the terminal.

1. Complete onboarding in the MetaMask tab using a **new disposable wallet**. Do not import a personal wallet. Return to the terminal and press Enter.
2. Approve connection to UniBank and the isolated network shown in the terminal. The test verifies a block hash against its own node after funding and authorizing the disposable address.
3. Reject the first deposit. The runner checks that the bank recorded no deposit.
4. Approve the second deposit. Playwright checks the receipt and principal, then advances the local chain clock.
5. Approve withdrawal. The runner verifies the withdrawn flag and reduced reserves and closes the temporary environment.

Extension injection alone does not verify signing. The interactive test passes only after completing all transaction checks. Keep this interactive step separate from unattended CI.

## Expected classroom behavior

- At a rate of 100 basis points per minute, 1 ETH earns 0.05 ETH in five full minutes. A withdrawal mined then pays 1.05 ETH before gas.
- The interest calculation rounds down in wei per minute before multiplication by elapsed minutes.
- The withdrawal gate checks authorization, active status, maturity and sufficient reserves. Removing a customer or pausing the bank also blocks withdrawal of the principal.
- A successful withdrawal reduces reserves by the interest paid. The original deposit stays in history.
- A local chain is ephemeral. A fresh node requires a new deployment and seed. The automated test suite never resets the classroom chain.
