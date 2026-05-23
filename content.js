let typingTimer;
const doneTypingInterval = 1000;
let currentIcon = null;
let currentPopup = null;
let activeInput = null;
let currentIconObserver = null;
const _mtrObservedRoots = new WeakSet();
/**
 * Get the real tab URL from the background script.
 * sender.tab.url always reflects the address bar URL, regardless of iframes.
 * We cache it on startup so all subsequent calls are synchronous.
 */
let _mtrTabHost = null;
let _mtrTabPath = null;

if (window !== window.top) {
    // We're inside an iframe — ask background for the real tab URL
    try {
        chrome.runtime.sendMessage({ action: 'get-tab-url' }, (response) => {
            if (response && response.url) {
                try {
                    const parsed = new URL(response.url);
                    _mtrTabHost = parsed.hostname;
                    _mtrTabPath = parsed.pathname;
                } catch (_) {}
            }
        });
    } catch (_) {}
}

function getEffectiveHost() {
    // Use cached tab URL if available (most reliable for iframes)
    if (_mtrTabHost) return _mtrTabHost;
    return window.location.hostname;
}

function getEffectivePath() {
    // Use cached tab URL path if available (most reliable for iframes)
    if (_mtrTabPath) return _mtrTabPath;
    return window.location.pathname;
}


/**
 * Get the deepest actual target from a DOM event.
 * For Shadow DOM events, composedPath()[0] returns the real element
 * inside the shadow root rather than the re-targeted host element.
 */
function getDeepTarget(e) {
    try {
        const path = e.composedPath && e.composedPath();
        return (path && path.length > 0) ? path[0] : e.target;
    } catch (_) {
        return e.target;
    }
}

function handleMtrInput(e) {
    try {
        const container = getEditingContainer(getDeepTarget(e));
        if (container) {
            clearTimeout(typingTimer);
            const textValue = container.isContentEditable || container.getAttribute('role') === 'textbox' 
                ? (container.innerText || container.textContent) 
                : container.value;
            const text = textValue ? textValue.toString().trim() : '';
            
            if (text.length === 0) {
                container.dataset.mtrCleared = 'true';
            } else if (text.length >= 3) {
                const wasCleared = container.dataset.mtrCleared === 'true';
                typingTimer = setTimeout(() => {
                    typingTimer = null; // Mark as safely executed!
                    container.dataset.mtrCleared = 'false';
                    saveTypedText(text, container, wasCleared);
                }, doneTypingInterval);
            }
        }
    } catch (err) { 
        if (err.message && err.message.includes('Extension context invalidated')) return;
        console.error('MTR Error:', err); 
    }
}
document.addEventListener('input', handleMtrInput, true);

function handleMtrFocusin(e) {
    try {
        const container = getEditingContainer(getDeepTarget(e));
        if (container) {
            activeInput = container;
            checkAndShowIcon(container);
        }
    } catch (err) { 
        if (err.message && err.message.includes('Extension context invalidated')) return;
        console.error('MTR Error:', err); 
    }
}
document.addEventListener('focusin', handleMtrFocusin, true);

function handleMtrClick(e) {
    try {
        const deepTarget = getDeepTarget(e);
        if (currentPopup && !currentPopup.contains(deepTarget) && deepTarget !== currentIcon && !currentIcon?.contains(deepTarget)) {
            removeRecoveryUI();
        }
        
        const container = getEditingContainer(deepTarget);
        if (container && deepTarget !== currentIcon && (!currentPopup || !currentPopup.contains(deepTarget))) {
            activeInput = container;
            checkAndShowIcon(container);
        }
    } catch (err) { 
        if (err.message && err.message.includes('Extension context invalidated')) return;
        console.error('MTR Error:', err); 
    }
}
document.addEventListener('click', handleMtrClick, true);

window.addEventListener('scroll', (e) => {
    if (currentPopup && (e.target === currentPopup || currentPopup.contains(e.target))) return;
    removeRecoveryUI();
}, true);
window.addEventListener('resize', removeRecoveryUI, true);

/**
 * Universal deep active element detection.
 * document.activeElement pierces into shadow DOM boundaries (even closed ones)
 * by chaining through .shadowRoot.activeElement. This is the most reliable way
 * to find the actual focused input regardless of shadow DOM mode.
 */
