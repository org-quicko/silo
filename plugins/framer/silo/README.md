# Silo for Framer

A Framer plugin for using images and videos from a [Silo](https://github.com/org-quicko/silo) media
library in a Framer site. Files are served from Silo, not Framer's CDN, so they don't count towards
the site's Framer bandwidth.

It does three things:

- **Browse** a Silo media library: open folders, search, and filter by type.
- **Upload** files to Silo, into the folder you're in: pick them or drop them on the plugin.
  The folder icon next to the breadcrumbs creates a folder inside the current one.
- **Delete** files and folders with the bin icon under each tile. They go to Silo's trash when
  it's on. Silo won't delete files its own entries use. Needs the `media:delete` permission.
  If a placed file is later deleted, its Silo Media layer stays empty on the site, and on the
  canvas it says the file wasn't found.
- **Place** files in Framer: click a file to add it to the canvas, drag it where you want it, or
  select a Silo layer and click another file to swap it.

Files go on the canvas as **Silo Media**, a small code component the plugin adds to the project
the first time it opens. It shows images as `<img>` and videos as `<video>`, with controls for fit,
alt text, lazy loading, autoplay, loop, mute, player controls and a poster image.

## Using it

### Connect once

1. Open the plugin in Framer (**Plugins → Silo**).
2. Enter your **Silo address**: the one you open Silo in, for example `silo.example.com`.
3. Paste your **API key**. Ask your Silo admin for one (see below).

The key is kept in your browser only. It's never saved in the Framer project, so each teammate
connects with their own key. To use more than one Silo, pick **Connect another Silo…** from the
menu at the top.

### Place a file

- **Add**: click a file. It lands on the canvas at its own shape, at most 600px wide.
- **Drag**: drag a file onto the canvas or into a stack.
- **Swap**: select one or more Silo Media layers, then click a different file. Their other
  settings stay as they were.

On Silo 1.9.0 or later, a placed JPEG, PNG or WebP also carries Silo's smaller copies of it, so
phones download a small one instead of the original. Later versions do the same for an AVIF, where
the server can resize it. Layers placed before plugin 0.2.0 get them
when you swap the file again. An image Silo doesn't know the size of is still shown whole: ask
your Silo admin to run `silo media measure`.

**Resolution** on the layer picks the size: **Auto** (the default) lets each screen take the copy it
needs; **Small**, **Medium** and **Large** always load one copy 512, 1024 or 2048px wide, never
wider than the original; **Full** loads the original file. **Lossless** still compresses the copy
but loses no detail, so it is larger than the default.

Under **Auto** the browser chooses from the screen's width and density. A lazy image also uses its
drawn width, where the browser supports `sizes="auto"`. An eager image is fetched before the page
is laid out, so it assumes it fills the screen (`100vw`): that can pick a larger copy than a
small cover needs, never a smaller one.

A lazy image appears once the page has loaded its scripts, not in the prerendered HTML (a `noscript`
copy covers readers without scripts). Framer's prerender would otherwise rewrite `sizes` and
stop `auto` from working.

### Use it in the CMS

1. Add a plain text field to the collection, for example `Cover`.
2. In each item, paste the file's URL into that field. Use **Copy URL** under the file in the
   plugin.
3. On the collection's page, add a Silo Media layer and connect its **Silo URL** control to the
   field.

**Resolution** and **Lossless** can be set on the layer or connected to CMS
fields of their own, so each item can have its own. A CMS field holds only the URL, so with
**Auto** the component builds 512, 1024 and 2048px wide copies from it, for a Silo image link
(`…/media/<id>`). Silo doesn't enlarge, so a smaller original answers each as itself. Links to a
bucket (Amazon S3, Cloudflare R2 and the like), other sites and videos load as before.
Update the plugin's component by opening the plugin once in the project (version 4 or later).

### When something goes wrong

| Message | What to do |
| --- | --- |
| Silo doesn't recognise this API key | The key was mistyped or revoked. Click **Enter a new key**. |
| This key can browse but not upload | Ask your Silo admin for a key with the `media:create` permission. |
| …doesn't look like a Silo admin address | Use the address you open Silo in, not the one files are served from. |
| Couldn't reach … | Check the address and your connection, then **Try again**. |
| You don't have permission to add code components | Ask a project editor to open the plugin once; after that, anyone can place files. |

## For Silo admins: creating a key

Each person needs a key with the `media:create` permission. Keys with fewer permissions can
browse and place files but can't upload. With the Silo CLI:

```bash
silo keys create --label "framer-<person>" --claims media:create
```

Or create one in the Silo admin under **API keys** with the **media:create** permission. The key
is shown once; send it to the person privately.

## Not supported yet

- **SVG**: Silo refuses SVG uploads by default. The plugin says so instead of uploading.
- **Exact labels for CMS images**: from a URL alone the component doesn't know the original's
  width, so it labels its copies 512w, 1024w and 2048w. A browser never gets more than the
  original, but it may take a larger label than the picture needs. Images placed with the plugin
  keep Silo's exact sizes.

## Developing

Needs Node 22 or later. This package stands alone: it isn't part of silo's Bun workspace, and uses npm. Run these from `plugins/framer/silo`.

```bash
npm install
npm run dev
```

Then in Framer, open **Plugins → Developer Tools → Open Development Plugin**. It loads from
`https://localhost:5173`. The first `npm run dev` asks to install a local HTTPS certificate.

```bash
npm run typecheck
npm run build
npm run pack
```

`npm run pack` writes `plugin.zip`. Submit it at
[framer.com/developers](https://www.framer.com/developers/plugins/publishing) to publish the
plugin, or to share it privately with your workspace.

### Layout

| Path | What it is |
| --- | --- |
| `framer.json` | Plugin id, name, modes and icon. |
| `component/SiloMedia.tsx` | The Silo Media code component the plugin installs into projects. |
| `src/silo/client.ts` | Silo API calls: key check, folders, media list, upload. Turns errors into plain messages. |
| `src/silo/connections.ts` | Saved Silo addresses and keys, in the browser's local storage. |
| `src/framer/silo-media.ts` | Installs and updates the component; adds and swaps layers. |
| `src/ui/` | The connect screen, the library and file tiles. |

### Changing the Silo Media component

Edit `component/SiloMedia.tsx` and raise the `silo-media-version` number at the top. Projects that
have an older version get the new one the next time someone opens the plugin. Keep the `siloSrc`
prop name: the plugin uses it to recognise its layers, and existing layers and CMS connections
depend on it.
