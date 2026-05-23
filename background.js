/**
 * Mitraphix Type Recovery — background.js
 * Handles global keyboard shortcuts and background routing
 */

chrome.commands.onCommand.addListener((command) => {
  if (command === 'restore-last') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs.length > 0) {
        chrome.tabs.sendMessage(tabs[0].id, { action: 'restore-last' }).catch(() => {
            // Ignore errors if content script is not injected on the page
        });
      }
    });
  }
});

// Allow content scripts (especially in iframes) to request the real tab URL
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'get-tab-url' && sender.tab) {
        sendResponse({ url: sender.tab.url });
    }
});

// Run memory wipe daily to enforce the 'cleanupDays' setting automatically
chrome.runtime.onInstalled.addListener(() => {
    chrome.alarms.create("daily-cleanup", { periodInMinutes: 1440 });
    runGlobalCleanup();
});

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "daily-cleanup") {
        runGlobalCleanup();
    }
});

function runGlobalCleanup() {
    chrome.storage.local.get(null, (items) => {
        const settings = items['mtr_settings'] || {};
        // Default to 7 days if never configured
        const days = settings.cleanupDays !== undefined ? settings.cleanupDays : 7;
        if (days <= 0) return;
        
        const cutoff = Date.now() - (days * 24 * 60 * 60 * 1000);
        const updates = {};
        const removes = [];
        let changed = false;
        
        Object.keys(items).forEach(key => {
            if (!key.startsWith('mtr_') || key === 'mtr_settings') return;
            
            const arr = items[key];
            if (Array.isArray(arr)) {
                const filtered = arr.filter(item => item.timestamp && item.timestamp > cutoff);
                if (filtered.length !== arr.length) {
                    changed = true;
                    if (filtered.length === 0) removes.push(key);
                    else updates[key] = filtered;
                }
            }
        });
        
        // Batch execute all dead storage removal natively
        if (changed) {
            if (Object.keys(updates).length > 0) chrome.storage.local.set(updates);
            if (removes.length > 0) chrome.storage.local.remove(removes);
        }
    });
}