function getDeepActiveElement() {
    try {
        let el = document.activeElement;
        // Chase through open shadow roots
        while (el && el.shadowRoot && el.shadowRoot.activeElement) {
            el = el.shadowRoot.activeElement;
        }
        // If we stopped at a host element, check if IT is editable
        if (el && !isEditableElement(el)) {
            // Try to find editable descendant via querySelector
            const inner = el.querySelector && el.querySelector(
                'input:not([type=hidden]), textarea, [contenteditable], [role="textbox"]'
            );
            if (inner) el = inner;
        }
        return el;
    } catch (_) {
        return document.activeElement;
    }
}

/**
 * Quick check: is this element itself an editable field?
 */
function isEditableElement(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
        const t = (el.type || 'text').toLowerCase();
        return !['hidden','checkbox','radio','file','color','submit','reset','button','image','range'].includes(t);
    }
    if (el.isContentEditable) return true;
    const ce = el.getAttribute && el.getAttribute('contenteditable');
    if (ce && ce !== 'false') return true;
    if (el.getAttribute && el.getAttribute('role') === 'textbox') return true;
    return false;
}

/**
 * Fallback detection: On every keydown, check if the deep active element is an
 * editable field we haven't seen through normal event listeners. This catches
 * inputs inside closed shadow DOMs (e.g. Google Mixboard) where input/focusin
 * events never reach our document-level listeners.
 */
document.addEventListener('keydown', (e) => {
    try {
        // Ignore modifier-only keys
        if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;

        const deepEl = getDeepActiveElement();
        if (!deepEl || deepEl === document.body) return;

        const container = getEditingContainer(deepEl);
        if (container && container !== activeInput) {
            activeInput = container;
            checkAndShowIcon(container);
        }

        // Also handle saving: schedule a debounced save for shadow DOM inputs
        if (container) {
            clearTimeout(typingTimer);
            typingTimer = setTimeout(() => {
                typingTimer = null;
                const textValue = container.isContentEditable || container.getAttribute('role') === 'textbox'
                    ? (container.innerText || container.textContent)
                    : container.value;
                const text = textValue ? textValue.toString().trim() : '';
                if (text.length === 0) {
                    container.dataset.mtrCleared = 'true';
                } else if (text.length >= 3) {
                    const wasCleared = container.dataset.mtrCleared === 'true';
                    container.dataset.mtrCleared = 'false';
                    saveTypedText(text, container, wasCleared);
                }
            }, doneTypingInterval);
        }
    } catch (err) {
        if (err.message && err.message.includes('Extension context invalidated')) return;
    }
}, true);

// Also detect focus on deep shadow DOM elements via periodic activeElement check
let _mtrLastActiveEl = null;
setInterval(() => {
    try {
        const deepEl = getDeepActiveElement();
        if (deepEl && deepEl !== _mtrLastActiveEl && deepEl !== document.body) {
            _mtrLastActiveEl = deepEl;
            const container = getEditingContainer(deepEl);
            if (container) {
                activeInput = container;
                checkAndShowIcon(container);
            }
        }
    } catch (_) {}
}, 1000);

/**
 * Shadow DOM Support: Attach event listeners inside shadow roots
 * so we can detect inputs hidden by Web Components (e.g. Google Mixboard, Lit apps).
 */
function attachShadowListeners(shadowRoot) {
    if (!shadowRoot || _mtrObservedRoots.has(shadowRoot)) return;
    _mtrObservedRoots.add(shadowRoot);

    shadowRoot.addEventListener('input', handleMtrInput, true);
    shadowRoot.addEventListener('focusin', handleMtrFocusin, true);
    shadowRoot.addEventListener('click', handleMtrClick, true);

    // Recursively observe nested shadow roots
    const innerObserver = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node.nodeType === 1) scanForShadowRoots(node);
            }
        }
    });
    innerObserver.observe(shadowRoot, { childList: true, subtree: true });

    // Scan existing children
    shadowRoot.querySelectorAll('*').forEach(el => {
        if (el.shadowRoot) attachShadowListeners(el.shadowRoot);
    });
}

function scanForShadowRoots(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.shadowRoot) attachShadowListeners(node.shadowRoot);
    node.querySelectorAll('*').forEach(el => {
        if (el.shadowRoot) attachShadowListeners(el.shadowRoot);
    });
}

// Observe the entire document for new elements that may create shadow roots
const _mtrShadowObserver = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
            if (node.nodeType === 1) scanForShadowRoots(node);
        }
    }
});
_mtrShadowObserver.observe(document.documentElement, { childList: true, subtree: true });

