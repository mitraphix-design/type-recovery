let typingTimer;
let doneTypingInterval = 1000;
let currentIcon = null;
let currentPopup = null;
let activeInput = null;
let currentIconObserver = null;
let positionLoopId = null;
const _mtrObservedRoots = new WeakSet();
const _mtrBoundRefs = [];
const _mtrObservedRootRefs = [];
let _mtrUiContainer = null;
let _mtrShadowRoot = null;

// Tab-unique session identification to isolate multi-tab edits (Issue 26)
let _mtrSessionId = 'sess_default';
let _mtrTabHost = null;
let _mtrTabPath = null;
let _mtrUrlResolved = false;

let _mtrUrlResolveCallback = null;
const _mtrUrlReady = new Promise(resolve => {
    _mtrUrlResolveCallback = resolve;
});

function fallbackTabInfo() {
    _mtrTabHost = window.location.hostname;
    _mtrTabPath = window.location.pathname;
    try {
        let fallbackSessId = sessionStorage.getItem('mtr_session_id');
        if (!fallbackSessId) {
            fallbackSessId = 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
            sessionStorage.setItem('mtr_session_id', fallbackSessId);
        }
        _mtrSessionId = fallbackSessId;
    } catch (_) {
        _mtrSessionId = 'sess_default';
    }
    _mtrUrlResolved = true;
    _mtrUrlResolveCallback();
}

// Context invalidation prevention variables and functions
let _mtrCleanedUp = false;
let _mtrScanInterval = null;
let _mtrActiveElementInterval = null;
let _mtrGlobalObserver = null;
const _mtrShadowInnerObservers = [];

function isContextValid() {
    try {
        if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id || !chrome.storage || !chrome.storage.local) {
            cleanupAllMtr();
            return false;
        }
        return true;
    } catch (_) {
        cleanupAllMtr();
        return false;
    }
}

function isContextError(err) {
    if (!err) return false;
    const msg = (err.message || String(err)).toLowerCase();
    return msg.includes('context invalidated') || 
           msg.includes('context_invalidated') || 
           msg.includes('extension context') || 
           msg.includes('reading \'local\'') || 
           msg.includes('reading \'runtime\'') || 
           msg.includes('reading \'storage\'') ||
           msg.includes('cannot read properties of undefined');
}

function cleanupAllMtr() {
    if (_mtrCleanedUp) return;
    _mtrCleanedUp = true;
    
    // Clear all intervals safely
    if (_mtrScanInterval) clearInterval(_mtrScanInterval);
    if (_mtrActiveElementInterval) clearInterval(_mtrActiveElementInterval);
    if (typingTimer) {
        clearTimeout(typingTimer);
        typingTimer = null;
    }
    
    // Disconnect MutationObservers safely
    try {
        if (_mtrGlobalObserver) _mtrGlobalObserver.disconnect();
    } catch (_) {}
    for (const obs of _mtrShadowInnerObservers) {
        try {
            obs.disconnect();
        } catch (_) {}
    }
    _mtrShadowInnerObservers.length = 0;

    // Clean up bound input element listeners
    for (const ref of _mtrBoundRefs) {
        const el = ref.deref();
        if (el) {
            try {
                el.removeEventListener('focus', handleBoundFocus, true);
                el.removeEventListener('input', handleBoundInput, true);
            } catch (_) {}
        }
    }
    _mtrBoundRefs.length = 0;

    // Clean up observed shadow root listeners
    for (const ref of _mtrObservedRootRefs) {
        const sr = ref.deref();
        if (sr) {
            try {
                 sr.removeEventListener('input', handleMtrInput, true);
                 sr.removeEventListener('focusin', handleMtrFocusin, true);
                 sr.removeEventListener('focusout', handleMtrFocusout, true);
                 sr.removeEventListener('click', handleMtrClick, true);
            } catch (_) {}
        }
    }
    _mtrObservedRootRefs.length = 0;
    
    // Remove injected UI elements
    removeRecoveryUI();
    if (_mtrUiContainer) {
        try { _mtrUiContainer.remove(); } catch (_) {}
        _mtrUiContainer = null;
        _mtrShadowRoot = null;
    }
    
    // Remove global event listeners
    try {
        document.removeEventListener('input', handleMtrInput, true);
        document.removeEventListener('focusin', handleMtrFocusin, true);
        document.removeEventListener('focusout', handleMtrFocusout, true);
        document.removeEventListener('click', handleMtrClick, true);
        window.removeEventListener('scroll', handleMtrScroll, true);
        window.removeEventListener('resize', handleMtrResize, true);
        document.removeEventListener('keydown', handleMtrKeydown, true);
        document.removeEventListener('visibilitychange', handleMtrVisibilityChange);
        window.removeEventListener('blur', handleMtrWindowBlur);
        document.removeEventListener('submit', handleMtrSubmit, true);
        document.removeEventListener('reset', handleMtrReset, true);
        window.removeEventListener('beforeunload', handleMtrBeforeUnload);
        chrome.runtime.onMessage.removeListener(handleMtrMessage);
        chrome.storage.onChanged.removeListener(handleMtrStorageChange);
    } catch (_) {}
}

/**
 * Request real tab URL and unique tab ID from the background script.
 * Resolves the global _mtrUrlReady promise to prevent startup race conditions.
 */
try {
    if (isContextValid()) {
        chrome.runtime.sendMessage({ action: 'get-tab-info' }, (response) => {
            if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
                fallbackTabInfo();
                return;
            }
            if (response) {
                if (response.tabId) {
                    _mtrSessionId = String(response.tabId);
                } else {
                    try {
                        let fallbackSessId = sessionStorage.getItem('mtr_session_id');
                        if (!fallbackSessId) {
                            fallbackSessId = 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
                            sessionStorage.setItem('mtr_session_id', fallbackSessId);
                        }
                        _mtrSessionId = fallbackSessId;
                    } catch (_) {
                        _mtrSessionId = 'sess_default';
                    }
                }
                
                // If we are inside an iframe, use the top-level URL from background
                // Otherwise, use window.location directly
                const targetUrl = (window !== window.top && response.url) ? response.url : window.location.href;
                try {
                    const parsed = new URL(targetUrl);
                    _mtrTabHost = parsed.hostname;
                    _mtrTabPath = parsed.pathname;
                } catch (_) {
                    _mtrTabHost = window.location.hostname;
                    _mtrTabPath = window.location.pathname;
                }
            } else {
                fallbackTabInfo();
            }
            _mtrUrlResolved = true;
            _mtrUrlResolveCallback();
        });
    } else {
        fallbackTabInfo();
    }
} catch (_) {
    fallbackTabInfo();
}

let _mtrSettings = null;
let _mtrSettingsResolveCallback = null;
const _mtrSettingsReady = new Promise(resolve => {
    _mtrSettingsResolveCallback = resolve;
});

function getMtrShadowRoot(el) {
    if (!el) return null;
    if (typeof chrome !== 'undefined' && chrome.dom && chrome.dom.openOrClosedShadowRoot) {
        try {
            return chrome.dom.openOrClosedShadowRoot(el);
        } catch (_) {}
    }
    return el.shadowRoot;
}

function getActiveElementRecursive() {
    let el = document.activeElement;
    while (el) {
        const shadow = getMtrShadowRoot(el);
        if (shadow && shadow.activeElement) {
            el = shadow.activeElement;
        } else {
            break;
        }
    }
    return el;
}

const DEFAULT_SETTINGS = {
    enabled: true,
    clipboard: false,
    shortcut: true,
    cleanupDays: 7,
    historyLimit: 10,
    debounce: 1000,
    syncEnabled: false,
    blacklist: ['paypal.com', 'stripe.com', '1password.com', 'bitwarden.com']
};

// Load settings on startup and handle dynamic settings changes
try {
    if (isContextValid()) {
        chrome.storage.local.get(['mtr_settings'], (result) => {
            if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
                _mtrSettingsResolveCallback();
                return;
            }
            if (result && result.mtr_settings) {
                _mtrSettings = result.mtr_settings;
                if (_mtrSettings.debounce) {
                    doneTypingInterval = _mtrSettings.debounce;
                }
            } else {
                _mtrSettings = DEFAULT_SETTINGS;
            }
            _mtrSettingsResolveCallback();
        });
        chrome.storage.onChanged.addListener(handleMtrStorageChange);
    } else {
        _mtrSettingsResolveCallback();
    }
} catch (_) {
    _mtrSettingsResolveCallback();
}

function handleMtrStorageChange(changes, namespace) {
    if (!isContextValid()) return;
    
    // 1. Settings changes
    if (changes.mtr_settings && changes.mtr_settings.newValue) {
        const oldBlocked = isExtensionBlocked();
        _mtrSettings = changes.mtr_settings.newValue;
        const newBlocked = isExtensionBlocked();
        
        if (_mtrSettings.debounce) {
            doneTypingInterval = _mtrSettings.debounce;
        }
        if (_mtrSettings.enabled === false) {
            removeRecoveryUI();
        }
        
        // If settings changed from blocked to unblocked, trigger a tree scan
        if (oldBlocked && !newBlocked) {
            scanTree(document.body);
            startScanInterval();
        } else if (!oldBlocked && newBlocked) {
            removeRecoveryUI();
        }
    }

    // 2. Active host history changes (e.g. from popup or settings wipe/delete)
    if (_mtrUrlResolved) {
        const host = getEffectiveHost();
        const storageKey = 'mtr_' + host;
        if (changes[storageKey]) {
            const newHistory = changes[storageKey].newValue || [];
            if (activeInput && activeInput.isConnected) {
                const path = getEffectivePath();
                const inputId = getContainerIdentifier(activeInput);
                const fieldHistory = newHistory.filter(h => h && h.path === path && h.inputId === inputId && h.sessionId === _mtrSessionId);
                
                if (currentIcon && currentIcon._mtrTarget === activeInput) {
                    currentIcon._mtrHistory = fieldHistory;
                }
                
                if (!currentPopup) {
                    showFloatingIcon(activeInput, fieldHistory);
                } else {
                    const rect = activeInput.getBoundingClientRect();
                    showRecoveryPopup(activeInput, fieldHistory, rect);
                }
            } else {
                removeRecoveryUI();
            }
        }
    }
}

