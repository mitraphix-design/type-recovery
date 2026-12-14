# Mitraphix Type Recovery

[![GitLab Release](https://img.shields.io/badge/Download-GitLab_Release-orange?style=for-the-badge&logo=gitlab&logoColor=white)](https://gitlab.com/mitraphix/type-recovery/-/releases)

## 🎬 Video Demonstration

[![Mitraphix Type Recovery Video Demonstration](https://img.youtube.com/vi/kzDtA988xDA/hqdefault.jpg)](https://youtu.be/kzDtA988xDA)

Click the thumbnail above to watch the demonstration on YouTube.

## 🖥️ Interface Preview

![Mitraphix Type Recovery Screenshot](screenshot.png)

**Mitraphix Type Recovery** is a superhuman, heuristic-driven Chrome Extension designed to natively save, protect, and seamlessly restore heavily typed text across the internet. Built with rigorous mathematical arrays and structural DOM constraints, the extension acts as a universal safety net against sudden browser crashes, accidental tab closures, and unsubmitted form data.

## 🚀 Core Features & Architecture

### Deep Possibility Engine (7-Tier Logic) 
Mitraphix doesn't just blindly save every keystroke. It uses a custom-built 7-tier algorithmic tracking pipeline to detect when you are actively writing, when you are simply tweaking typos, and when you are writing entirely new ideas:
1.  **Grammar Proofing Override:** If AI tools like Grammarly or Quillbot massively restructure your sentence, a custom-built **Jaccard Intersection/Union Sequence** natively recognizes the core vocabulary density (60%+ match) and intelligently merges the changes without creating duplicate history entries. 
2.  **Jaccard Subject Detection:** Re-built with raw mathematical Set Theory, if you copy and paste over 70% of an input with entirely new vocabulary, the extension instantly detects a "Topic Change" and securely branches your history.
3.  **Prefix & Suffix Continuity:** Mitraphix natively calculates starting and ending sentence continuities, automatically detecting if you are simply editing the beginning or end of an existing thought!
4.  **Implicit Explicit-Clears & Timeouts:** Natively tracks backspacing to 0 characters and 2-hour idle timeouts to lock down data.

### Contextual Multi-Field Isolation
The core data engine inherently bounds unique history capacity exclusively *Per Field* rather than *Per Domain*. If you type securely into 20 unique React input fields on the same page, every single input field manages its own exact arrays natively—preventing global array depletion and UI cross-contamination!

### Bank-Grade PII Security (Personal Identifiable Information)
Mitraphix runs an aggressive internal `isSensitiveInput` Heuristic Regex Firewall natively in the DOM. Countless modern websites mask Credit Cards, SSNs, and 2FA Verification codes behind fake `type="text"` fields to enforce custom numeric spacing. The extension explicitly scans all `id`, `name`, `aria-label`, and `autocomplete` attributes. If it suspects a field is requesting an SSN, Card Number, CVV, or OTP (One Time Passwords), the extension physically disconnects and refuses to read a single byte of your data.

### Embedded I-Frame Architecture
Unlike standard extensions restricted to the top-level parent DOM, Mitraphix scales universally down through nested frame layers natively (`all_frames: true`), completely unlocking autonomous recovery support for deeply embedded third-party widgets like *Disqus, Zendesk, Intercom, Stripe, and Crisp Chat*. It even detects and breaches strict Google Sandboxed Iframes (`usercontent.goog`) using origin extraction heuristics.

### Advanced Web Component & Shadow DOM Support (v1.2.0+)
Modern AI tools and spatial canvases (like Google Mixboard) utilize deeply nested, closed Shadow DOM components that hide user inputs from standard extensions. Mitraphix v1.2.0+ utilizes a robust 5-Layer Detection System:
1. Standard Event Delegation
2. Deep `document.activeElement` traversal into Shadow Roots
3. A `MAIN` world interceptor (`mainworld.js`) that forces `closed` shadow roots to `open` mode
4. Direct `MutationObserver` binding to catch dynamically generated React/Stencil inputs
5. Periodic aggressive scanning to map inputs hidden from standard DOM events.

### Hardware-Level Tab Flush Prevention
If a user completely finishes typing and instantly hard-closes their tab within thousands of a second, standard extensions permanently drop the asynchronous memory array. Mitraphix physically intercepts the browser window using native `visibilitychange` overrides to automatically flush the active memory directly into storage milliseconds before the tab environment dies.

### Universal SPA Support & Randomization Bypasses
Modern Single Page Applications (Next.js, React, Material UI, Ember) randomly generate generic layout IDs on every page refresh (e.g., `id="mui-13"`). Mitraphix actively flags mapping randomization algorithms natively, dropping those volatile boundaries and mapping purely to structurally static components like `name`, `data-testid`, and `aria-label`. 

### Zero-Crash React Synthetic Native Injection
Complex inputs on Facebook and Twitter actively block raw `.innerText` mutations. Mitraphix natively bridges the connection by firing standard `document.execCommand('insertText')` alongside fully-synthetic, bubbling `input` and `change` React-compatible events to seamlessly trigger UI component state updates globally.

### Global Auto-Cleanup Daemon
Mitraphix maintains itself autonomously. A `background.js` Service Worker fires robust `chrome.alarms` every 24 hours to automatically scrub expired historical data based on your UI preferences (defaulting natively to a 7-day rolling window).

### Lightning Keyboard Restoration (`Ctrl+Shift+E`)
Binded natively to background service workers. At any point, if you accidentally refresh a tab, simply click on the empty, unsubmitted text field and press `Ctrl+Shift+E` (or `Command+Shift+E` on Mac) to instantly and implicitly restore the exact most recent item in your buffer.

### 🌟 Accessibility & Stability Hardening (v1.2.1)
Mitraphix v1.2.1 introduces professional-grade stability optimizations and full keyboard/screen-reader compliance:
- **Accidental Deletion Protection Hardening:** Introduces a global length difference threshold check inside `isSameSessionOrEdit()` to prevent word-boundary suffix/prefix matches from bypassing deletion protection and overwriting longer saved entries during large text deletions.
- **Shadow DOM Unique Identifier Resolution:** Appends the host element's stable DOM path (`hostPath`) to the Shadow DOM input fallbacks generated by `getContainerIdentifier()`, uniquely isolating histories when multiple Web Component inputs coexist on a page.
- **WAI-ARIA Dialog Compliance:** Added accessibility attributes (`role="button"`, `tabindex="0"`, `aria-label`) and keyboard keydown listener support (for `Enter` and `Space` keys) to the webpage's floating recovery icon, recovery popup entry list, and confirmation overlays.
- **Strict Keyboard Focus Trapping:** Prevents keyboard focus from escaping active confirmation dialogs or the popup's edit modal.
- **Keyboard Context Focus Restoration:** Automatically returns keyboard focus back to the triggering buttons upon closing the edit modal or confirmation dialog overlays.
- **WeakRef Tracking Array Memory Leak Prevention:** Runs background garbage collection sweeps every 30 seconds to purge dead element references from tracking arrays on long-lived Single Page Application (SPA) pages.
### 🔒 Tab-Level Isolation (v1.2.2)
Mitraphix v1.2.2 introduces robust multi-tab isolation to prevent cross-tab history leakage:
- **Raw Tab ID Path Appending:** Appends the browser tab's raw numeric ID directly to the pathname (e.g., `/app/401268865`), automatically isolating typing histories per tab in local storage and preventing history merging on identical generic landing URLs (like Gemini's `/app`, ChatGPT's `/`, or Claude's `/new`). This allows you to easily recognize and distinguish separate tab entries directly from the saved URLs in the dashboard popup.

### 🎨 Premium Widget Spacing & Alignment (v1.2.3)
Mitraphix v1.2.3 aligns the floating icon and dot-mode behavior to premium third-party widget standards and introduces robust anti-bot bypass capabilities:
- **Always Visible on Focus**: The floating recovery icon appears immediately on focus and remains persistently visible when the input field loses focus, window blurs, or when clicking outside. Clicking outside only closes the history popup list, rather than hiding the icon.
- **Vicinity Center Alignment**: Dynamically traverses shadow DOM roots to detect neighboring widgets (like Quillbot's follow-widget, Grammarly, or LanguageTool) and aligns the vertical center axis of our icon with their center point on a single horizontal plane.
- **Expanded Dot Spacing Gap**: Widened the horizontal spacing gap between the shrunken dot states of neighboring widgets to a clear **26px gap** (by shifting the offset boundary calculation to `rect.left - 26`) to avoid overlapping.
- **Dynamic Text Overlap Protection**: Automatically sets the input field's `padding-right` based on the active widget shift (`Math.max(38, 38 + grammarOffset)`), protecting against infinite layout resize loops and restoring original padding on UI removal.
- **Instant Empty Text Expansion**: Bypasses the 1-second typing debounce delay when the field is cleared to zero characters, instantly expanding the shrunken dot back to its full logo state.
- **Zero-Width Character Filter**: Filters out hidden/zero-width formatting characters (`\u200B-\u200D\uFEFF`) commonly inserted by rich editors (like Google Gemini) before calculating text length, preventing the icon from staying stuck in shrunken dot mode when the textbox is visually empty.
- **Decoupled Dot Mode from Size/Height**: The widget remains in its premium full logo state when idle (not typing) on all input sizes (including Gemini's single-line prompt, height `~36px`), only shrinking to a dot during active typing.
- **Undetectable Anti-Bot Bypass (Cloudflare Turnstile)**: Leverages manifest-level script exclusions on known captcha frames (`challenges.cloudflare.com`, etc.) to prevent background content execution inside security frames.
- **Settings UI Simplification**: Removed non-functional placeholders ("Cloud Sync" and "Clipboard History") from the settings page, aligning the dashboard 100% to fully operational features.

### 🛡️ Excluded Sites UX Clarification & Defaults (v1.2.4)
Mitraphix v1.2.4 simplifies and enhances the Excluded Sites configuration:
- **Exclusion List Renaming:** Renamed the options tab to "Excluded Sites" to represent its true purpose (an exclusion/blacklist list).
- **Default Safety Pre-population:** Pre-populated the list by default with critical payment and credentials services (`paypal.com`, `stripe.com`, `1password.com`, `bitwarden.com`) to protect user data out-of-the-box.
- **Reset to Defaults Option:** Added a "Reset Defaults" button in the options page to restore default safety exclusions instantly in case they are cleared by accident.
- **Clarified Auto-Saving:** Added explicit visual hints stating that settings are saved automatically when values are changed or when navigating away.

### 🔒 100% Invisible Native Shadow DOM Access (v1.2.5)
Mitraphix v1.2.5 completely resolves Cloudflare Turnstile blocks by utilizing standard, isolated MV3 APIs:
- **Zero DOM Monkey-Patching / Hooks**: Completely removed `mainworld.js` and all page-level prototype overrides (`attachShadow`, `Function.prototype.toString`). The page context is left 100% untouched and native, meaning security/anti-bot scripts (like Cloudflare Turnstile) detect absolutely zero anomalies and verify instantly.
- **Native Extension Privilege API**: Upgraded `content.js` to traverse both open and closed shadow DOMs using the high-privilege `chrome.dom.openOrClosedShadowRoot` browser extension API.
- **Isolated Recursive Target Resolution**: Enhanced target resolution to dynamically search nested active elements recursively within the content script's private execution environment, keeping operations entirely invisible to the page's scripts.

---

## 🛠 Installation (Development)

1. Open Google Chrome.
2. Navigate to `chrome://extensions`.
3. Toggle on **Developer mode** in the upper right.
4. Click **Load unpacked**.
5. Select the `Type_Recovery` directory on your local machine.
6. Pin the Mitraphix icon into your omnibar for ultimate accessibility!

---

## 🛡 Stability & Scale
The entire execution path is securely wrapped within native layer asynchronous `try/catch` pipelines containing aggressive internal garbage collection modules, resulting in a perfectly isolated, high-performance, and entirely zero-crash ecosystem compatible with any modern website!

---

## 💼 About Mitraphix Design

Mitraphix Design is committed to delivering high-quality visual communication and professional workflow solutions. **Type Recovery** was developed to bridge the gap between creative processes and technical file management.

**Founder & Developer:** Suman Mitra  
**Brand:** Mitraphix Design

---

## 📄 License

This project is completely free and open-source. Built for professionals across all industries to speed up their workflow.

---

## ❤️ Support the Project
If **Mitraphix Type Recovery** saves you time and speeds up your workflow, consider supporting its development! Your contributions help me keep the project open-source and bring new features.

[**Donate via PayPal**](https://paypal.me/mitraphix)