// Initial scan for any shadow roots already in the page
scanForShadowRoots(document.body);

// Periodic deep scan: Some apps (e.g. Google Mixboard) create shadow roots after
// document_idle. Re-scan a few times to catch late-initializing components.
// mainworld.js forces these to mode:'open' so they're visible to us.
let _mtrScanCount = 0;
const _mtrScanInterval = setInterval(() => {
    scanForShadowRoots(document.body);
    _mtrScanCount++;
    if (_mtrScanCount >= 10) clearInterval(_mtrScanInterval);
}, 2000);

/**
 * Quillbot-style approach: Directly find and attach to ALL editable elements.
 * This works even when shadow DOM events don't bubble, because we're
 * attaching listeners directly ON the elements themselves.
 */
const _mtrBoundElements = new WeakSet();
const EDITABLE_SELECTOR = [
    'textarea',
    'input:not([type=hidden]):not([type=password]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]):not([type=submit]):not([type=reset]):not([type=button]):not([type=image]):not([type=range])',
    '[contenteditable]',
    '[contenteditable="true"]',
    '[contenteditable="plaintext-only"]',
    '[role="textbox"]'
].join(', ');

function bindEditableElement(el) {
    if (!el || _mtrBoundElements.has(el)) return;
    if (isSensitiveInput(el)) return;
    _mtrBoundElements.add(el);

    el.addEventListener('focus', () => {
        const container = getEditingContainer(el) || el;
        activeInput = container;
        checkAndShowIcon(container);
    }, true);

    el.addEventListener('input', () => {
        const container = getEditingContainer(el) || el;
        activeInput = container;
        clearTimeout(typingTimer);
        const textValue = container.isContentEditable || (container.getAttribute && container.getAttribute('role') === 'textbox')
            ? (container.innerText || container.textContent)
            : container.value;
        const text = textValue ? textValue.toString().trim() : '';

        if (text.length === 0) {
            container.dataset.mtrCleared = 'true';
        } else if (text.length >= 3) {
            const wasCleared = container.dataset.mtrCleared === 'true';
            typingTimer = setTimeout(() => {
                typingTimer = null;
                container.dataset.mtrCleared = 'false';
                saveTypedText(text, container, wasCleared);
            }, doneTypingInterval);
        }
    }, true);
}

function scanAndBindEditables(root) {
    if (!root || !root.querySelectorAll) return;
    try {
        root.querySelectorAll(EDITABLE_SELECTOR).forEach(bindEditableElement);
        // Also scan inside open shadow roots
        root.querySelectorAll('*').forEach(el => {
            if (el.shadowRoot) {
                scanAndBindEditables(el.shadowRoot);
            }
        });
    } catch (_) {}
}

// Initial scan
scanAndBindEditables(document.body);

// Watch for new editable elements being added to the DOM
const _mtrEditableObserver = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
            if (node.nodeType === 1) {
                // Check if the added node itself is editable
                if (node.matches && node.matches(EDITABLE_SELECTOR)) {
                    bindEditableElement(node);
                }
                // Scan descendants
                scanAndBindEditables(node);
            }
        }
    }
});
_mtrEditableObserver.observe(document.documentElement, { childList: true, subtree: true });

// Re-scan periodically to catch late-rendered elements (SPA navigation, lazy-loaded components)
let _mtrEditableScanCount = 0;
const _mtrEditableScanInterval = setInterval(() => {
    scanAndBindEditables(document.body);
    _mtrEditableScanCount++;
    if (_mtrEditableScanCount >= 15) clearInterval(_mtrEditableScanInterval);
}, 2000);


function isSensitiveInput(container) {
    if (!container) return false;
    
    // Explicit security block (covers types that natively hide text or aren't meant for typing recovery)
    const type = (container.getAttribute('type') || container.type || '').toLowerCase();
    const invalidTypes = ['password', 'hidden', 'checkbox', 'radio', 'file', 'color', 'submit', 'reset', 'button', 'image', 'range', 'date', 'datetime-local', 'month', 'time', 'week'];
    if (invalidTypes.includes(type)) return true;

    // Advanced heuristics: Block PII based on autocomplete standard hints
    const autocomplete = (container.getAttribute('autocomplete') || '').toLowerCase();
    if (autocomplete && /(password|cc-|card|cvv|cvc|ssn|bday|new-password)/.test(autocomplete)) return true;

    // Deep identification search: Target frameworks masking critical privacy fields as type="text"
    const keywords = ['password', 'pwd', 'ssn', 'socialsecurity', 'cvv', 'cvc', 'cardnumber', 'creditcard', 'debitcard', 'securecode', '2fa', 'otp'];
    const id = (container.id || '').toLowerCase();
    const name = (container.name || '').toLowerCase();
    const label = (container.getAttribute('aria-label') || '').toLowerCase();
    
    for (const keyword of keywords) {
        if (id.includes(keyword) || name.includes(keyword) || label.includes(keyword)) {
            return true;
        }
    }
    return false;
}