function getEffectiveHost() {
    // Use cached tab URL if available (most reliable for iframes)
    if (window !== window.top && _mtrTabHost) return _mtrTabHost;
    return window.location.hostname;
}

function getEffectivePath() {
    let path = window.location.pathname;
    // Use cached tab URL path if available (most reliable for iframes)
    if (window !== window.top && _mtrTabPath) {
        path = _mtrTabPath;
    }
    // Append the tab ID (sessionId) to the path to isolate tab data and show it in the dashboard (Issue 26)
    if (_mtrSessionId && _mtrSessionId !== 'sess_default') {
        path = path.endsWith('/') ? path + _mtrSessionId : path + '/' + _mtrSessionId;
    }
    return path;
}


/**
 * Get the deepest actual target from a DOM event.
 * For Shadow DOM events, composedPath()[0] returns the real element
 * inside the shadow root rather than the re-targeted host element.
 */
function getDeepTarget(e) {
    try {
        const path = e.composedPath && e.composedPath();
        let target = (path && path.length > 0) ? path[0] : e.target;
        if (target && getMtrShadowRoot(target)) {
            const active = getActiveElementRecursive();
            if (active && target.contains(active)) {
                return active;
            }
            if (activeInput && target.contains(activeInput)) {
                return activeInput;
            }
        }
        return target;
    } catch (_) {
        return e.target;
    }
}

function handleMtrInput(e) {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    try {
        const container = getEditingContainer(getDeepTarget(e));
        if (container) {
            clearTimeout(typingTimer);
            typingTimer = null;
            
            const textValue = container.isContentEditable || container.getAttribute('role') === 'textbox' 
                ? (container.innerText || container.textContent) 
                : container.value;
            const text = textValue ? textValue.toString().replace(/[\u200B-\u200D\uFEFF]/g, '').trim() : '';
            
            if (text.length === 0) {
                if (currentIcon && typeof currentIcon._mtrSetTypingState === 'function') {
                    currentIcon._mtrSetTypingState(false);
                }
                container.dataset.mtrCleared = 'true';
                if (currentIcon && typeof currentIcon._mtrUpdatePosition === 'function') {
                    currentIcon._mtrUpdatePosition();
                }
            } else {
                if (currentIcon && typeof currentIcon._mtrSetTypingState === 'function') {
                    currentIcon._mtrSetTypingState(true);
                }
                typingTimer = setTimeout(() => {
                    if (!isContextValid()) return;
                    typingTimer = null;
                    if (currentIcon && typeof currentIcon._mtrSetTypingState === 'function') {
                        currentIcon._mtrSetTypingState(false);
                    }
                    
                    if (text.length >= 3) {
                        const wasCleared = container.dataset.mtrCleared === 'true';
                        container.dataset.mtrCleared = 'false';
                        saveTypedText(text, container, wasCleared);
                    }
                }, doneTypingInterval);
            }
        }
    } catch (err) { 
        if (isContextError(err)) {
            cleanupAllMtr();
            return;
        }
        console.error('MTR Error:', err); 
    }
}
document.addEventListener('input', handleMtrInput, true);

function handleMtrFocusin(e) {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    try {
        const container = getEditingContainer(getDeepTarget(e));
        if (container) {
            activeInput = container;
            checkAndShowIcon(container);
        }
    } catch (err) { 
        if (isContextError(err)) {
            cleanupAllMtr();
            return;
        }
        console.error('MTR Error:', err); 
    }
}
document.addEventListener('focusin', handleMtrFocusin, true);

function handleMtrFocusout(e) {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    try {
        const container = getEditingContainer(getDeepTarget(e));
        if (container) {
            triggerImmediateSave(container);
        }
    } catch (err) {
        if (isContextError(err)) {
            cleanupAllMtr();
            return;
        }
    }
}
document.addEventListener('focusout', handleMtrFocusout, true);

function handleMtrClick(e) {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    try {
        const deepTarget = getDeepTarget(e);
        if (currentPopup && !currentPopup.contains(deepTarget) && deepTarget !== currentIcon && !currentIcon?.contains(deepTarget)) {
            currentPopup.remove();
            currentPopup = null;
            if (currentIcon) {
                currentIcon.style.display = 'flex';
                if (typeof currentIcon._mtrUpdatePosition === 'function') {
                    currentIcon._mtrUpdatePosition();
                }
            }
        }
        
        const container = getEditingContainer(deepTarget);
        if (container && deepTarget !== currentIcon && (!currentPopup || !currentPopup.contains(deepTarget))) {
            activeInput = container;
            checkAndShowIcon(container);
        } else if (!container && deepTarget !== currentIcon && (!currentPopup || !currentPopup.contains(deepTarget))) {
            if (currentPopup) {
                currentPopup.remove();
                currentPopup = null;
                if (currentIcon) {
                    currentIcon.style.display = 'flex';
                    if (typeof currentIcon._mtrUpdatePosition === 'function') {
                        currentIcon._mtrUpdatePosition();
                    }
                }
            }
        }
    } catch (err) { 
        if (isContextError(err)) {
            cleanupAllMtr();
            return;
        }
        console.error('MTR Error:', err); 
    }
}
document.addEventListener('click', handleMtrClick, true);

let scrollTick = false;
function handleMtrScroll(e) {
    if (!isContextValid()) return;
    if (currentPopup && (e.target === currentPopup || currentPopup.contains(e.target))) return;
    
    if (!scrollTick) {
        scrollTick = true;
        requestAnimationFrame(() => {
            scrollTick = false;
            if (!isContextValid()) return;
            if (activeInput) {
                if (currentIcon && typeof currentIcon._mtrUpdatePosition === 'function') {
                    currentIcon._mtrUpdatePosition();
                }
                if (currentPopup && typeof currentPopup._mtrUpdatePosition === 'function') {
                    currentPopup._mtrUpdatePosition();
                }
            }
        });
    }
}

function handleMtrResize() {
    if (!isContextValid()) return;
    removeRecoveryUI();
}

window.addEventListener('scroll', handleMtrScroll, true);
window.addEventListener('resize', handleMtrResize, true);

/**
 * Universal deep active element detection.
 * document.activeElement pierces into shadow DOM boundaries (even closed ones)
 * by chaining through .shadowRoot.activeElement. This is the most reliable way
 * to find the actual focused input regardless of shadow DOM mode.
 */
