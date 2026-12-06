# Stream Shield for X

A browser extension for Edge and Chrome that covers your identity on X while you stream or share your screen. It hides, blurs or redacts your display name, @handle, profile photo, notification counts and message previews, and can drop a "Be right back" screen over the whole tab in one keystroke.

It runs only on `x.com` and `twitter.com`, stores its settings in your browser, and sends nothing anywhere.

## Features

- **Preview of what viewers see.** The popup shows a mock X post. Click your photo, name, handle or the notification count to choose what gets covered, and see the result in the style you picked.
- **Three cover styles:** Hide, Blur (strength from 4 to 30px) and Redact.
- **Counts and messages:** covers notification and message counts, including the count in the tab title, and the previews in the messages drawer.
- **Cover the whole tab:** one click or `Alt+Shift+C` puts a "Be right back" screen over every X tab. Press it again to uncover.
- **Keyboard shortcut:** `Alt+Shift+S` turns the shield on or off from anywhere in the browser.
- **Toolbar badge:** the icon shows **ON** while the shield is on and **BRB** while the tab is covered.
- **Optional "Shielded" tag** in the corner of X, so you and your viewers can see protection is on.

## Install on Edge or Chrome

1. Download or clone this repository and keep the folder somewhere permanent.
2. Open `edge://extensions` in Edge or `chrome://extensions` in Chrome.
3. Turn on **Developer mode**, select **Load unpacked**, and choose the folder containing `manifest.json`.
4. Refresh any open X tabs.
5. Open **Stream Shield for X** from the extensions toolbar and turn the shield on.

To change the shortcuts, open `edge://extensions/shortcuts` or `chrome://extensions/shortcuts`, or use **Change shortcuts** at the bottom of the popup.

## How it works

The extension has three parts that share one settings object stored in `chrome.storage.local`.

```mermaid
flowchart TB
  popup["Popup<br/>popup.html · popup.js<br/><i>edits settings</i>"]
  bg["Background<br/>background.js<br/><i>shortcuts, toolbar badge</i>"]
  store[("chrome.storage.local<br/>one settings object")]
  subgraph tab["Every open X tab"]
    shield["shield.js + shield.css<br/><i>content script: finds your identity and marks it</i>"]
    title["title.js<br/><i>page script: keeps the count out of the tab title</i>"]
  end
  popup -- writes --> store
  bg -- writes --> store
  store -- change events --> shield
  store -- change events --> bg
  shield -- "sets data-xss-title-count" --> title
```

Any change, from the popup or a shortcut, is written to storage. Every open X tab listens for storage changes and re-applies itself immediately, so there's no reload and no message passing to get wrong.

### 1. Nothing shows before the shield is ready

The content script runs at `document_start`, before X draws anything. Until the saved settings have been read, `shield.css` keeps the page body invisible. This closes the gap where your name could flash on screen for a frame while the page loads.

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as shield.js
  participant C as shield.css
  participant St as chrome.storage
  B->>C: document_start: body hidden (no data-xss-ready yet)
  B->>S: document_start: script runs
  S->>St: read saved settings
  Note over B: X starts drawing, but nothing is visible
  St-->>S: settings
  S->>S: start watching the page, mark your name, handle, photo
  S->>B: set data-xss-ready on html
  C-->>B: body shown, already covered
```

### 2. Finding which account is yours

X doesn't label "this is you", so the shield works it out from the page in order of reliability:

1. **The account switcher** in the sidebar (and its newer menu-button version). Its avatar `alt` text and the `@handle` text inside it identify the signed-in account.
2. **The Profile link** in the navigation, whose `href` is `/yourhandle`.
3. **A fallback handle** you can enter in the popup, for layouts where both of the above fail.

```mermaid
flowchart LR
  A{"Account switcher<br/>in the sidebar?"} -- found --> H["Handle, display name,<br/>photo ID"]
  A -- missing --> P{"Profile link<br/>in the nav?"}
  P -- found --> H2["Handle from its href"]
  P -- missing --> F{"Fallback handle<br/>set in the popup?"}
  F -- yes --> H3["That handle"]
  F -- no --> N["Keep the last handle found<br/>on this page, if any"]
```

From the account switcher it also learns your **display name** (the text that sits beside the handle) and the ID of your **profile photo** from its `pbs.twimg.com/profile_images/<id>/` URL. The photo ID lets it recognise your avatar anywhere on the page, even where it isn't linked to your profile.

### 3. Marking only your things

Once it knows your handle, name and photo ID, the shield scans the page for:

- links to your profile (`/yourhandle`) in post headers, the composer and replies, covering the name and handle inside them
- any avatar whose `alt`, image ID, surrounding link or container test ID belongs to you
- your profile page header (name, handle, photo and the full-size photo viewer) when you're on your own profile
- the account menu, including the other accounts listed in it
- notification and message counts in the navigation, and the body of the messages drawer
- your handle in the tab title, which is swapped for `Profile / X`, plus the leading `(3)` unread count

The tab title is the one thing the shield has to change rather than mark. Signed-in X watches its own `<title>` and puts the `(3)` count straight back in front of any title it finds, so stripping the count from outside only starts a rewrite war that freezes the tab. Instead, `title.js` runs in the page itself and takes the count out of X's own title writes while counts are covered. If that ever stops working, `shield.js` strips a given title at most once and then leaves it.

```mermaid
sequenceDiagram
  participant X as X's own code
  participant T as title.js (in the page)
  participant D as document.title
  Note over T: Active only while html has data-xss-title-count
  X->>T: document.title = "(3) Home / X"
  T->>T: drop the leading "(3) "
  alt title already reads "Home / X"
    T-->>X: write nothing, so X's watcher has nothing to answer
  else title differs
    T->>D: "Home / X"
  end