function getEditingContainer(target) {
    if (!target || !target.tagName) return null;
    
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        if (isSensitiveInput(target)) return null;
        return target;
    }
    
    let current = target;
    let editableContainer = null;
    
    while (current && current.tagName !== 'BODY' && current.tagName !== 'HTML') {
        // Check all forms of contenteditable (true, plaintext-only, inherit, etc.)
        const ceAttr = current.getAttribute && current.getAttribute('contenteditable');
        const isEditable = current.isContentEditable || 
                           (ceAttr && ceAttr !== 'false') ||
                           (current.getAttribute && current.getAttribute('role') === 'textbox');
        
        if (isEditable) {
            editableContainer = current;
        } else if (editableContainer) {
            break;
        }
        current = current.parentElement || (current.getRootNode && current.getRootNode().host) || null;
    }
    
    return editableContainer;
}

function getContainerIdentifier(container) {
    if (!container) return 'default';
    try {
        if (container.name) return container.name;
        
        const testId = container.getAttribute('data-testid') || container.getAttribute('data-cy');
        if (testId) return testId;
        
        const label = container.getAttribute('aria-label');
        if (label) return label;
        
        // Filter out obvious React/MUI/Radix/Ember dynamic hashes from ID priority
        if (container.id && !/^(:?r[0-9a-zA-Z]*:?|mui-\d+|ember\d+|react-\d+)$/.test(container.id)) {
            return container.id;
        }
        
        const placeholder = container.getAttribute('placeholder');
        if (placeholder) return placeholder;
        
        // If the ID was dynamically blocked above, fall back to it here as a last resort before UI index
        if (container.id) return container.id;
        
        const index = Array.from(document.querySelectorAll('input, textarea, [contenteditable="true"], [role="textbox"]')).indexOf(container);
        return 'input_' + (index !== -1 ? index : 'gen_' + Math.floor(Math.random() * 10000));
    } catch (e) {
        return 'default';
    }
}

function isSameSessionOrEdit(oldText, newText, oldTimestamp, wasCleared) {
    // 1. Explicitly Cleared Action
    if (wasCleared) return false;
    
    if (!oldText || !newText) return false;
    
    // 2. Time Expired Breakpoint (If 2 hours have passed, force a backup to be safe)
    if (Date.now() - oldTimestamp > 2 * 60 * 60 * 1000) return false;
    
    // 3. Direct Continuity / Backspacing
    if (newText.startsWith(oldText) || oldText.startsWith(newText)) return true;
    
    // 4. Minor Typo Fixes in Short Texts
    // If they typed a short sentence (<40 chars) and just shifted a few letters
    if (oldText.length < 40 && Math.abs(oldText.length - newText.length) <= 5) return true;
    
    // Split into words for deeper analysis
    const oldWords = oldText.trim().split(/\s+/);
    const newWords = newText.trim().split(/\s+/);
    
    // 5. Jaccard Similarity Subject Change & Grammar Checker Rule
    if (oldWords.length > 3 && newWords.length > 3) {
        const oldSet = new Set(oldWords.map(w => w.toLowerCase()));
        const newSet = new Set(newWords.map(w => w.toLowerCase()));
        
        let overlap = 0;
        for (const w of newSet) {
            if (oldSet.has(w)) overlap++;
        }
        
        // Strict Jaccard Calculation: Intersection / Union
        const unionSize = new Set([...oldSet, ...newSet]).size;
        const similarity = overlap / unionSize;
        
        // If more than 70% of words completely vanished => New Subject Entry
        if (similarity < 0.3) return false;
        
        // GRAMMAR EXTENSION OVERRIDE:
        // If >= 60% of the core unique vocabulary remains identical (even if restructured),
        // it's a grammar prove or restructure. Overwrite intelligently.
        if (similarity >= 0.6) return true;
    }
    
    // 6. Prefix Checking (Are they writing normally but changed the middle?)
    const prefixCount = Math.min(3, oldWords.length, newWords.length);
    if (prefixCount > 0) {
        let matchCount = 0;
        for (let i = 0; i < prefixCount; i++) {
            if (oldWords[i].toLowerCase() === newWords[i].toLowerCase()) matchCount++;
        }
        if (matchCount >= 2 && prefixCount >= 2) return true;
        if (prefixCount === 1 && matchCount === 1) return true;
    }
    
    // 7. Suffix Checking (Are they fixing a typo at the beginning of the sentence?)
    // "Hello, how are you?" -> "Hi, how are you?" -> Prefix fails, but Suffix matches!
    const suffixCount = Math.min(3, oldWords.length, newWords.length);
    if (suffixCount >= 2) {
        let matchCount = 0;
        for (let i = 1; i <= suffixCount; i++) {
            if (oldWords[oldWords.length - i].toLowerCase() === newWords[newWords.length - i].toLowerCase()) matchCount++;
        }
        if (matchCount >= 2) return true;
    }
    
    return false;
}