function getDeepActiveElement() {
    try {
        let el = document.activeElement;
        // Chase through open and closed shadow roots
        while (el && getMtrShadowRoot(el) && getMtrShadowRoot(el).activeElement) {
            el = getMtrShadowRoot(el).activeElement;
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
function handleMtrKeydown(e) {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    try {
        // Intercept Enter key to save text immediately before page submits or clears the text (Issue 23)
        if (e.key === 'Enter') {
            const deepEl = getDeepActiveElement();
            const container = getEditingContainer(deepEl) || deepEl;
            if (container && isEditableElement(container)) {
                if (!e.shiftKey) {
                    triggerImmediateSave(container);
                }
            }
        }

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
            typingTimer = null;
            
            const textValue = container.isContentEditable || container.getAttribute('role') === 'textbox'
                ? (container.innerText || container.textContent)
                : container.value;
            const text = textValue ? textValue.toString().replace(/[\u200B-\u200D\uFEFF]/g, '').trim() : '';
            
            if (text.length === 0) {
                if (currentIcon && typeof currentIcon._mtrSetTypingState === 'function') {
                    currentIcon._mtrSetTypingState(false);
                }
                container.dataset.mtrCleared = 'true';
                if (currentIcon && typeof currentIcon._mtrUpdatePosition === 'function') {
                    currentIcon._mtrUpdatePosition();
                }
            } else {
                if (currentIcon && typeof currentIcon._mtrSetTypingState === 'function') {
                    currentIcon._mtrSetTypingState(true);
                }
                typingTimer = setTimeout(() => {
                    if (!isContextValid()) return;
                    typingTimer = null;
                    if (currentIcon && typeof currentIcon._mtrSetTypingState === 'function') {
                        currentIcon._mtrSetTypingState(false);
                    }
                    if (text.length >= 3) {
                        const wasCleared = container.dataset.mtrCleared === 'true';
                        container.dataset.mtrCleared = 'false';
                        saveTypedText(text, container, wasCleared);
                    }
                }, doneTypingInterval);
            }
        }
    } catch (err) {
        if (isContextError(err)) {
            cleanupAllMtr();
            return;
        }
    }
}
document.addEventListener('keydown', handleMtrKeydown, true);

// Also detect focus on deep shadow DOM elements via periodic activeElement check
let _mtrLastActiveEl = null;
let _mtrLastUrl = window.location.href;
let _mtrLastCleanTime = Date.now();
_mtrActiveElementInterval = setInterval(() => {
    if (!isContextValid()) return;
    try {
        // Run periodic WeakRef cleanup every 30 seconds to prevent tracking array memory leaks
        if (Date.now() - _mtrLastCleanTime > 30000) {
            _mtrLastCleanTime = Date.now();
            cleanDeadRefs();
        }

        // Detect SPA route URL changes and restart scanner
        if (window.location.href !== _mtrLastUrl) {
            _mtrLastUrl = window.location.href;
            _mtrGlobalScanCount = 0;
            startScanInterval();
        }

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

const _mtrBoundElements = new WeakSet();
const EDITABLE_SELECTOR = [
    'textarea',
    'input:not([type=hidden]):not([type=password]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]):not([type=submit]):not([type=reset]):not([type=button]):not([type=image]):not([type=range])',
    '[contenteditable]',
    '[contenteditable="true"]',
    '[contenteditable="plaintext-only"]',
    '[role="textbox"]'
].join(', ');

function handleBoundFocus(e) {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    try {
        const el = e.currentTarget || e.target;
        const container = getEditingContainer(el) || el;
        activeInput = container;
        checkAndShowIcon(container);
    } catch (_) {}
}

function handleBoundInput(e) {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    try {
        const el = e.currentTarget || e.target;
        const container = getEditingContainer(el) || el;
        activeInput = container;
        clearTimeout(typingTimer);
        typingTimer = null;
        
        const textValue = container.isContentEditable || (container.getAttribute && container.getAttribute('role') === 'textbox')
            ? (container.innerText || container.textContent)
            : container.value;
        const text = textValue ? textValue.toString().replace(/[\u200B-\u200D\uFEFF]/g, '').trim() : '';

        if (text.length === 0) {
            if (currentIcon && typeof currentIcon._mtrSetTypingState === 'function') {
                currentIcon._mtrSetTypingState(false);
            }
            container.dataset.mtrCleared = 'true';
            if (currentIcon && typeof currentIcon._mtrUpdatePosition === 'function') {
                currentIcon._mtrUpdatePosition();
            }
        } else {
            if (currentIcon && typeof currentIcon._mtrSetTypingState === 'function') {
                currentIcon._mtrSetTypingState(true);
            }
            typingTimer = setTimeout(() => {
                if (!isContextValid()) return;
                typingTimer = null;
                if (currentIcon && typeof currentIcon._mtrSetTypingState === 'function') {
                    currentIcon._mtrSetTypingState(false);
                }
                if (text.length >= 3) {
                    const wasCleared = container.dataset.mtrCleared === 'true';
                    container.dataset.mtrCleared = 'false';
                    saveTypedText(text, container, wasCleared);
                }
            }, doneTypingInterval);
        }
    } catch (_) {}
}

function bindEditableElement(el) {
    if (!el || _mtrBoundElements.has(el)) return;
    if (isSensitiveInput(el)) return;
    _mtrBoundElements.add(el);

    el.addEventListener('focus', handleBoundFocus, true);
    el.addEventListener('input', handleBoundInput, true);
    _mtrBoundRefs.push(new WeakRef(el));
}

function cleanDeadRefs() {
    for (let i = _mtrBoundRefs.length - 1; i >= 0; i--) {
        if (!_mtrBoundRefs[i].deref()) {
            _mtrBoundRefs.splice(i, 1);
        }
    }
    for (let i = _mtrObservedRootRefs.length - 1; i >= 0; i--) {
        if (!_mtrObservedRootRefs[i].deref()) {
            _mtrObservedRootRefs.splice(i, 1);
        }
    }
}

/**
 * Fast, TreeWalker-based DOM scanner that walks the tree and detects
 * editables and shadow root hosts in a single pass without sweeping using querySelectorAll('*').
 */
function scanTree(root) {
    if (!root) return;
    if (isExtensionBlocked()) return;
    
    if (root === document.body) {
        cleanDeadRefs();
    }
    
    // Check root itself
    if (root.nodeType === Node.ELEMENT_NODE) {
        if (isEditableElement(root)) {
            bindEditableElement(root);
        }
        const rootSR = getMtrShadowRoot(root);
        if (rootSR) {
            attachShadowListeners(rootSR);
        }
    } else if (root instanceof ShadowRoot) {
        if (root.host && root.host.nodeType === Node.ELEMENT_NODE) {
            if (isEditableElement(root.host)) {
                bindEditableElement(root.host);
            }
        }
    }
    
    try {
        const walker = document.createTreeWalker(
            root,
            NodeFilter.SHOW_ELEMENT,
            {
                acceptNode: function(node) {
                    if (isEditableElement(node) || getMtrShadowRoot(node)) {
                        return NodeFilter.FILTER_ACCEPT;
                    }
                    return NodeFilter.FILTER_SKIP;
                }
            },
            false
        );
        
        let currentNode = walker.nextNode();
        while (currentNode) {
            if (isEditableElement(currentNode)) {
                bindEditableElement(currentNode);
            }
            const nodeSR = getMtrShadowRoot(currentNode);
            if (nodeSR) {
                attachShadowListeners(nodeSR);
            }
            currentNode = walker.nextNode();
        }
    } catch (e) {
        // Fallback to querySelectorAll if TreeWalker fails
        try {
            if (root.querySelectorAll) {
                root.querySelectorAll(EDITABLE_SELECTOR).forEach(bindEditableElement);
                root.querySelectorAll('*').forEach(el => {
                    const elSR = getMtrShadowRoot(el);
                    if (elSR) attachShadowListeners(elSR);
                });
            }
        } catch (_) {}
    }
}

/**
 * Shadow DOM Support: Attach event listeners inside shadow roots
 * so we can detect inputs hidden by Web Components.
 */
function attachShadowListeners(shadowRoot) {
    if (!shadowRoot || _mtrObservedRoots.has(shadowRoot)) return;
    _mtrObservedRoots.add(shadowRoot);

    shadowRoot.addEventListener('input', handleMtrInput, true);
    shadowRoot.addEventListener('focusin', handleMtrFocusin, true);
    shadowRoot.addEventListener('focusout', handleMtrFocusout, true);
    shadowRoot.addEventListener('click', handleMtrClick, true);
    _mtrObservedRootRefs.push(new WeakRef(shadowRoot));

    // Recursively observe nested shadow roots
    const innerObserver = new MutationObserver((mutations) => {
        if (!isContextValid()) return;
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    scanTree(node);
                }
            }
        }
    });
    try {
        innerObserver.observe(shadowRoot, { childList: true, subtree: true });
        _mtrShadowInnerObservers.push(innerObserver);
    } catch (_) {}

    // Scan existing children of this shadow root
    scanTree(shadowRoot);
}

// Observe the entire document for new elements that may create shadow roots or editable elements (Issue 06)
_mtrGlobalObserver = new MutationObserver((mutations) => {
    if (!isContextValid()) return;
    for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
                scanTree(node);
            }
        }
    }
});
try {
    _mtrGlobalObserver.observe(document.documentElement, { childList: true, subtree: true });
} catch (_) {}

// Consolidate scan interval logic into a reusable helper
let _mtrGlobalScanCount = 0;
function startScanInterval() {
    if (_mtrScanInterval) clearInterval(_mtrScanInterval);
    _mtrScanInterval = setInterval(() => {
        if (!isContextValid()) return;
        scanTree(document.body);
        _mtrGlobalScanCount++;
        if (_mtrGlobalScanCount >= 10) {
            clearInterval(_mtrScanInterval);
            _mtrScanInterval = null;
        }
    }, 2000);
}

// Initial scan and start interval deferred until settings and url info are loaded
Promise.all([_mtrSettingsReady, _mtrUrlReady]).then(() => {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    scanTree(document.body);
    startScanInterval();
});


function isSensitiveInput(container) {
    if (!container) return false;
    
    // Explicit security block (covers types that natively hide text or aren't meant for typing recovery)
    const type = (container.getAttribute('type') || container.type || '').toLowerCase();
    const invalidTypes = ['password', 'hidden', 'checkbox', 'radio', 'file', 'color', 'submit', 'reset', 'button', 'image', 'range', 'date', 'datetime-local', 'month', 'time', 'week', 'number', 'tel'];
    if (invalidTypes.includes(type)) return true;

    // Block numeric or telephone input modes (often used for PINs, OTPs, card numbers)
    const inputmode = (container.getAttribute('inputmode') || '').toLowerCase();
    if (inputmode === 'numeric' || inputmode === 'tel') return true;

    // Advanced heuristics: Block PII based on autocomplete standard hints
    const autocomplete = (container.getAttribute('autocomplete') || '').toLowerCase();
    if (autocomplete && /(password|cc-|card|cvv|cvc|csc|ssn|bday|new-password|one-time-code)/.test(autocomplete)) return true;

    // Deep identification search: Target frameworks masking critical privacy fields as type="text"
    const keywordsRegex = /\b(password|pwd|ssn|socialsecurity|cvv|cvc|csc|cardnumber|creditcard|debitcard|securecode|passcode|secret|2fa|otp|token)\b/i;
    const id = (container.id || '').toLowerCase();
    const name = (container.name || '').toLowerCase();
    const label = (container.getAttribute('aria-label') || '').toLowerCase();
    const placeholder = (container.getAttribute('placeholder') || '').toLowerCase();
    const className = typeof container.className === 'string' ? container.className.toLowerCase() : '';
    
    const cleaned = `${id} ${name} ${label} ${placeholder} ${className}`;
    const spaceSeparated = cleaned.replace(/[\-_]/g, ' ');
    const merged = cleaned.replace(/[\-_]/g, '');
    const searchText = `${spaceSeparated} ${merged}`;
    
    if (keywordsRegex.test(searchText)) {
        return true;
    }
    
    const pinRegex = /\bpin\b|pincode|card-pin|cardpin|security-pin/i;
    if (pinRegex.test(id) || pinRegex.test(name) || pinRegex.test(label) || pinRegex.test(placeholder) || pinRegex.test(className)) {
        return true;
    }
    
    return false;
}

