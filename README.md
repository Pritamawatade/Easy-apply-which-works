# Quick Job Apply Autofill

One-click Chrome extension that autofills job application forms (Workday, Greenhouse, Lever, etc.) with your saved profile — name, email, phone, address, job info, CTC, work authorization, links, skills, summary, cover letter. It can also attach your resume to the page's upload field automatically.

Your info and resume are stored only in `chrome.storage.local` in your own browser. Nothing is uploaded anywhere.

## Use it in your browser (Chrome)

1. Clone the repo:
   ```bash
   git clone https://github.com/Pritamawatade/autofill_extension.git
   cd autofill_extension
   ```
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode** (toggle, top-right corner).
4. Click **Load unpacked**.
5. Select the cloned `autofill_extension` folder (the one containing `manifest.json`) and click Open/Select.
6. Pin the extension (puzzle icon in toolbar → pin **Quick Job Apply Autofill**).
7. Click the extension icon → fill in your details once → click **Save info**.
8. In the same popup, click **Choose file** in the resume box. A small picker window opens (the native file dialog closes an action popup on some systems like Wayland, so picking happens in its own window) — pick your resume (PDF/DOC/DOCX, up to 10 MB). It is saved in this browser and reused on every site.
9. Open any job application form → click the extension icon → **Start Filling** (fills fields and attaches your resume) or **Upload Resume** (attaches the resume only).

### Resume upload notes

- The extension finds `<input type="file">` fields (including hidden ones, Shadow DOM and iframes), scores them for resume-related labels/`accept` types, and attaches the saved resume via `DataTransfer` + `change` events. If there is no file input, it tries common dropzones.
- Because of browser security, a web page/extension cannot attach a file from a raw disk path. Instead you pick the resume once in the popup; the extension stores its contents locally and re-creates the `File` when needed.
- Sites that reject scripted uploads or use fully custom upload widgets may still need a manual file pick — the popup reports "No resume upload field found" or "Could not attach resume" in that case.
- **Clear saved info** resets your profile fields but keeps the saved resume; use **Remove** next to the resume to delete it.

### Keyboard shortcuts

- `Alt+Shift+F` — fill the current page without opening the popup.
- `Alt+Shift+A` — open the extension popup.

You can change or remove these at `chrome://extensions/shortcuts`.