function saveTypedText(text, container, wasCleared = false) {
    try {
        const host = getEffectiveHost();
        const path = getEffectivePath();
        const storageKey = 'mtr_' + host;
        
        chrome.storage.local.get([storageKey, 'mtr_settings'], (result) => {
            const settings = result['mtr_settings'];
            if (settings) {
                if (settings.enabled === false) return;
                const domain = host.replace(/^www\./, '');
                if (settings.blacklist && settings.blacklist.includes(domain)) return;
            }

            let history = result[storageKey] || [];
            const inputId = getContainerIdentifier(container);
            const existingIndex = history.findIndex(h => h.path === path && h.inputId === inputId);
            
            if (existingIndex !== -1) {
                const oldItem = history[existingIndex];
                if (isSameSessionOrEdit(oldItem.text, text, oldItem.timestamp, wasCleared)) {
                    if (oldItem.text !== text) {
                        oldItem.text = text;
                        oldItem.timestamp = Date.now();
                        const updated = history.splice(existingIndex, 1)[0];
                        history.unshift(updated);
                    }
                } else {
                    history.unshift({ text: text, domain: host, path: path, inputId: inputId, timestamp: Date.now() });
                }
            } else {
                history.unshift({ text: text, domain: host, path: path, inputId: inputId, timestamp: Date.now() });
            }
            
            const limit = settings && settings.historyLimit ? settings.historyLimit : 10;
            
            // STRICT ENFORCEMENT: Only truncate older history for this specific input field
            // Do NOT truncate the entire website's history array
            let fieldItems = history.filter(h => h.path === path && h.inputId === inputId);
            while (fieldItems.length > limit) {
                const oldestItem = fieldItems.pop(); // Older items are at the end of the array
                const oldestIndex = history.indexOf(oldestItem);
                if (oldestIndex !== -1) {
                    history.splice(oldestIndex, 1);
                }
            }
            
            chrome.storage.local.set({ [storageKey]: history });
        });
    } catch (err) { console.error('MTR Error:', err); }
}

function checkAndShowIcon(container) {
    const host = getEffectiveHost();
    const path = getEffectivePath();
    const storageKey = 'mtr_' + host;
    
    chrome.storage.local.get([storageKey, 'mtr_settings'], (result) => {
        const settings = result['mtr_settings'];
        if (settings) {
            if (settings.enabled === false) return;
            const domain = host.replace(/^www\./, '');
            if (settings.blacklist && settings.blacklist.includes(domain)) return;
        }

        const history = result[storageKey] || [];
        const inputId = getContainerIdentifier(container);
        
        // ONLY show entries that belong to this EXACT input field!
        // Never cross-contaminate recoveries from other forms on the same page.
        const fieldHistory = history.filter(h => h.path === path && h.inputId === inputId);
        
        if (fieldHistory.length > 0) {
            showFloatingIcon(container, fieldHistory);
        }
    });
}