function isDomainBlacklisted(host, blacklist) {
    if (!blacklist || !Array.isArray(blacklist) || blacklist.length === 0) return false;
    const cleanHost = host.toLowerCase().replace(/^www\./, '');
    for (const item of blacklist) {
        let cleanItem = item.toLowerCase().trim();
        if (!cleanItem) continue;
        cleanItem = cleanItem.replace(/^(https?:\/\/)?(www\.)?(\*\.)?/, '').split('/')[0];
        if (!cleanItem) continue;
        if (cleanHost === cleanItem || cleanHost.endsWith('.' + cleanItem)) {
            return true;
        }
    }
    return false;
}

function isExtensionBlocked() {
    if (!_mtrSettings) return true;
    if (_mtrSettings.enabled === false) return true;
    const host = getEffectiveHost();
    if (isDomainBlacklisted(host, _mtrSettings.blacklist)) return true;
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

function getStableDOMPath(el) {
    if (!el || !el.tagName) return '';
    const path = [];
    let current = el;
    while (current && current.nodeType === Node.ELEMENT_NODE) {
        let siblingIndex = 0;
        let sibling = current.previousSibling;
        while (sibling) {
            if (sibling.nodeType === Node.ELEMENT_NODE && sibling.tagName === current.tagName) {
                siblingIndex++;
            }
            sibling = sibling.previousSibling;
        }
        const tagName = current.tagName.toLowerCase();
        path.unshift(`${tagName}[${siblingIndex}]`);
        // Move to parent or pierce shadow root host
        const parent = current.parentElement;
        if (!parent) {
            const rootNode = current.getRootNode();
            if (rootNode && rootNode instanceof ShadowRoot) {
                path.unshift('shadow-root');
                current = rootNode.host;
            } else {
                break;
            }
        } else {
            current = parent;
        }
    }
    return path.join('>');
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
        
        let index = -1;
        try {
            // First check standard selector matching the old baseline (including plaintext-only for Gemini)
            index = Array.from(document.querySelectorAll('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"]')).indexOf(container);
            if (index === -1) {
                index = Array.from(document.querySelectorAll('input, textarea, [contenteditable], [role="textbox"]'))
                    .filter(isEditableElement)
                    .indexOf(container);
            }
        } catch (_) {}
        
        if (index !== -1) {
            return 'input_' + index;
        }
        
        // If not found in document query (e.g. inside a shadow root), search within its root node (Issue 02)
        const root = container.getRootNode();
        if (root && root !== document) {
            try {
                const shadowIndex = Array.from(root.querySelectorAll('input, textarea, [contenteditable], [role="textbox"]'))
                    .filter(isEditableElement)
                    .indexOf(container);
                if (shadowIndex !== -1) {
                    const hostPath = root.host ? getStableDOMPath(root.host) : 'host';
                    return `shadow_${hostPath}_${shadowIndex}`;
                }
            } catch (_) {}
        }
        
        // Final fallback: deterministic stable DOM path to completely eliminate Math.random() (Issue 02)
        return 'path_' + getStableDOMPath(container);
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
    
    // Proactively protect against large deletions:
    // If they deleted more than 5 characters, never overwrite the longer history entry.
    if (oldText.length - newText.length > 5) return false;
    
    // 3. Direct Continuity / Backspacing
    if (newText.startsWith(oldText) || oldText.startsWith(newText)) return true;
    
    // 4. Minor Typo Fixes in Short Texts
    // If they typed a short sentence (<40 chars) and just shifted a few letters
    if (oldText.length < 40 && Math.abs(oldText.length - newText.length) <= 5) {
        // Add overlap check: at least 50% of unique characters must match to prevent unrelated words from overwriting the card
        const oldChars = Array.from(oldText.toLowerCase());
        const newChars = Array.from(newText.toLowerCase());
        const oldSet = new Set(oldChars);
        const newSet = new Set(newChars);
        let overlap = 0;
        for (const c of newSet) {
            if (oldSet.has(c)) overlap++;
        }
        const unionSize = new Set([...oldSet, ...newSet]).size;
        if (unionSize > 0 && (overlap / unionSize) >= 0.5) {
            return true;
        }
    }
    
    // Split into words for deeper analysis
    const oldWords = oldText.trim().split(/\s+/);
    const newWords = newText.trim().split(/\s+/);
    
    // Character-level Jaccard similarity fallback for space-less Asian languages (Issue 11)
    const isSpaceless = (oldWords.length <= 3 && oldText.length > 10) || (newWords.length <= 3 && newText.length > 10);
    if (isSpaceless) {
        const oldChars = Array.from(oldText.trim());
        const newChars = Array.from(newText.trim());
        
        if (oldChars.length > 5 && newChars.length > 5) {
            const oldSet = new Set(oldChars.map(c => c.toLowerCase()));
            const newSet = new Set(newChars.map(c => c.toLowerCase()));
            
            let overlap = 0;
            for (const c of newSet) {
                if (oldSet.has(c)) overlap++;
            }
            
            const unionSize = new Set([...oldSet, ...newSet]).size;
            const similarity = overlap / unionSize;
            
            if (similarity < 0.3) return false;
            if (similarity >= 0.6) return true;
            
            // Character-level Prefix Checking for spaceless languages (Issue 11)
            const prefixLen = Math.min(5, oldChars.length, newChars.length);
            if (prefixLen >= 3) {
                let matchCount = 0;
                for (let i = 0; i < prefixLen; i++) {
                    if (oldChars[i].toLowerCase() === newChars[i].toLowerCase()) matchCount++;
                }
                if (matchCount >= 3) return true;
            }
            
            // Character-level Suffix Checking for spaceless languages (Issue 11)
            const suffixLen = Math.min(5, oldChars.length, newChars.length);
            if (suffixLen >= 3) {
                let matchCount = 0;
                for (let i = 1; i <= suffixLen; i++) {
                    if (oldChars[oldChars.length - i].toLowerCase() === newChars[newChars.length - i].toLowerCase()) matchCount++;
                }
                if (matchCount >= 3) return true;
            }
        }
    }
    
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
        _mtrUrlReady.then(() => {
            if (!isContextValid()) return;
            const host = getEffectiveHost();
            const path = getEffectivePath();
            const storageKey = 'mtr_' + host;
            
            chrome.storage.local.get([storageKey, 'mtr_settings'], (result) => {
                if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
                    return;
                }
                if (!result) return;
                const settings = result['mtr_settings'];
                if (settings) {
                    if (settings.enabled === false) return;
                    if (isDomainBlacklisted(host, settings.blacklist)) return;
                }

                let history = result[storageKey] || [];
                const inputId = getContainerIdentifier(container);
                
                // Check if the exact same text already exists for this input field in the current session
                const duplicateIndex = history.findIndex(h => h && h.path === path && h.inputId === inputId && h.text === text && h.sessionId === _mtrSessionId);
                const existingIndex = history.findIndex(h => h && h.path === path && h.inputId === inputId && h.sessionId === _mtrSessionId);
                
                if (duplicateIndex !== -1) {
                    // Update and move to top
                    const dup = history.splice(duplicateIndex, 1)[0];
                    dup.timestamp = Date.now();
                    dup.sessionId = _mtrSessionId;
                    history.unshift(dup);
                } else if (existingIndex !== -1) {
                    const oldItem = history[existingIndex];
                    if (isSameSessionOrEdit(oldItem.text, text, oldItem.timestamp, wasCleared)) {
                        if (oldItem.text !== text) {
                            oldItem.text = text;
                            oldItem.timestamp = Date.now();
                            oldItem.sessionId = _mtrSessionId;
                            const updated = history.splice(existingIndex, 1)[0];
                            history.unshift(updated);
                        }
                    } else {
                        history.unshift({ text: text, domain: host, path: path, inputId: inputId, timestamp: Date.now(), sessionId: _mtrSessionId });
                    }
                } else {
                    history.unshift({ text: text, domain: host, path: path, inputId: inputId, timestamp: Date.now(), sessionId: _mtrSessionId });
                }
                
                const limit = settings && settings.historyLimit ? settings.historyLimit : 10;
                
                // STRICT ENFORCEMENT: Only truncate older history for this specific input field
                // Do NOT truncate the entire website's history array
                let fieldItems = history.filter(h => h && h.path === path && h.inputId === inputId);
                while (fieldItems.length > limit) {
                    const oldestItem = fieldItems.pop(); // Older items are at the end of the array
                    const oldestIndex = history.indexOf(oldestItem);
                    if (oldestIndex !== -1) {
                        history.splice(oldestIndex, 1);
                    }
                }

                // Global host-level history limit to prevent dynamic ID storage bloat
                const MAX_HOST_ENTRIES = 100;
                if (history.length > MAX_HOST_ENTRIES) {
                    history.splice(MAX_HOST_ENTRIES);
                }
                
                chrome.storage.local.set({ [storageKey]: history }, () => {
                    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
                        return;
                    }
                    // Trigger checkAndShowIcon inside the database save callback (Issue 12)
                    if (activeInput === container) {
                        checkAndShowIcon(container);
                    }
                });
            });
        });
    } catch (err) { console.error('MTR Error:', err); }
}

