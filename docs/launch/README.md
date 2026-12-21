# Broadwave launch

The [launch kit](https://wolfebase.github.io/broadwave/launch/) includes three sizes of artwork with film credits, a silent feature tour, a transcript and shareable copy. The [homepage](https://wolfebase.github.io/broadwave/) demonstrates synchronized playback by rendering the same clip on two illustrated screens. It downloads video only on interaction. This preview is illustrative. It does not measure performance across physical devices.

## Publishing the links

- Check each store listing on a supported device before announcing it. The links for [iPhone and iPad](https://apps.apple.com/app/id6815795649) and [Apple TV](https://apps.apple.com/app/id6815795649?platform=tvOS) share a listing. An approval alone does not confirm availability.
- When only one platform is downloadable, label the store link with just those devices. Keep the [beta link](https://testflight.apple.com/join/893B2HRj) for the others.
- Update both Apple links in `site/index.html` and the beta instructions, the README badges and Apps section, and Getting the apps in `SUPPORT.md`. Keep any TestFlight links clearly labeled as beta.
- After Pages publishes, check the [demo](https://wolfebase.github.io/broadwave/#demo), [server selector](https://wolfebase.github.io/broadwave/#server), [household connection](https://wolfebase.github.io/broadwave/#connect) and [help](https://wolfebase.github.io/broadwave/#help). Verify the share preview and launch kit downloads. Never publish personal viewing data or actual home network addresses in media.

## Announcement for both platforms once available

Broadwave is on the App Store for iPhone, iPad and Apple TV. Plug your antenna into a network tuner and watch local TV from the couch, kitchen or back porch. Follow your favorite team, record games on your own drive and keep watching through overtime.

One person runs the free server on a home computer or NAS. Everyone else can watch in the app or a browser. Want a look before setting up? Choose Try the demo in the app to explore four sample channels. No Broadwave subscription or account required.

[Get Broadwave](https://apps.apple.com/app/id6815795649) · [Set up at home](https://wolfebase.github.io/broadwave/#server) · [Film credits](https://wolfebase.github.io/broadwave/launch/#credits)

## Media sources

The four silent H.264 excerpts and WebP posters come from the Blender open films in the demo lineup. The tour uses scaled screenshots from `design/readme/shots`. Keep the linked attribution and license notices in both HTML files when changing these assets. Inter is bundled under the license in `site/media/OFL-Inter.txt`. The source images and clips are independent of any private server.

## Test the Pages build

From the repository root with Chrome installed, stage the marketing site and generated handbook under the same path as GitHub Pages.

```sh
(cd web && npm ci)
preview=$(mktemp -d)
cp -R site "$preview/broadwave"
(cd docs/sitegen && go run . -out "$preview/broadwave/docs")
python3 -m http.server 19261 --bind 127.0.0.1 --directory "$preview"
```

In another terminal, run `node docs/launch/check.mjs http://127.0.0.1:19261/broadwave/`. It checks local links and anchors, all platform choices, four silent clips with keyboard controls, clipboard handling, setup without JavaScript, mobile widths and launch media. Stop the local server after testing.
