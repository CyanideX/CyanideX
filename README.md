# CyanideX mod site

This is the site for my Cyberpunk 2077 mods. It lists every mod with its version and what it needs, shows which ones are ready for the current patch, and has a few setups I run, in install order.

It's a static Astro site that I build and publish from my PC. Every publish pulls fresh versions and stats from Nexus, so there's nothing to keep in sync by hand.

## Running it

```
npm install
npm run fetch    # mods from Nexus, the game version from GOG, header images
npm run dev      # local copy at http://localhost:4321
npm run build    # the finished site in dist/
npm run publish  # fetch, build and push it live
```

Run `fetch` once before anything else. What it downloads lives in `src/data/gen/` and `src/assets/mods/`, and git ignores both.

## The files I actually edit

- `data/status.json` holds my calls on each mod, any notes, the patch alert, and which hotfixes count as breaking. The admin writes it, but it's plain JSON if I ever need to fix something by hand.
- `data/site.json` has my Nexus profile, the social links and the loadouts. Its `hidden` list keeps mods I've hidden on Nexus on the site (Nexus still gives their details by id), with the last version I released, since Nexus's can be out of date.
- The taglines use Clattering, which I can't ship with the site, so they go out as SVG outlines. To change one, edit the phrase in `scripts/taglines.py`, run it on a PC with the font installed and commit the new SVGs.

## How a mod's status is decided

The game version is whatever GOG lists as the newest public build. A new patch line (say 2.5 to 2.6) starts everything over. Hotfixes like 2.51 don't, unless I mark them as breaking.

From there:

- Script mods updated on Nexus since patch day show as updated, and the rest show as unconfirmed.
- Asset-only mods are assumed fine. They rarely break, so the site says that instead of promising they never do.
- I can mark any mod as works, in progress or needs update. A mark clears itself once the mod gets a Nexus update, or when a new patch comes out.

Spyglass keeps an eye on comments and bug reports. When reports on a mod suddenly pick up, it adds the mod to `data/reports.json` and the site shows it in red until I either confirm it or mark it as working. A Nexus update clears it too. That file only ever has counts and dates, never names or comment text.

When the patch alert is on, the Patch page opens with the Blackwall look, and the home page either stays yellow with a red notice bar or switches to Blackwall too, whichever I pick in the admin. On auto, the alert turns on once enough mods are marked as needing an update (the number is set in the admin too).

## Admin

Double-click `Admin.cmd` (or run `npm run admin`) and the admin opens at `http://localhost:4400/admin/`. It only runs on my PC. The live site's `/admin/` page is just a button that opens it, so I can bookmark that. Saving writes `data/status.json`, commits that one file and pushes it with my normal git login, then publishes the site. It's live a minute or two later. No tokens involved.

## Publishing

There are no GitHub Actions. `npm run publish` fetches the latest from Nexus and GOG, builds the site and pushes the finished files to the `gh-pages` branch, which GitHub Pages serves as-is. The admin runs it after every save, so the only time I run it by hand is to pick up new versions, stats or a new game patch.

The site expects to live at `https://cyanidex.github.io/`. For a custom domain, set `SITE_URL` to the new address before publishing, and add the domain in the repo's Pages settings.