function triggerImmediateSave(container) {
    if (!container) return;
    try {
        clearTimeout(typingTimer);
        typingTimer = null;
        const textValue = container.isContentEditable || (container.getAttribute && container.getAttribute('role') === 'textbox')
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
    } catch (_) {}
}

function checkAndShowIcon(container) {
    try {
        if (currentPopup) return; // Fix Issue 03: Do not disrupt the open popup menu
        
        _mtrUrlReady.then(() => {
            if (!isContextValid()) return;
            const host = getEffectiveHost();
            const path = getEffectivePath();
            const storageKey = 'mtr_' + host;
            
            chrome.storage.local.get([storageKey, 'mtr_settings'], (result) => {
                if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
                    return;
                }
                if (!result) return;
                const settings = result['mtr_settings'];
                if (settings) {
                    if (settings.enabled === false) return;
                    if (isDomainBlacklisted(host, settings.blacklist)) return;
                }

                const history = result[storageKey] || [];
                const inputId = getContainerIdentifier(container);
                
                // ONLY show entries that belong to this EXACT input field in the current session!
                // Never cross-contaminate recoveries from other forms on the same page or other tabs.
                const fieldHistory = history.filter(h => h && h.path === path && h.inputId === inputId && h.sessionId === _mtrSessionId);
                showFloatingIcon(container, fieldHistory);
            });
        });
    } catch (err) {
        if (isContextError(err)) {
            cleanupAllMtr();
        } else {
            console.error('MTR Error in checkAndShowIcon:', err);
        }
    }
}

function isFixedOrSticky(el) {
    let current = el;
    while (current && current !== document.body && current !== document.documentElement) {
        try {
            const style = window.getComputedStyle(current);
            if (style.position === 'fixed' || style.position === 'sticky') {
                return true;
            }
        } catch (_) {}
        current = current.parentElement || (current.getRootNode && current.getRootNode().host) || null;
    }
    return false;
}

function isDarkModeActive(target) {
    try {
        const systemDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        
        let bodyBg = '';
        if (document.body) {
            bodyBg = window.getComputedStyle(document.body).backgroundColor;
        }
        if (!bodyBg || bodyBg === 'rgba(0, 0, 0, 0)' || bodyBg === 'transparent') {
            bodyBg = window.getComputedStyle(document.documentElement).backgroundColor;
        }
        
        if (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent') {
            const match = bodyBg.match(/\d+/g);
            if (match && match.length >= 3) {
                const r = parseInt(match[0], 10);
                const g = parseInt(match[1], 10);
                const b = parseInt(match[2], 10);
                const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                return luminance < 128;
            }
        }
        return systemDark;
    } catch (_) {
        return false;
    }
}

function isClippedByParent(el) {
    const rect = el.getBoundingClientRect();
    let parent = el.parentElement || (el.getRootNode && el.getRootNode().host) || null;
    while (parent && parent !== document.body && parent !== document.documentElement) {
        try {
            const style = window.getComputedStyle(parent);
            if (style.overflow === 'hidden' || style.overflow === 'auto' || style.overflow === 'scroll' ||
                style.overflowX === 'hidden' || style.overflowX === 'auto' || style.overflowX === 'scroll' ||
                style.overflowY === 'hidden' || style.overflowY === 'auto' || style.overflowY === 'scroll') {
                const parentRect = parent.getBoundingClientRect();
                if (rect.bottom <= parentRect.top || rect.top >= parentRect.bottom ||
                    rect.right <= parentRect.left || rect.left >= parentRect.right) {
                    return true;
                }
            }
        } catch (_) {}
        parent = parent.parentElement || (parent.getRootNode && parent.getRootNode().host) || null;
    }
    return false;
}

function isElementInvisible(el) {
    let current = el;
    while (current && current !== document.body && current !== document.documentElement) {
        try {
            const style = window.getComputedStyle(current);
            if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
                return true;
            }
        } catch (_) {}
        current = current.parentElement || (current.getRootNode && current.getRootNode().host) || null;
    }
    return false;
}

function getVisibleIntersection(el) {
    if (!el) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    const rect = el.getBoundingClientRect();
    const visibleRect = {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height
    };
    
    // 1. Intersect with viewport
    visibleRect.top = Math.max(visibleRect.top, 0);
    visibleRect.bottom = Math.min(visibleRect.bottom, window.innerHeight);
    visibleRect.left = Math.max(visibleRect.left, 0);
    visibleRect.right = Math.min(visibleRect.right, window.innerWidth);
    
    // 2. Intersect with scrollable parents
    let parent = el.parentElement || (el.getRootNode && el.getRootNode().host) || null;
    while (parent && parent !== document.body && parent !== document.documentElement) {
        try {
            const style = window.getComputedStyle(parent);
            if (style.overflow === 'hidden' || style.overflow === 'auto' || style.overflow === 'scroll' ||
                style.overflowX === 'hidden' || style.overflowX === 'auto' || style.overflowX === 'scroll' ||
                style.overflowY === 'hidden' || style.overflowY === 'auto' || style.overflowY === 'scroll') {
                const parentRect = parent.getBoundingClientRect();
                visibleRect.top = Math.max(visibleRect.top, parentRect.top);
                visibleRect.bottom = Math.min(visibleRect.bottom, parentRect.bottom);
                visibleRect.left = Math.max(visibleRect.left, parentRect.left);
                visibleRect.right = Math.min(visibleRect.right, parentRect.right);
            }
        } catch (_) {}
        parent = parent.parentElement || (parent.getRootNode && parent.getRootNode().host) || null;
    }
    
    visibleRect.width = Math.max(0, visibleRect.right - visibleRect.left);
    visibleRect.height = Math.max(0, visibleRect.bottom - visibleRect.top);
    return visibleRect;
}

function getOrCreateUiContainer() {
    if (_mtrUiContainer && _mtrUiContainer.isConnected && _mtrUiContainer.parentElement === document.body) {
        return _mtrShadowRoot;
    }
    if (_mtrUiContainer) {
        try { _mtrUiContainer.remove(); } catch (_) {}
    }
    _mtrUiContainer = document.createElement('mtr-ui-container');
    _mtrUiContainer.id = 'mtr-ui-container';
    _mtrUiContainer.style.cssText = 'display: contents !important;';
    _mtrShadowRoot = _mtrUiContainer.attachShadow({ mode: 'open' });
    
    const styleEl = document.createElement('style');
    styleEl.textContent = `
        * {
            box-sizing: border-box !important;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
        }
    `;
    _mtrShadowRoot.appendChild(styleEl);
    
    document.body.appendChild(_mtrUiContainer);
    return _mtrShadowRoot;
}

function getActualVisualElement(el) {
    if (!el) return null;
    try {
        let rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && !getMtrShadowRoot(el)) {
            return el;
        }
        
        let current = el;
        // Max 5 levels of piercing to prevent loops
        for (let i = 0; i < 5; i++) {
            const currentSR = getMtrShadowRoot(current);
            if (currentSR) {
                const children = Array.from(currentSR.children);
                let foundChild = null;
                for (const child of children) {
                    if (child.tagName === 'STYLE' || child.tagName === 'LINK') continue;
                    const r = child.getBoundingClientRect();
                    if (r.width > 0 && r.height > 0) {
                        foundChild = child;
                        break;
                    }
                }
                if (foundChild) {
                    current = foundChild;
                } else {
                    const inner = currentSR.querySelector('svg, button, img, div, span');
                    if (inner) {
                        current = inner;
                    } else {
                        break;
                    }
                }
            } else {
                const children = Array.from(current.children);
                let foundChild = null;
                for (const child of children) {
                    const r = child.getBoundingClientRect();
                    if (r.width > 0 && r.height > 0) {
                        foundChild = child;
                        break;
                    }
                }
                if (foundChild) {
                    current = foundChild;
                } else {
                    break;
                }
            }
            
            rect = current.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0 && !getMtrShadowRoot(current)) {
                return current;
            }
        }
        return current;
    } catch (_) {
        return el;
    }
}

function findGrammarWidgetsInVicinity(target) {
    const widgets = [];
    
    // 1. Check shadow hosts at body level and pierce their shadow DOMs
    try {
        const bodyHosts = document.querySelectorAll('quillbot-extension-root, grammarly-extension, grammarly-popups');
        bodyHosts.forEach(host => {
            const hostSR = getMtrShadowRoot(host);
            if (hostSR) {
                // Find follow widget inside Quillbot shadow DOM
                const qbWidget = hostSR.querySelector('quillbot-extension-follow-widget') || 
                                 hostSR.querySelector('[class*="follow-widget"]') ||
                                 hostSR.querySelector('.quillbot-extension-follow-widget');
                if (qbWidget) {
                    widgets.push(qbWidget);
                }
                
                // Find Grammarly button inside Grammarly shadow DOM
                const grammarlyBtn = hostSR.querySelector('grammarly-button') || 
                                     hostSR.querySelector('[data-testid="button"]') ||
                                     hostSR.querySelector('div[class*="button"]');
                if (grammarlyBtn) {
                    widgets.push(grammarlyBtn);
                }
            } else {
                widgets.push(host);
            }
        });
    } catch (_) {}

    // 2. Normal selectors near target
    const selectors = [
        'quillbot-extension-root',
        'grammarly-extension',
        'lt-highlighter',
        'grammarly-popups',
        '.lt-gdocs-toolbar',
        'div[class*="quillbot"]',
        'div[class*="grammarly"]',
        'div[class*="languagetool"]',
        'div[id*="quillbot"]',
        'div[id*="grammarly"]',
        'div[id*="languagetool"]'
    ];
    
    let current = target;
    let levels = 0;
    while (current && current !== document.body && levels < 5) {
        for (const selector of selectors) {
            try {
                const els = current.querySelectorAll(selector);
                widgets.push(...els);
            } catch (_) {}
            
            const currentSR = getMtrShadowRoot(current);
            if (currentSR) {
                try {
                    const shadowEls = currentSR.querySelectorAll(selector);
                    widgets.push(...shadowEls);
                } catch (_) {}
            }
        }
        
        let sibling = current.nextElementSibling;
        while (sibling) {
            const tag = sibling.tagName.toLowerCase();
            if (tag.includes('quillbot') || tag.includes('grammarly') || tag.includes('languagetool') || tag === 'lt-highlighter') {
                widgets.push(sibling);
            }
            sibling = sibling.nextElementSibling;
        }
        
        current = current.parentElement || (current.getRootNode && current.getRootNode().host) || null;
        levels++;
    }
    
    return widgets;
}

