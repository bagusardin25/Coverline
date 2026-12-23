# Coverline

**One dress. Everyone's own line.**

Coverline helps a group choose one outfit when each person has their own rule about how much it should cover. It puts the outfit on each person with the Clothsy AI try-on API, checks the result against the line that person set, and fixes what falls short.

> Status: the [live demo](https://coverline-one.vercel.app) runs on simulated previews (drawn figures). The Clothsy AI server code is written and tested against a copy of the documented API, but has not made a real try-on yet.

## Built with Clothsy AI

| Clothsy feature | What it does here | Proof |
|---|---|---|
| `images.upload` | One photo per person, reused for every render | tested, not yet live |
| `tryons.create` | Every render, including chained ones | tested, not yet live |
| `tryons.retrieve` | Progress for the whole group under one rate limit | tested, not yet live |
| `account.credits` | Credit guard | tested, not yet live |

The integration lives in [`lib/server/fitting-service.ts`](lib/server/fitting-service.ts), and its tests in [`tests/service.test.ts`](tests/service.test.ts).

## Verify in 2 minutes

1. Open the [demo party](https://coverline-one.vercel.app/p/demo) and press **Apply the fixes**.
2. The headline changes from "2 of 4 covered" to "Everyone is covered", and one order list appears.
3. Locally, `npm run verify` runs the tests.

## What's real vs mocked

| Part | Status |
|---|---|
| Interface, coverage check rules, fix planner | real code, tested |
| Clothsy AI server code (queue, idempotency, credit guard, chained try-ons) | real code, live. Tests use an in-memory copy of the API |
| Shared storage (Supabase Postgres), deleted after 14 days | real code, live |
| Previews in the demo party and in parties without a code | simulated: 3D figures made in Blender, labelled "Simulated preview" |
| Coverage reading of a simulated preview | read from the drawn garment |
| Coverage reading of a real try-on (MediaPipe, in the browser) | real code, live. Accuracy not measured yet |
| Real Clothsy AI try-ons | live, for parties started with a try-on code. Labelled "AI-generated try-on" |
| Store, prices and party members | fictional |

## Honest limits

- Try-on shows look and coverage. It does not show size or fit.

## Run locally

```bash
npm install
npm run dev   # http://localhost:3107
npm test
npm run verify   # types, tests and production build
npm run dev:fake # the live screens against a pretend Clothsy API, no key needed
npm run test:db  # storage tests on a temporary PostgreSQL, needs PostgreSQL installed
```

No key is needed while previews are simulated.

## Prior work and credits

New project, started 22 December 2026, built with an AI coding agent.

- **Images:** the model and garment photos in `public/models` and `public/garments` are AI-generated in Canva. They show no real people and no products on sale.
- **3D:** the film and figures are made in Blender by the scripts in `scripts/blender`. The body starts from Blender Studio's [Human Base Meshes](https://www.blender.org/download/demo-files/) v1.4.1 (CC0).
- **Software:** `clothsy-ai`, Next.js, React, Tailwind CSS, zod, three.js and Lenis (MIT), lucide-react (ISC), MediaPipe Tasks Vision (Apache-2.0).
- **Fonts:** Bodoni Moda and Hanken Grotesk (SIL Open Font License).