```

Without `title.js`, the old fix fought X for the title and never won:

```mermaid
sequenceDiagram
  participant S as shield.js
  participant D as document.title
  participant X as X's title watcher
  loop until the tab freezes
    S->>D: "Home / X"
    D-->>X: title changed
    X->>D: "(3) Home / X"
    D-->>S: title changed
  end
```

Other people's names and posts are left alone. The shield always marks the **smallest** element that contains the text, so it covers `@yourhandle` and not the whole post around it.

Each match gets one attribute, for example `data-xss-mask="handle"`. The shield never removes or edits X's elements; it only adds and removes that attribute, so turning it off leaves the page exactly as it was.

### 4. Covering with CSS

The chosen style lives on the root element (`data-xss-mode="hide" | "blur" | "redact"`) and `shield.css` does the covering:

| Style  | Text (name, handle, counts)        | Photo                     |
|--------|------------------------------------|---------------------------|
| Hide   | invisible, space kept so layout doesn't jump | invisible          |
| Blur   | `filter: blur()` at your chosen strength | same blur            |
| Redact | solid striped bar, text made transparent | dark silhouette      |

All covered elements also get `user-select: none`, so a stray drag or copy can't reveal them. Because covering is pure CSS, switching styles is instant and costs nothing.

### 5. Keeping up with X

X is a single-page app that constantly adds, removes and recycles elements as you scroll and navigate. The shield watches the document with a `MutationObserver` (only while it's on), plus in-app navigation and back/forward cache restores. Each pass builds the new set of marked elements, then only touches elements whose state actually changed, so nothing flickers and X's own rendering isn't disturbed.

Work is split in two so new posts are covered before they are painted without slowing X down:

```mermaid
flowchart TB
  M["X changes the page"] --> Q["MutationObserver callback<br/>(runs before paint)"]
  Q --> L{"More than 50 passes<br/>before the browser<br/>got to run a task?"}
  L -- yes --> R["Stop answering now,<br/>leave it to the next frame"]
  L -- no --> C{"Where did it change?"}
  C -- "text that can't be you" --> I["Ignore"]
  C -- "inside a post" --> A["Rescan just that post"]
  C -- "outside posts" --> O["Rescan new elements,<br/>account menu, profile header"]
  C -- "the tab title" --> TT["Cover a title naming you"]
  A --> U["Add or remove mask attributes<br/>only where they changed"]
  O --> U
  TT --> U
  O --> F["Next animation frame:<br/>full page scan, counts,<br/>tab title count"]
  TT --> F
  R --> F
```

The 50-pass limit is a safety valve: if a page ever answers each of the shield's changes with one of its own, the shield hands over to the next frame instead of locking the tab.

### 6. Overlays that X can't touch

The "Be right back" screen and the "Shielded" tag are custom elements attached to the root of the page with a **closed shadow DOM**. X's styles and scripts can't restyle or remove what's inside them, and they don't affect X's layout.

## What it can't cover

Be honest with yourself before you go live:

- text inside images or videos, and identifying details written in your bio or post text
- browser UI such as the address bar, bookmarks or other tabs: share **just the tab** rather than the whole window or screen
- X layouts that change after this version. If something isn't covered, set a fallback handle in the popup and open an issue with a screenshot

Check your X tab and the account menu before every stream.

## Files

| File | Role |
|------|------|
| `manifest.json` | Extension manifest (Manifest V3), shortcuts and permissions |
| `settings.js` | Default settings and validation, shared by every part |
| `shield.js` | Content script: finds your identity and marks it |
| `title.js` | Page script: keeps the unread count out of X's own tab title writes |
| `shield.css` | The three cover styles and the startup cover |
| `background.js` | Keyboard shortcuts and the toolbar badge |
| `popup.html`, `popup.css`, `popup.js` | The popup with the live preview |

## Publishing to the Chrome Web Store

- `python scripts/package.py` builds the upload ZIP in `dist/`, with `manifest.json` at its root and nothing but the files the extension needs.
- `store/listing.md` has the store description and every answer for the Privacy practices tab, ready to paste.
- `store/images/` holds four 1280×800 screenshots and the 440×280 promo tile. `store/screens/` has the pages they are rendered from.

## Privacy

The only permission is `storage`. Settings stay in your browser's local extension storage. There are no network requests, analytics or remote code. See [PRIVACY.md](PRIVACY.md).
