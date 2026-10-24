# Devpost draft

Title: Dispatch Ledger

Tagline: An AP clerk for a trucking fleet that pays what the code can prove and asks a human about the rest.

Tracks to tag: Hyphenate, SpacetimeDB, Fetch.ai, Factory, Elastic, Notability, Microsoft. (CRS only if built.)

## Inspiration

I run a fleet software company. The back office of every carrier we talk to has one person matching fuel-card statements against trucks that may not have been where the card was. We built the clerk that does that match in code and knows when to ask.

## What it does

Matches every fuel, toll and maintenance charge for a simulated 40-truck Texas carrier against telematics, tank sizes, prior tolls, POs, contract rates, receiving and vendor bank changes. Clean lines pay under auto-pay limits. Holds get an investigator (Factory Droid with scoped tools over Elastic when keys are present; recorded or scripted findings offline, labelled on every card), a question to the controller on ASI:One or its terminal twin, and the answer becomes a scoped, expiring rule that the database backtests before storing and the kernel enforces.

## How we built it

One SpacetimeDB TypeScript module holds all state and every permission check: three identities in a role table, a scheduled reducer that advances the business day, procedures that commit refusals to the audit trail. A pure kernel in integer cents. A Node worker running the Droid SDK with autonomy Off and only MCP tool calls allowed. A Python uAgent with the Chat Protocol as the controller's seat on ASI:One (mailbox agent run from the demo laptop; Agentverse profile linked above). A read-only React dashboard subscribed anonymously to public tables.

## Challenges

The CLI installed 2.13 the morning of, not the 2.10 we had verified against. A thrown refusal rolls back its own audit row, so we added procedures that commit the refusal first. The backtest had to move into the database because agent code may never read the answer key.

## Accomplishments

From docs/FACTS.json: recall 1.0 and precision 1.0 on 58 answer-key rows (52 planted exceptions and 6 decoys) across seven classes over 7944 transactions; 6 of 6 legitimate truck swaps cleared through a backtested rule after exactly one controller answer; zero planted exceptions cleared by a rule; refusals recorded in the audit trail with the caller's role, including the agent identity trying to approve a payment (the measured run includes that refusal; the module's integration tests cover the rest).

## What we learned

Controls belong in the database, not in prompts. A model that cannot pay is easy to trust.

## What is next

Real fuel-card and telematics connectors for the pilot fleet; the rule memory as the product.

## Built with

spacetimedb, typescript, node, react, vite, python, uagents, asi-one, factory-droid-sdk, elasticsearch, agent-builder, zod, vitest, pytest

## Video

To come: 3:30, opens on hold 2231.
