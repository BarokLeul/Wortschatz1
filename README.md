[README.md](https://github.com/user-attachments/files/36453746/README.md)
# Wortschatz B2–C1 – web version

This folder is a complete website. It has two files:

- `index.html`: the app
- `vocab.json`: all 273 words and 910 examples

Keep both files together in the same folder. The app does not work if one is missing.

## Option A: Netlify Drop (easiest, about 5 minutes, no coding)

1. Unzip `wortschatz-web.zip` so you have a folder called `wortschatz-web`.
2. Open https://app.netlify.com/drop in your browser.
3. Click "Sign up" and create a free account, for example with your e-mail address.
   Netlify deletes sites from people who are not signed in after a short time,
   so sign in first if you want to keep the site.
4. Drag the whole `wortschatz-web` folder onto the drop area.
5. Wait a few seconds. Netlify shows a web address ending in `.netlify.app`.
6. Open that address on any computer or phone. Bookmark it.
7. Optional: in Netlify go to "Project configuration" → "Change project name"
   to get a nicer address, for example `chupe-wortschatz.netlify.app`.

### Updating the app later
Open your project on netlify.com → "Deploys", then drag the new folder onto
the drop area at the bottom of the page. The address stays the same.

## Option B: GitHub Pages (free, permanent)

1. Create a free account at https://github.com and sign in.
2. Click "+" (top right) → "New repository". Name it `wortschatz`, choose "Public", click "Create repository".
3. On the new page click "uploading an existing file".
4. Drag `index.html` and `vocab.json` into the window. Click "Commit changes".
5. Go to "Settings" → "Pages" (left side).
6. Under "Build and deployment" → "Source" choose "Deploy from a branch".
   Choose branch `main` and folder `/ (root)`. Click "Save".
7. Wait 1–2 minutes and reload the page. Your address appears at the top:
   `https://YOUR-NAME.github.io/wortschatz/`

### Updating the app later
Upload the new files to the same repository ("Add file" → "Upload files").
They replace the old ones and the website updates after a minute or two.

## Option C: let Claude Code do it

If you use Claude Code (in the terminal or the desktop app), open this folder
and type:

> Publish this folder as a static website on GitHub Pages in a new public
> repository called "wortschatz". Use the gh command line tool. Explain each step
> before you do it and give me the final web address.

Claude Code asks for your permission before it runs commands. The first time,
it may also ask you to sign in to GitHub (`gh auth login`).

## Important: your progress and backups

- Progress (cards, study time, streak, own words) is saved **in the browser** you use.
- To move to another computer: in the app open **Mein Ziel → Sicherung herunterladen**.
  On the other computer open the same web address and click **Sicherung laden**.
- Download a backup about once a week. If you clear your browser data,
  the progress in that browser is deleted.
- Pronunciation uses your computer's German voice. On Windows add one under
  Settings → Time & Language → Speech → Add voices → Deutsch.

## Testing on your own computer first (optional)

Double-clicking `index.html` alone shows an error, because browsers block loading
`vocab.json` from your hard disk. For local use, take the file
`Wortschatz B2-C1 offline.html`, or run this in the folder:

    python3 -m http.server 8000

and open http://localhost:8000 in your browser.