function showFloatingIcon(target, history) {
    removeRecoveryUI();
    const rect = target.getBoundingClientRect();
    
    const iconSize = 26;
    
    currentIcon = document.createElement('div');
    currentIcon.style.cssText = `
        position: absolute !important; 
        width: ${iconSize}px !important; 
        height: ${iconSize}px !important; 
        background: #FFFFFF !important; 
        border: 1px solid #E2E8F0 !important;
        border-radius: 50% !important; 
        cursor: pointer !important; 
        z-index: 2147483646 !important;
        box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        opacity: 0.85 !important;
        transform: scale(0.65) !important;
        transform-origin: center !important;
        transition: opacity 0.2s ease, transform 0.2s ease, top 0.1s ease, left 0.1s ease !important;
    `;

    const img = document.createElement('img');
    img.src = chrome.runtime.getURL("icon.png");
    img.style.cssText = "width: 16px !important; height: 16px !important; object-fit: contain !important; transition: opacity 0.2s ease !important;";
    
    currentIcon.appendChild(img);

    const updatePosition = () => {
        if (!currentIcon || !target) return;
        const currentRect = target.getBoundingClientRect();
        
        let iconTop;
        if (currentRect.height > 60) {
            // Pin closely to the bottom mathematically
            iconTop = window.scrollY + currentRect.bottom - iconSize - 6;
        } else {
            // Standard single-line input: Center vertically
            iconTop = window.scrollY + currentRect.top + (currentRect.height - iconSize) / 2;
        }
        
        // Sit explicitly beside Quillbot seamlessly
        let iconLeft = window.scrollX + currentRect.right - iconSize - 16;
        
        if (currentRect.width < iconSize + 50) {
            iconLeft = window.scrollX + currentRect.left + (currentRect.width - iconSize) / 2;
        }
        
        currentIcon.style.top = `${iconTop}px`;
        currentIcon.style.left = `${iconLeft}px`;
    };

    updatePosition();
    
    currentIconObserver = new ResizeObserver(() => updatePosition());
    currentIconObserver.observe(target);

    currentIcon.onmouseover = () => {
        currentIcon.style.opacity = '1';
        currentIcon.style.transform = 'scale(1)';
    };
    
    currentIcon.onmouseout = () => {
        if (!currentPopup) {
            currentIcon.style.opacity = '0.85';
            currentIcon.style.transform = 'scale(0.65)';
        }
    };

    currentIcon.onclick = (e) => {
        e.stopPropagation();
        
        try {
            const host = getEffectiveHost();
            const path = getEffectivePath();
            const storageKey = 'mtr_' + host;
            
            chrome.storage.local.get([storageKey], (result) => {
                const freshHistory = result[storageKey] || [];
                const inputId = getContainerIdentifier(target);
                const fieldHistory = freshHistory.filter(h => h.path === path && h.inputId === inputId);
                showRecoveryPopup(target, fieldHistory, rect);
            });
        } catch (err) {
            if (err.message && err.message.includes('Extension context invalidated')) return;
            console.error('MTR Error:', err);
        }
    };

    document.body.appendChild(currentIcon);
}

