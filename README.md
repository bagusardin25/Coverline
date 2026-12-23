<div align="center">

# Coverline

**One dress. Everyone's own line.**

Pick one outfit for the whole group. Each person sets how much it should cover them.<br>
Coverline puts it on everyone with Clothsy AI, checks the result, and fixes what falls short.

<a href="https://youtu.be/19usSubDkZo"><img src="docs/images/video.jpg" alt="Watch the Coverline film, 1 minute 48. A woman in a short-sleeved aubergine dress. Red stripes mark the skin that shows past her line, and a blue cord runs across the picture." width="100%"></a>

**[Watch the film](https://youtu.be/19usSubDkZo)** &nbsp;·&nbsp; **[Open the live site](https://coverline-one.vercel.app)** &nbsp;·&nbsp; **[Try the demo party](https://coverline-one.vercel.app/p/demo)** &nbsp;·&nbsp; [Devpost](https://devpost.com/software/coverline)

</div>

## The problem

A wedding party picks one dress from one photo of one model. Then the messages start: "my arms will show", "that's above my ankle". People dress by different rules, and the person organising it finds out last.

Try-on tools answer "how does it look on me?" Coverline answers "does it work for all of us?"

Made for HackTheFashion Global'26, in the **Fashion for Everyone** track.

## See it on a photo

<img src="docs/images/try-on.jpg" alt="Three pictures. A woman in a headscarf, grey top and trousers. The same woman in a short-sleeved aubergine dress: cords mark her lines at the wrists and ankles, and her bare arms, shins and the gap under her headscarf are striped red. The same woman in the long version of that dress, covered to the wrist, ankle and headscarf, with green cords." width="100%">

These are two real Clothsy AI try-ons of the same photo. On the live site, the first dress fell short of her lines and the app picked the longer cut by itself. That one took 18 seconds. Her face and headscarf stay the same, and no hair appears.

The cords are her lines. Red stripes mark skin that shows past them, exactly where the check found it. **[Drag them yourself](https://coverline-one.vercel.app/#real)** on the home page: no code and no photo needed.

The check also reads the small gap between the neckline and the headscarf. For someone whose line is higher, that counts as showing. The headscarf covers the rest, so the app looks for a cut that reaches it. The woman is AI-generated and doesn't exist.

## What we've measured

<table align="center">
<tr>
<td align="center" width="25%"><h3>21 seconds</h3>median for a try-on<br><sub>6 timed, the slowest took 43</sub></td>
<td align="center" width="25%"><h3>9 finished</h3>real Clothsy AI try-ons<br><sub>and 1 that failed</sub></td>
<td align="center" width="25%"><h3>2 of 2</h3>predicted fixes that worked<br><sub>a guess before, a try-on after</sub></td>
<td align="center" width="25%"><h3>119 passing</h3>automated tests<br><sub><code>npm test</code></sub></td>
</tr>
</table>

Counted on 24 December 2026. That's a small test, and there's no accuracy figure from real people yet. The [Proof page](https://coverline-one.vercel.app/proof) counts live and says how many try-ons each figure is based on.

## Watch a group get sorted

<a href="https://coverline-one.vercel.app/p/demo"><img src="docs/images/party.webp" alt="The demo party changes from '2 of 4 covered' to 'Everyone is covered'. Aisyah moves to a longer dress and Priya to longer sleeves, in the same fabric. Hannah stays behind a curtain because she keeps her preview private." width="100%"></a>

Two people are fine as they are. Aisyah gets the long version and Priya the long sleeves, in the same fabric, so the group still matches. Hannah keeps her preview private: the group sees that it works for her, and a curtain instead of a picture.

The figures in this demo are 3D drawings, so anyone can try it without a photo.

## One try-on, the whole store

<a href="https://coverline-one.vercel.app/p/demo"><img src="docs/images/cloths.jpg" alt="The demo party wearing another fabric, Livia in petrol. Maya and Priya wear the same long dress, Aisyah wears it with an ivory jacket, and Hannah is behind a curtain. Each one is marked 'Should work'. Buttons above switch between three fabrics: Sena suits all 4, Livia all 4, Marga 2 of 4." width="100%"></a>

A try-on also shows how a dress sits on that person. From it, Coverline works out every other dress in the store, without using another credit, and puts the fabrics that suit the whole group first. Guesses have a dashed label, and only a real try-on turns one into "Works, tried on".

We tested the idea on real try-ons of the woman above. What the check read from the first dress predicted a jacket over it to within 5% of the limb's length, and it said the long dress would cover her before that one was made. That's one person, so it's a promising sign and not an accuracy figure ([test](tests/predict.test.ts)).

## How it works

<img src="docs/images/phones.jpg" alt="Three phone screens. 'How covered do you want to be?' with three lines to drag on a photo. 'Trying Sena Sleeve', where a real try-on shows bare arms striped red. 'Everyone is covered' with the whole group." width="100%">

1. **One link for the group.** Everyone joins from their own phone, with their own photo or a model we made up.
2. **Your line.** Drag it on the photo: arms, legs and neck. You can also ask for your hair to stay covered.
3. **Try-on, then check.** The first try-on starts while you set your lines, so it's often ready when you are. A body model in the browser finds where skin starts on each limb and compares that with your line.
4. **Fix and check again.** The next try-on comes from what the last one showed.
5. **Other fabrics.** The same readings rank the rest of the store for the whole group.
6. **One order.** The group ends with one list of who gets which cut, in which size.

```mermaid
flowchart LR
  A["Photo + your line"] --> B["Clothsy AI try-on"]
  B --> C{"Check on<br>your phone"}
  C -- covered --> D["It works for you"]
  C -- "skin shows" --> E["Longer cut,<br>or a layer on top"]
  E -- "two fixes at most" --> B
  C -- "can't read it" --> F["Says so.<br>Never guesses"]
```

## Built with Clothsy AI

A try-on isn't the end of the flow here. It's the thing we measure, and the result decides the next one.

| Clothsy feature | What it does in Coverline |
|---|---|
| `images.upload` | Each photo is uploaded once and reused. We keep Clothsy's id and a fingerprint, never the photo |
| `tryons.create` | Starts every try-on, with a full garment description |
| `person: { url }` | Puts a layer on top of the previous result, so the dress underneath stays the same |
| `idempotencyKey` | A double click, a refresh or a lost answer finds the same try-on and isn't charged again |
| `tryons.retrieve` | Moves a try-on forward whenever its owner's phone asks. No background worker |
| `account.credits` | Holds back a reserve, so a public link can't empty the account |

A whole group shares one account and its limits, so there's a queue: first come, first served, and people see their place in it. The code is in [`lib/server/fitting-service.ts`](lib/server/fitting-service.ts), and its tests are in [`tests/service.test.ts`](tests/service.test.ts).

## Try it in two minutes

<a href="https://coverline-one.vercel.app"><img src="docs/images/hero.jpg" alt="The Coverline home page: four women in the same aubergine dress, each with a blue line at her own height" width="100%"></a>

1. Open the [demo party](https://coverline-one.vercel.app/p/demo) and press **Apply the fixes**. No sign-up, no photo.
2. "2 of 4 covered" becomes "Everyone is covered", and one order list appears.
3. Below it, switch the whole group to another fabric.
4. On the home page, go to [**Now on a real photo**](https://coverline-one.vercel.app/#real). Drag a line on a real Clothsy AI try-on, and slide between before and after.

**Real try-ons** need a code, so strangers can't use up the credits. Judges can get one from us with a Devpost message. People you invite don't need it, and you can borrow a model instead of using your own photo.

## Private by default

- The group sees your name, your size, the cut you end up in, its price, and whether it works. Your line and your picture stay hidden until you share them.
- Consent is asked for when you pick a photo of yourself, and the server refuses a photo without it. Borrowing a model needs none.
- Someone who keeps their preview private is left out of the fabric ranking, unless they choose to be counted. Then the group sees which fabrics suit them, not which cut.
- Location and camera details are removed on your phone before a photo is sent.
- We don't keep your photo. Results are deleted after 14 days, or as soon as you ask: open your invite link again and choose "Delete my data". Only timings and right-or-wrong counts stay, with nothing that points to you.
- Coverline never calls an outfit modest or immodest. It only checks the line you set.

## What's real and what isn't

| Part | Status |
|---|---|
| Clothsy AI try-ons | Live, for parties started with a code. Labelled "AI-generated try-on" |
| Coverage check on a photo (MediaPipe, in the browser) | Live. After a fitting with their own photo, we ask the person whether it got it right. Nobody has answered yet |
| Fix planner, queue, credit guard | Live and tested |
| Guesses about dresses nobody has tried on | Live. Right on the 2 real try-ons we could check so far |
| Shared storage (Supabase Postgres) | Live and tested |
| Demo party, and parties without a code | Simulated with 3D figures. Labelled "Simulated preview" |
| The store, its prices and the demo guests | Fictional |

## Honest limits

- A try-on shows look and coverage. It can't tell you whether a size will fit.
- Our speed and accuracy figures come from very few real try-ons. The [Proof page](https://coverline-one.vercel.app/proof) counts them live and says how many each figure is based on.
- Three of the seven dresses have no product photo yet, so real try-ons leave them out.
- The check needs WebGL. A browser without it is told so before anything is sent.

## Run it yourself

```bash
npm install
npm run dev        # http://localhost:3107, simulated previews, no key needed
npm run dev:fake   # the real try-on screens against a pretend Clothsy API, free
npm run verify     # types, tests and production build
npm run test:db    # storage tests on a temporary PostgreSQL (needs PostgreSQL installed)
```

For real try-ons, copy `.env.example` to `.env`, add your Clothsy key and run `npm run dev:live`. Each new try-on costs one credit.

<details>
<summary><b>Where things are</b></summary>

| Folder | What's in it |
|---|---|
| [`app`](app), [`components`](components) | Pages, API routes and screens (Next.js, React, Tailwind CSS) |
| [`lib/server`](lib/server) | The Clothsy service, the queue, limits and storage |
| [`lib/measure.ts`](lib/measure.ts), [`lib/measure-core.ts`](lib/measure-core.ts) | The coverage check |
| [`lib/body-map.ts`](lib/body-map.ts), [`components/TryOnPhoto.tsx`](components/TryOnPhoto.tsx) | The lines and bare skin drawn on a photo |
| [`lib/planner.ts`](lib/planner.ts), [`lib/verdict.ts`](lib/verdict.ts) | The rules: what counts as covered, and what to try next |
| [`lib/predict.ts`](lib/predict.ts) | What one try-on says about the rest of the store |
| [`lib/proof.ts`](lib/proof.ts) | The figures on the Proof page, and what we keep to work them out |
| [`lib/three`](lib/three) | The live 3D figures and their cloth (three.js) |
| [`db/schema.sql`](db/schema.sql) | Tables, and the limited role the app signs in with |
| [`scripts/blender`](scripts/blender) | The scripts that build the film, faces and garments |
| [`tests`](tests) | Rules, service, storage, cloth and movement |

</details>

## Credits

New project, started 22 December 2026, built with an AI coding agent.

- **Film:** the narration is an AI voice (Kokoro), and the music was made for it. The people in it are AI-generated.
- **Images:** the model and garment photos in `public/models` and `public/garments` are AI-generated in Canva. They show no real people and no products on sale.
- **3D:** the film and figures are made in Blender by the scripts in `scripts/blender`. The body starts from Blender Studio's [Human Base Meshes](https://www.blender.org/download/demo-files/) v1.4.1 (CC0).
- **Software:** `clothsy-ai`, Next.js, React, Tailwind CSS, zod, three.js and Lenis (MIT), postgres (Unlicense), lucide-react (ISC), MediaPipe Tasks Vision (Apache-2.0).
- **Fonts:** Bodoni Moda and Hanken Grotesk (SIL Open Font License).

## License

[MIT](LICENSE)
