[中文](README.md) | English

# TABI: a trip memo for solo travel in Japan

<p>
  <img src="docs/photo-tokyo.jpg" alt="Tokyo Tower at night" width="49%">
  <img src="docs/photo-fuji.jpg" alt="Mount Fuji from Lake Kawaguchi in autumn" width="49%">
</p>

Paste in the shops and places you've collected from social media and friends. TABI works out where each one is and arranges them day by day. Japan only.

Live demo: https://tabi-memo.shao-tabi.workers.dev (works on phone and desktop, no sign-up; the interface is in Chinese)

<p>
  <img src="docs/memo-desktop.png" alt="Memo grouped by day" width="56%">
  <img src="docs/arrange-mobile.png" alt="Arrangement preview on mobile" width="21%">
  <img src="docs/today-mobile.png" alt="Today view on mobile" width="21%">
</p>

## What it's for

Before a trip to Japan you usually know where you want to go already: cafés saved on Xiaohongshu (RedNote), a friend's recommendations, a couple of "3 days in Kyoto" guides. The hard part comes next. Dozens of names sit in a notes app, you can't remember which neighbourhood each is in, and it's hard to see which ones go together on the same day.

TABI handles that step. You decide where to go; TABI tidies the list, locates each place, and spreads it over your days.

## How to use it

1. Paste what you've collected and tap "整理进备忘" (add to memo). One name per line, a paragraph, or a full guide with Day 1, Day 2 headings all work. Tap "填入示例" to try it with sample text.
2. Open the trip bar above your memo: start date, number of days, and optionally which city you're staying in each night.
3. Tap "帮我排一下" (arrange for me). TABI shows a preview with a one-line reason for each day. Nothing changes until you confirm, and you can undo it afterwards.
4. Drag places to another day, or accept a "move it there" suggestion.
5. On the day, open the Today view on your phone and tick places off as you go.

## Features

Collecting

- Splits free-form notes into places, up to 3,000 characters and 30 places at a time. Your own words ("great flat white") stay attached as the place's note.
- Pulls transport, accommodation and booking tips out of guides into separate notes, attached to the related day or place; anything that doesn't fit goes under "other notes". Narrative and opinions are dropped.
- Pasted links, station exits and meeting points, and places the author said not to bother with don't turn into entries.
- No invented places: every name must actually appear in what you pasted. Tips taken from a guide carry the original sentence so you can check them, and any number comes from that sentence.

Locating

- Each place gets a prefecture, city and neighbourhood, with sources you can open and check.
- If the guide already names the city ("Kyoto:", "Day 2 Nagano"), the place is located at city level almost instantly.
- A chain store without a city isn't pinned to a random branch; TABI asks you to add the city. Places it can't find stay as they are rather than being forced onto a guess. Wrong locations can be fixed with "位置不对" (wrong location).

Arranging

- Places in the same area go on the same day; prefectures far apart never share a day.
- If you set where you're staying, places only go on days you're nearby. On a day you change cities, only places near either end are used.
- Places a guide's author visited on one day are kept together as a group and moved as a whole. Two guides that both start at Day 1 no longer land on the same day.
- Dates you typed yourself ("12/12", "Saturday") and places you dragged by hand are never moved. New placements are marked apart from existing ones, apply only when you confirm, and can be undone as a whole.
- You're told when a day is too full, spans two prefectures, or when a place would fit better on another day.

On the road

- The Today view uses larger text and keeps only check-off, map and nearby.
- Each day has a route link that opens all its places in Google Maps.
- Each place has "附近" (nearby), which searches Google Maps for food, coffee and shops around it.
- Add it to your home screen and it opens like an app. Copy the whole memo as text, or back it up to a file and restore it on another device.

## How it got here

The first version was a typical AI route planner: choose a city, days and interests, get a route. Once it was built, I realised I never used it. I always knew where I wanted to go from Xiaohongshu; what I lacked was a way to sort and schedule it. So I rebuilt it as a trip memo. The route generator is still on the "参考路线" (sample routes) page for people without ideas yet.

Most changes since then came from real use. For example, pasting a Kyoto guide and a Nagano guide in a row put both Day 1s on the same day, which led to treating each guide day as a group that moves as a whole.

Besides trying it on real guides, there are two online evaluations: memo parsing on 5 inputs with 22 places (including made-up shops, places outside Japan and chain stores) and arrangement on 3 trips with expected answers, all passing across repeated runs. 85 offline unit tests also run on every pull request.

## Appendix: technical notes

Plain HTML, CSS and JavaScript on the front end, no framework, mobile first. The back end is a single Cloudflare Worker, using DeepSeek for the model and Tavily for search. Memos are kept in the browser's localStorage; the location cache is in Cloudflare KV.

API:

- `POST /api/collect`: split text into memo items
- `POST /api/locate`: find where each place is
- `POST /api/arrange`: assign unscheduled places to days
- `POST /api/plan`, `POST /api/discover`: route generation and web discovery for the sample routes page

```text
web/index.html, home.css, home.js      memo home page
web/classic.html, style.css, app.js    sample routes page
web/memo-example.js                    sample data for the home page
shared/memo.js                         date parsing, local splitting, rule-based arranging; shared by browser and Worker
worker/runtime.js                      server
data/catalog.json                      place list for the sample routes page
scripts/                               build, tests, evals, local server
HANDOFF.md                             detailed development notes (Chinese)
```

### Running locally

Requires Node.js 18 or later. No npm dependencies.

```bash
npm run build         # bundle into dist/
npm test              # offline tests
npm run dev           # serve at http://localhost:8787
```

`npm run dev` reads `DEEPSEEK_API_KEY` and `TAVILY_API_KEY` from the environment.

Online evaluations against the real APIs: `npm run eval`, `npm run eval:memo`, `npm run eval:arrange`.

### Deployment

Cloudflare Workers Builds is connected to this repository, so merging into `main` builds and deploys automatically. To deploy by hand:

```bash
npx wrangler login
npx wrangler deploy --secrets-file .env.secrets   # first time, with both keys
npm run deploy                                     # afterwards
```

`.env.secrets` holds two `NAME=value` lines. Delete it after deploying and never commit it.

## Author

Tony. A personal project, and the tool I use for my own solo trips to Japan. The two photos at the top are mine: Tokyo Tower, and Mount Fuji from Lake Kawaguchi.

The place list on the sample routes page is compiled from public sources. The two city photos on that page are from Wikimedia Commons, credited at the bottom of that page.