function showRecoveryPopup(target, history, rect) {
    let iconRect = currentIcon ? currentIcon.getBoundingClientRect() : rect;
    
    if (currentPopup) currentPopup.remove();
    if (currentIcon) currentIcon.style.display = 'none';

    const popupWidth = 280;
    
    // Boundary Detection for Screen X axis (Anchoring firmly to the Floating Icon's right flank)
    let leftPos = window.scrollX + iconRect.right - popupWidth;
    if (leftPos < window.scrollX + 10) leftPos = window.scrollX + 10;
    if (leftPos + popupWidth > window.innerWidth + window.scrollX - 20) {
        leftPos = window.innerWidth + window.scrollX - popupWidth - 20;
    }

    currentPopup = document.createElement('div');
    currentPopup.style.cssText = `
        position: absolute !important; left: ${leftPos}px !important; opacity: 0 !important;
        width: ${popupWidth}px !important; max-height: 240px !important; overflow-y: auto !important;
        background: #F8FAFC !important; border: 1px solid #E2E8F0 !important; border-radius: 8px !important;
        box-shadow: 0 10px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1) !important; z-index: 2147483647 !important;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important; padding: 10px !important;
        transition: opacity 0.1s ease-in !important;
    `;

    history.forEach(item => {
        const entry = document.createElement('div');
        const timeStr = new Date(item.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
        const dateStr = new Date(item.timestamp).toLocaleDateString([], {month: 'short', day: 'numeric'});
        
        entry.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                <span style="font-size: 10px; font-weight: 700; color: #2563EB; text-transform: uppercase;">Mitraphix Recovery</span>
                <span style="font-size: 10px; color: #64748B; font-weight: 500;">${dateStr}, ${timeStr}</span>
            </div>
            <div style="font-size: 12px; color: #1E293B; line-height: 1.4; white-space: pre-wrap; word-break: break-word;">
                ${item.text.replace(/</g, "&lt;").replace(/>/g, "&gt;")}
            </div>
        `;
        
        entry.style.cssText = `
            background: #FFFFFF !important; border: 1px solid #E2E8F0 !important; border-radius: 6px !important;
            padding: 10px !important; margin-bottom: 8px !important; cursor: pointer !important;
            transition: all 0.2s ease !important; box-shadow: 0 1px 2px rgba(0,0,0,0.02) !important;
        `;
        
        entry.onmouseover = () => {
            entry.style.borderColor = '#CBD5E1';
            entry.style.transform = 'translateY(-1px)';
            entry.style.boxShadow = '0 4px 8px -2px rgba(0,0,0,0.05)';
        };
        entry.onmouseout = () => {
            entry.style.borderColor = '#E2E8F0';
            entry.style.transform = 'none';
            entry.style.boxShadow = '0 1px 2px rgba(0,0,0,0.02)';
        };

        entry.addEventListener('click', () => {
            target.focus();
            if (target.isContentEditable || target.getAttribute('role') === 'textbox') {
                const success = document.execCommand('insertText', false, item.text);
                if (!success) {
                    target.innerText = item.text;
                }
            } else {
                target.value = item.text;
            }
            
            target.dispatchEvent(new Event('input', { bubbles: true }));
            target.dispatchEvent(new Event('change', { bubbles: true }));
            removeRecoveryUI();
        });

        currentPopup.appendChild(entry);
    });

    document.body.appendChild(currentPopup);
    
    // Mathematical Vertical Bounds Calculation relative to EXACT rendered height
    const popupHeight = currentPopup.offsetHeight;
    let finalTopPos;
    
    // If there is plenty of space below, OR if the space below is still technically larger than space above
    if (window.innerHeight - iconRect.bottom >= popupHeight + 10 || window.innerHeight - iconRect.bottom > iconRect.top) {
        finalTopPos = window.scrollY + iconRect.bottom + 8; // Draw securely below
    } else {
        finalTopPos = window.scrollY + iconRect.top - popupHeight - 8; // Draw securely above
    }
    
    currentPopup.style.top = `${finalTopPos}px`;
    currentPopup.style.opacity = '1';
}

function removeRecoveryUI() {
    if (currentIconObserver) {
        currentIconObserver.disconnect();
        currentIconObserver = null;
    }
    if (currentIcon) { currentIcon.remove(); currentIcon = null; }
    if (currentPopup) { currentPopup.remove(); currentPopup = null; }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'restore-last' && activeInput) {
        try {
            const host = getEffectiveHost();
            const path = getEffectivePath();
            const storageKey = 'mtr_' + host;
            
            chrome.storage.local.get([storageKey], (result) => {
                const history = result[storageKey] || [];
                const inputId = getContainerIdentifier(activeInput);
                const entry = history.find(h => h.path === path && h.inputId === inputId);
                
                if (entry) {
                    activeInput.focus();
                    if (activeInput.isContentEditable || activeInput.getAttribute('role') === 'textbox') {
                        const success = document.execCommand('insertText', false, entry.text);
                        if (!success) activeInput.innerText = entry.text;
                    } else {
                        activeInput.value = entry.text;
                    }
                    
                    activeInput.dispatchEvent(new Event('input', { bubbles: true }));
                    activeInput.dispatchEvent(new Event('change', { bubbles: true }));
                    removeRecoveryUI();
                }
            });
        } catch (err) { console.error('MTR Error during restore:', err); }
    }
});

// Force flush immediately on tab close or page exit
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && activeInput && typingTimer) {
        try {
            clearTimeout(typingTimer);
            const textValue = activeInput.isContentEditable || activeInput.getAttribute('role') === 'textbox' 
                ? (activeInput.innerText || activeInput.textContent) 
                : activeInput.value;
            const text = textValue ? textValue.toString().trim() : '';
            if (text.length >= 3) {
                const wasCleared = activeInput.dataset.mtrCleared === 'true';
                activeInput.dataset.mtrCleared = 'false';
                saveTypedText(text, activeInput, wasCleared);
            }
        } catch (err) {}
    }
});