function getGrammarWidgetOffset(target) {
    const widgets = findGrammarWidgetsInVicinity(target);
    const targetRect = target.getBoundingClientRect();
    let maxShift = 0;
    
    for (const el of widgets) {
        try {
            const visualEl = getActualVisualElement(el);
            if (!visualEl) continue;
            const rect = visualEl.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            
            // Check if this widget overlaps vertically with the input field
            const verticalOverlap = Math.min(targetRect.bottom, rect.bottom) > Math.max(targetRect.top, rect.top);
            if (!verticalOverlap) continue;
            
            // Check if this widget is positioned on the right side of the input field
            const isNearRight = rect.right >= targetRect.right - 120 && rect.left <= targetRect.right + 20;
            
            if (isNearRight) {
                const defaultIconRight = targetRect.right - 10;
                const desiredIconRight = rect.left - 26;
                if (desiredIconRight < defaultIconRight) {
                    const shift = defaultIconRight - desiredIconRight;
                    maxShift = Math.max(maxShift, shift);
                }
            }
        } catch (_) {}
    }
    
    return maxShift;
}

function showFloatingIcon(target, history) {
    if (currentIcon && currentIcon._mtrTarget === target) {
        currentIcon._mtrHistory = history;
        const currentRect = target.getBoundingClientRect();
        const isNarrow = currentRect.width < 160 || currentRect.height < 30;
        if (typeof currentIcon._mtrUpdateNarrowState === 'function') {
            currentIcon._mtrUpdateNarrowState(isNarrow);
        }
        return;
    }

    removeRecoveryUI();
    
    // Inject padding-right
    try {
        if (!target.dataset.mtrOriginalPaddingRight) {
            const originalPadding = window.getComputedStyle(target).paddingRight;
            target.dataset.mtrOriginalPaddingRight = originalPadding;
        }
        target.style.setProperty('padding-right', '38px', 'important');
    } catch (_) {}
    
    const iconSize = 26;
    const wrapperSize = 40;
    const offset = (wrapperSize - iconSize) / 2; // 7px offset to center the visual icon inside the 40px wrapper
    
    const isFixedSticky = isFixedOrSticky(target);
    const isDark = isDarkModeActive(target);
    const iconBg = isDark ? '#1E293B' : '#FFFFFF';
    const iconBorder = isDark ? '#334155' : '#E2E8F0';
    
    let currentRect = target.getBoundingClientRect();
    let isNarrow = currentRect.width < 160 || currentRect.height < 30;
    
    // Wrapper (touch target area) (Issue 15)
    currentIcon = document.createElement('div');
    currentIcon._mtrTarget = target;
    currentIcon._mtrHistory = history;
    currentIcon.style.cssText = `
        position: ${isFixedSticky ? 'fixed' : 'absolute'} !important; 
        width: ${wrapperSize}px !important; 
        height: ${wrapperSize}px !important; 
        background: transparent !important; 
        cursor: pointer !important; 
        z-index: 2147483646 !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        box-sizing: border-box !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        line-height: normal !important;
        pointer-events: auto !important;
    `;
    currentIcon.setAttribute('role', 'button');
    currentIcon.setAttribute('tabindex', '0');
    currentIcon.setAttribute('aria-label', 'Recover typed text');
    currentIcon.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            currentIcon.click();
        }
    });

    // Visual Icon container (nested inside wrapper)
    const visualIcon = document.createElement('div');
    visualIcon.style.cssText = `
        border-radius: 50% !important; 
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) !important;
        box-sizing: border-box !important;
        margin: 0 !important;
        padding: 0 !important;
        line-height: normal !important;
        transform-origin: center !important;
        overflow: hidden !important;
    `;

    const img = document.createElement('img');
    img.src = chrome.runtime.getURL("icon.png");
    img.style.cssText = "width: 16px !important; height: 16px !important; object-fit: contain !important; transition: opacity 0.2s ease, transform 0.2s ease !important; pointer-events: none !important;";
    
    visualIcon.appendChild(img);
    currentIcon.appendChild(visualIcon);

    let isTyping = false;
    const applyIconState = (hovered) => {
        let hasText = false;
        try {
            const textValue = target.isContentEditable || (target.getAttribute && target.getAttribute('role') === 'textbox')
                ? (target.innerText || target.textContent)
                : target.value;
            const cleanedText = textValue ? textValue.toString().replace(/[\u200B-\u200D\uFEFF]/g, '').trim() : '';
            hasText = cleanedText.length > 0;
        } catch (_) {}

        // Always keep physical width/height constant to prevent layout thrashing and enable hardware acceleration
        visualIcon.style.width = `${iconSize}px`;
        visualIcon.style.height = `${iconSize}px`;

        if (isTyping && !hovered) {
            // Render as a brand dot using our logo's brand color (#0F172A on light, #F8FAFC on dark)
            // Use 3px border so that when scaled down by 0.3, the visual border is exactly 0.9px (looks like a clean 1px border)
            visualIcon.style.background = isDark ? '#F8FAFC' : '#0F172A';
            visualIcon.style.border = isDark ? '3px solid #1E293B' : '3px solid #FFFFFF';
            visualIcon.style.boxShadow = '0 1px 2px rgba(0,0,0,0.2)';
            visualIcon.style.transform = 'translateY(15px) scale(0.3)';
            visualIcon.style.opacity = '1';
            
            // Smoothly scale/fade logo image
            img.style.opacity = '0';
            img.style.transform = 'scale(0)';
        } else {
            // Render as a full icon
            visualIcon.style.background = iconBg;
            visualIcon.style.border = `1px solid ${iconBorder}`;
            visualIcon.style.boxShadow = hovered 
                ? '0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05)'
                : '0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06)';
            visualIcon.style.opacity = hovered ? '1' : '0.85';
            visualIcon.style.transform = hovered ? 'scale(1.05) translateY(0)' : 'scale(1) translateY(0)';
            
            // Smoothly restore logo image
            img.style.opacity = hovered ? '1' : '0.85';
            img.style.transform = 'scale(1)';
        }
    };

    currentIcon._mtrUpdateNarrowState = (narrowVal) => {
        isNarrow = narrowVal;
        applyIconState(false);
    };

    currentIcon._mtrSetTypingState = (typingVal) => {
        isTyping = typingVal;
        applyIconState(false);
    };

    const updatePosition = () => {
        if (!currentIcon || !target || !target.isConnected) {
            removeRecoveryUI();
            return;
        }
        
        const visibleRect = getVisibleIntersection(target);
        
        // Hide icon if input is scrolled out of viewport bounds, clipped by parent, or invisible
        if (visibleRect.width <= 0 || visibleRect.height <= 0 || isElementInvisible(target)) {
            currentIcon.style.display = 'none';
            if (currentPopup) currentPopup.style.display = 'none';
            return;
        } else {
            currentIcon.style.display = 'flex';
            if (currentPopup) currentPopup.style.display = 'block';
        }
        
        // Check narrow state dynamically on every position update (e.g. layout sizing changes)
        const narrowVal = visibleRect.width < 160 || visibleRect.height < 30;
        if (narrowVal !== isNarrow) {
            isNarrow = narrowVal;
            applyIconState(false);
        }
        
        let visualTop;
        let alignedWithWidget = false;
        try {
            const widgets = findGrammarWidgetsInVicinity(target);
            for (const el of widgets) {
                const visualEl = getActualVisualElement(el);
                if (visualEl) {
                    const rect = visualEl.getBoundingClientRect();
                    if (rect.width > 0 && rect.height > 0) {
                        const targetRect = target.getBoundingClientRect();
                        const verticalOverlap = Math.min(targetRect.bottom, rect.bottom) > Math.max(targetRect.top, rect.top);
                        if (verticalOverlap) {
                            const widgetCenterY = rect.top + rect.height / 2;
                            visualTop = widgetCenterY - iconSize / 2;
                            alignedWithWidget = true;
                            break;
                        }
                    }
                }
            }
        } catch (_) {}

        if (!alignedWithWidget) {
            const isSingleLine = target.tagName === 'INPUT' || visibleRect.height < 40;
            if (isSingleLine) {
                visualTop = visibleRect.top + (visibleRect.height - iconSize) / 2;
            } else {
                visualTop = visibleRect.bottom - iconSize - 6;
            }
        }

        
        // Compute offset from grammar widgets (Quillbot/Grammarly)
        const grammarOffset = getGrammarWidgetOffset(target);
        
        // Dynamically adjust padding-right to avoid text overlapping the shifted icon
        try {
            const desiredPaddingStr = `${Math.max(38, 38 + grammarOffset)}px`;
            if (target.style.getPropertyValue('padding-right') !== desiredPaddingStr) {
                target.style.setProperty('padding-right', desiredPaddingStr, 'important');
            }
        } catch (_) {}
        
        // Detect scrollbar presence
        let scrollbarOffset = 0;
        if (target.scrollHeight > target.clientHeight) {
            scrollbarOffset = 14;
        }
        
        let rightOffset = 10 + grammarOffset + scrollbarOffset;
        if (visibleRect.width < 160) {
            rightOffset = 6 + grammarOffset + scrollbarOffset;
        }
        
        let visualLeft = visibleRect.right - iconSize - rightOffset;
        if (visibleRect.width < iconSize + 20) {
            visualLeft = visibleRect.left + (visibleRect.width - iconSize) / 2;
        }
        
        // Constraint: keep inside input left boundary
        if (visualLeft < visibleRect.left + 4) {
            visualLeft = visibleRect.left + 4;
        }
        
        // Offset wrapper to center visual icon
        let wrapperTop = visualTop - offset;
        let wrapperLeft = visualLeft - offset;
        
        if (!isFixedSticky) {
            wrapperTop += window.scrollY;
            wrapperLeft += window.scrollX;
        }
        
        currentIcon.style.top = `${wrapperTop}px`;
        currentIcon.style.left = `${wrapperLeft}px`;
        
        if (currentPopup && typeof currentPopup._mtrUpdatePosition === 'function') {
            currentPopup._mtrUpdatePosition();
        }
    };

    // Setup ResizeObserver (Issue 15)
    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
        try {
            resizeObserver = new ResizeObserver(() => {
                if (currentIcon && target) {
                    updatePosition();
                }
            });
            resizeObserver.observe(target);
            currentIcon._mtrResizeObserver = resizeObserver;
        } catch (_) {}
    }

    applyIconState(false);
    updatePosition();
    currentIcon._mtrUpdatePosition = updatePosition;
    
    // Start tracking loop
    let lastRect = { top: 0, left: 0, width: 0, height: 0 };
    let lastScroll = { x: 0, y: 0 };
    let lastTargetVisible = true;
    const checkPosition = () => {
        if (!currentIcon || !target || !target.isConnected) {
            removeRecoveryUI();
            return;
        }
        const rect = target.getBoundingClientRect();
        const scrollX = window.scrollX;
        const scrollY = window.scrollY;
        
        const visibleRect = getVisibleIntersection(target);
        const isTargetVisible = visibleRect.width > 0 && visibleRect.height > 0;
        
        if (rect.top !== lastRect.top || rect.left !== lastRect.left || 
            rect.width !== lastRect.width || rect.height !== lastRect.height ||
            scrollX !== lastScroll.x || scrollY !== lastScroll.y ||
            isTargetVisible !== lastTargetVisible) {
            
            lastRect = { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
            lastScroll = { x: scrollX, y: scrollY };
            lastTargetVisible = isTargetVisible;
            
            updatePosition();
        }
        positionLoopId = requestAnimationFrame(checkPosition);
    };
    if (positionLoopId) {
        cancelAnimationFrame(positionLoopId);
    }
    positionLoopId = requestAnimationFrame(checkPosition);

    currentIcon.onmouseover = () => {
        currentIcon._mtrHovered = true;
        applyIconState(true);
        updatePosition();
    };
    
    currentIcon.onmouseout = () => {
        currentIcon._mtrHovered = false;
        if (!currentPopup) {
            applyIconState(false);
            updatePosition();
        }
    };

    currentIcon.onclick = (e) => {
        e.stopPropagation();
        
        try {
            const host = getEffectiveHost();
            const path = getEffectivePath();
            const storageKey = 'mtr_' + host;
            
            chrome.storage.local.get([storageKey], (result) => {
                if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
                    return;
                }
                if (!result) return;
                const freshHistory = result[storageKey] || [];
                const inputId = getContainerIdentifier(target);
                const fieldHistory = freshHistory.filter(h => h && h.path === path && h.inputId === inputId && h.sessionId === _mtrSessionId);
                showRecoveryPopup(target, fieldHistory, target.getBoundingClientRect());
            });
        } catch (err) {
            if (err.message && err.message.includes('Extension context invalidated')) return;
            console.error('MTR Error:', err);
        }
    };

    const shadow = getOrCreateUiContainer();
    shadow.appendChild(currentIcon);
}

function setElementValue(target, text) {
    if (target.isContentEditable || target.getAttribute('role') === 'textbox') {
        try {
            const range = document.createRange();
            range.selectNodeContents(target);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
        } catch (_) {}
        
        try {
            document.execCommand('selectAll', false, null);
        } catch (_) {}
        
        const success = document.execCommand('insertText', false, text);
        if (!success) {
            target.innerText = text;
        }
    } else {
        try {
            const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(target), 'value').set;
            setter.call(target, text);
        } catch (_) {
            target.value = text;
        }
    }
}

function restoreText(target, text) {
    if (!target) return;
    target.focus();
    
    setElementValue(target, text);
    
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
}

function showRecoveryPopup(target, history, rect) {
    let iconRect = currentIcon ? currentIcon.getBoundingClientRect() : rect;
    
    if (currentPopup) currentPopup.remove();
    if (currentIcon) currentIcon.style.display = 'none';

    const popupWidth = 280;
    const isFixedSticky = isFixedOrSticky(target);
    const isDark = isDarkModeActive(target);
    
    const theme = {
        bg: isDark ? '#1E293B' : '#F8FAFC',
        border: isDark ? '#334155' : '#E2E8F0',
        entryBg: isDark ? '#0F172A' : '#FFFFFF',
        textMain: isDark ? '#F1F5F9' : '#1E293B',
        textMuted: isDark ? '#94A3B8' : '#64748B',
        accent: isDark ? '#60A5FA' : '#2563EB',
        entryHoverBorder: isDark ? '#475569' : '#CBD5E1',
        entryHoverShadow: isDark ? '0 4px 12px rgba(0,0,0,0.3)' : '0 4px 8px -2px rgba(0,0,0,0.05)',
        entryShadow: isDark ? '0 1px 3px rgba(0,0,0,0.2)' : '0 1px 2px rgba(0,0,0,0.02)'
    };
    
    let leftPos = iconRect.right - popupWidth;
    if (!isFixedSticky) {
        leftPos += window.scrollX;
    }
    
    if (isFixedSticky) {
        if (leftPos < 10) leftPos = 10;
        if (leftPos + popupWidth > window.innerWidth - 20) {
            leftPos = window.innerWidth - popupWidth - 20;
        }
    } else {
        if (leftPos < window.scrollX + 10) leftPos = window.scrollX + 10;
        if (leftPos + popupWidth > window.innerWidth + window.scrollX - 20) {
            leftPos = window.innerWidth + window.scrollX - popupWidth - 20;
        }
    }

    currentPopup = document.createElement('div');
    currentPopup.style.cssText = `
        position: ${isFixedSticky ? 'fixed' : 'absolute'} !important; left: ${leftPos}px !important; opacity: 0 !important;
        width: ${popupWidth}px !important; max-height: 240px !important; overflow-y: auto !important;
        background: ${theme.bg} !important; border: 1px solid ${theme.border} !important; border-radius: 8px !important;
        box-shadow: 0 10px 25px -5px rgba(0,0,0,0.2), 0 8px 10px -6px rgba(0,0,0,0.2) !important; z-index: 2147483647 !important;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important; padding: 10px !important;
        transition: opacity 0.1s ease-in !important;
        overscroll-behavior: contain !important;
        box-sizing: border-box !important;
        margin: 0 !important;
        pointer-events: auto !important;
    `;
    currentPopup.setAttribute('role', 'dialog');
    currentPopup.setAttribute('aria-label', 'Recovered text entries');

    if (history.length === 0) {
        const entry = document.createElement('div');
        
        const headerDiv = document.createElement('div');
        headerDiv.style.cssText = 'display: flex !important; justify-content: space-between !important; align-items: center !important; margin: 0 0 6px 0 !important; padding: 0 !important; background: transparent !important; border: none !important; width: 100% !important; box-sizing: border-box !important;';
        
        const titleSpan = document.createElement('span');
        titleSpan.style.cssText = `font-size: 10px !important; font-weight: 700 !important; color: ${theme.accent} !important; text-transform: uppercase !important; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important; margin: 0 !important; padding: 0 !important; background: transparent !important; border: none !important;`;
        titleSpan.textContent = 'Mitraphix Recovery';
        
        headerDiv.appendChild(titleSpan);
        
        const textDiv = document.createElement('div');
        textDiv.style.cssText = `font-size: 12px !important; color: ${theme.textMuted} !important; line-height: 1.4 !important; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important; margin: 0 !important; padding: 0 !important; background: transparent !important; border: none !important; text-align: left !important; box-sizing: border-box !important;`;
        textDiv.textContent = 'No backups found yet. Your typed text will be saved here automatically as you type.';
        
        entry.appendChild(headerDiv);
        entry.appendChild(textDiv);
        
        entry.style.cssText = `
            display: block !important; box-sizing: border-box !important; width: auto !important; height: auto !important;
            background: ${theme.entryBg} !important; border: 1px solid ${theme.border} !important; border-radius: 6px !important;
            padding: 10px !important; margin: 0 !important; text-align: left !important;
            box-shadow: ${theme.entryShadow} !important;
        `;
        
        currentPopup.appendChild(entry);
    } else {
        history.forEach(item => {
            const entry = document.createElement('div');
            const timeStr = new Date(item.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
            const dateStr = new Date(item.timestamp).toLocaleDateString([], {month: 'short', day: 'numeric'});
            
            const headerDiv = document.createElement('div');
            headerDiv.style.cssText = 'display: flex !important; justify-content: space-between !important; align-items: center !important; margin: 0 0 6px 0 !important; padding: 0 !important; background: transparent !important; border: none !important; width: 100% !important; box-sizing: border-box !important;';
            
            const titleSpan = document.createElement('span');
            titleSpan.style.cssText = `font-size: 10px !important; font-weight: 700 !important; color: ${theme.accent} !important; text-transform: uppercase !important; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important; margin: 0 !important; padding: 0 !important; background: transparent !important; border: none !important;`;
            titleSpan.textContent = 'Mitraphix Recovery';
            
            const timeSpan = document.createElement('span');
            timeSpan.style.cssText = `font-size: 10px !important; color: ${theme.textMuted} !important; font-weight: 500 !important; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important; margin: 0 !important; padding: 0 !important; background: transparent !important; border: none !important;`;
            timeSpan.textContent = `${dateStr}, ${timeStr}`;
            
            headerDiv.appendChild(titleSpan);
            headerDiv.appendChild(timeSpan);
            
            const textDiv = document.createElement('div');
            textDiv.style.cssText = `font-size: 12px !important; color: ${theme.textMain} !important; line-height: 1.4 !important; white-space: pre-wrap !important; word-break: break-word !important; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important; margin: 0 !important; padding: 0 !important; background: transparent !important; border: none !important; text-align: left !important; box-sizing: border-box !important;`;
            textDiv.textContent = item.text;
            
            entry.appendChild(headerDiv);
            entry.appendChild(textDiv);
            
            entry.style.cssText = `
                display: block !important; box-sizing: border-box !important; width: auto !important; height: auto !important;
                background: ${theme.entryBg} !important; border: 1px solid ${theme.border} !important; border-radius: 6px !important;
                padding: 10px !important; margin: 0 0 8px 0 !important; cursor: pointer !important; text-align: left !important;
                transition: all 0.2s ease !important; box-shadow: ${theme.entryShadow} !important;
            `;
            
            entry.setAttribute('role', 'button');
            entry.setAttribute('tabindex', '0');
            entry.setAttribute('aria-label', `Recover text from ${dateStr} at ${timeStr}: ${item.text.slice(0, 50)}`);
            
            entry.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    entry.click();
                }
            });
            
            entry.onmouseover = () => {
                entry.style.borderColor = theme.entryHoverBorder;
                entry.style.transform = 'translateY(-1px)';
                entry.style.boxShadow = theme.entryHoverShadow;
            };
            entry.onmouseout = () => {
                entry.style.borderColor = theme.border;
                entry.style.transform = 'none';
                entry.style.boxShadow = theme.entryShadow;
            };

            entry.addEventListener('click', () => {
                restoreText(target, item.text);
                removeRecoveryUI();
            });

            currentPopup.appendChild(entry);
        });
    }

    const shadow = getOrCreateUiContainer();
    shadow.appendChild(currentPopup);

    const entries = Array.from(currentPopup.querySelectorAll('[role="button"]'));
    if (entries.length > 0) {
        currentPopup.addEventListener('keydown', (e) => {
            if (e.key === 'Tab') {
                const first = entries[0];
                const last = entries[entries.length - 1];
                const activeEl = shadow.activeElement;
                if (e.shiftKey) {
                    if (activeEl === first) {
                        e.preventDefault();
                        last.focus();
                    }
                } else {
                    if (activeEl === last) {
                        e.preventDefault();
                        first.focus();
                    }
                }
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                removeRecoveryUI();
                target.focus();
            }
        });
        
        requestAnimationFrame(() => {
            entries[0].focus();
        });
    } else {
        currentPopup.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                removeRecoveryUI();
                target.focus();
            }
        });
    }
    
    const updatePopupPosition = () => {
        if (!currentPopup || !target || !target.isConnected) {
            removeRecoveryUI();
            return;
        }
        // Use target rect if currentIcon is hidden (display: none) to prevent all-zeros bounding rect
        const refRect = (currentIcon && currentIcon.style.display !== 'none') ? currentIcon.getBoundingClientRect() : target.getBoundingClientRect();
        
        let leftPos = refRect.right - popupWidth;
        if (!isFixedSticky) {
            leftPos += window.scrollX;
        }
        if (isFixedSticky) {
            if (leftPos < 10) leftPos = 10;
            if (leftPos + popupWidth > window.innerWidth - 20) {
                leftPos = window.innerWidth - popupWidth - 20;
            }
        } else {
            if (leftPos < window.scrollX + 10) leftPos = window.scrollX + 10;
            if (leftPos + popupWidth > window.innerWidth + window.scrollX - 20) {
                leftPos = window.innerWidth + window.scrollX - popupWidth - 20;
            }
        }

        const popupHeight = currentPopup.offsetHeight || 120;
        let finalTopPos;
        
        if (window.innerHeight - refRect.bottom >= popupHeight + 10 || window.innerHeight - refRect.bottom > refRect.top) {
            finalTopPos = refRect.bottom + 8; // Draw securely below
        } else {
            finalTopPos = refRect.top - popupHeight - 8; // Draw securely above
        }
        
        if (!isFixedSticky) {
            finalTopPos += window.scrollY;
        }
        
        currentPopup.style.left = `${leftPos}px`;
        currentPopup.style.top = `${finalTopPos}px`;
    };

    updatePopupPosition();
    currentPopup._mtrUpdatePosition = updatePopupPosition;
    currentPopup.style.opacity = '1';
}

function removeRecoveryUI() {
    if (currentIconObserver) {
        currentIconObserver.disconnect();
        currentIconObserver = null;
    }
    if (positionLoopId) {
        cancelAnimationFrame(positionLoopId);
        positionLoopId = null;
    }
    if (currentIcon) {
        if (currentIcon._mtrResizeObserver) {
            try {
                currentIcon._mtrResizeObserver.disconnect();
            } catch (_) {}
            currentIcon._mtrResizeObserver = null;
        }
        
        const target = currentIcon._mtrTarget;
        try {
            if (target && target.isConnected && target.dataset.mtrOriginalPaddingRight !== undefined) {
                target.style.setProperty('padding-right', target.dataset.mtrOriginalPaddingRight);
                delete target.dataset.mtrOriginalPaddingRight;
            }
        } catch (_) {}
        
        currentIcon.remove();
        currentIcon = null;
    }
    if (currentPopup) { currentPopup.remove(); currentPopup = null; }
}

function handleMtrMessage(request, sender, sendResponse) {
    if (request.action === 'restore-last') {
        try {
            _mtrUrlReady.then(() => {
                if (!isContextValid()) return;
                let targetInput = activeInput;
                if (!targetInput || !targetInput.isConnected) {
                    const deepActive = getDeepActiveElement();
                    if (deepActive && isEditableElement(deepActive)) {
                        targetInput = getEditingContainer(deepActive) || deepActive;
                    }
                }
                if (!targetInput || !targetInput.isConnected) return;

                const host = getEffectiveHost();
                const path = getEffectivePath();
                const storageKey = 'mtr_' + host;
                
                chrome.storage.local.get([storageKey, 'mtr_settings'], (result) => {
                    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
                        return;
                    }
                    if (!result) return;
                    const settings = result['mtr_settings'];
                    if (settings) {
                        if (settings.enabled === false) return;
                        if (isDomainBlacklisted(host, settings.blacklist)) return;
                    }

                    const history = result[storageKey] || [];
                    const inputId = getContainerIdentifier(targetInput);
                    const entry = history.find(h => h && h.path === path && h.inputId === inputId && h.sessionId === _mtrSessionId);
                    
                    if (entry) {
                        restoreText(targetInput, entry.text);
                        removeRecoveryUI();
                    }
                });
            });
        } catch (err) { console.error('MTR Error during restore:', err); }
    }
}
chrome.runtime.onMessage.addListener(handleMtrMessage);

function handleMtrVisibilityChange() {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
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
}
document.addEventListener('visibilitychange', handleMtrVisibilityChange);

function handleMtrWindowBlur() {
    if (!isContextValid()) return;
    if (currentPopup) {
        currentPopup.remove();
        currentPopup = null;
        if (currentIcon) {
            currentIcon.style.display = 'flex';
            if (typeof currentIcon._mtrUpdatePosition === 'function') {
                currentIcon._mtrUpdatePosition();
            }
        }
    }
}
window.addEventListener('blur', handleMtrWindowBlur);

function handleMtrSubmit(e) {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    try {
        const form = e.target;
        if (form && typeof form.querySelectorAll === 'function') {
            const editables = form.querySelectorAll(EDITABLE_SELECTOR);
            editables.forEach(el => {
                const container = getEditingContainer(el) || el;
                triggerImmediateSave(container);
            });
        }
    } catch (_) {}
}
document.addEventListener('submit', handleMtrSubmit, true);

function handleMtrReset(e) {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    try {
        const form = e.target;
        if (form && typeof form.querySelectorAll === 'function') {
            const editables = form.querySelectorAll(EDITABLE_SELECTOR);
            editables.forEach(el => {
                const container = getEditingContainer(el) || el;
                container.dataset.mtrCleared = 'true';
            });
        }
    } catch (_) {}
}
document.addEventListener('reset', handleMtrReset, true);

function handleMtrBeforeUnload() {
    if (!isContextValid()) return;
    if (isExtensionBlocked()) return;
    if (activeInput) {
        triggerImmediateSave(activeInput);
    }
}
window.addEventListener('beforeunload', handleMtrBeforeUnload);