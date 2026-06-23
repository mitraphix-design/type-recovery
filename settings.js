/**
 * Mitraphix Type Recovery — settings.js
 * Version: 1.2.5
 * Handles settings, statistics, and data management
 */

(function () {
  'use strict';

  const STORAGE_PREFIX = 'mtr_';
  const SETTINGS_KEY = 'mtr_settings';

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

  function isExtensionAlive() {
    try {
      return !!(chrome && chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.local);
    } catch (_) {
      return false;
    }
  }

  let toastTimeoutId = null;
  function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = 'toast show ' + type;
    
    if (toastTimeoutId) {
      clearTimeout(toastTimeoutId);
    }
    
    toastTimeoutId = setTimeout(() => {
      toast.className = 'toast';
      toastTimeoutId = null;
    }, 3000);
  }

  function loadSettings() {
    if (!isExtensionAlive()) return;
    chrome.storage.local.get([SETTINGS_KEY], (result) => {
      if (!isExtensionAlive()) return;
      if (chrome.runtime.lastError || !result) return;
      const settings = { ...DEFAULT_SETTINGS, ...result[SETTINGS_KEY] };
      
      document.getElementById('settingEnabled').checked = settings.enabled;
      document.getElementById('settingShortcut').checked = settings.shortcut;
      document.getElementById('settingCleanup').value = settings.cleanupDays;
      document.getElementById('settingHistoryLimit').value = settings.historyLimit;
      document.getElementById('settingDebounce').value = settings.debounce;
      document.getElementById('settingBlacklist').value = settings.blacklist.join('\n');
    });
  }

  function saveSettings(settings) {
    if (!isExtensionAlive()) return;
    chrome.storage.local.set({ [SETTINGS_KEY]: settings }, () => {
      if (!isExtensionAlive()) return;
      if (chrome.runtime.lastError) {
        showToast('Failed to save settings', 'error');
      }
    });
  }

  function loadStats() {
    if (!isExtensionAlive()) return;
    chrome.storage.local.get(null, (items) => {
      if (!isExtensionAlive()) return;
      if (chrome.runtime.lastError || !items) return;

      let totalEntries = 0;
      let totalDomains = new Set();

      Object.keys(items).forEach(key => {
        if (!key.startsWith(STORAGE_PREFIX) || key === SETTINGS_KEY) return;
        
        const arr = items[key];
        if (Array.isArray(arr)) {
          totalEntries += arr.length;
          arr.forEach(item => {
            if (item && item.domain) totalDomains.add(item.domain);
          });
        }
      });

      document.getElementById('statEntries').textContent = totalEntries;
      document.getElementById('statDomains').textContent = totalDomains.size;

      const settingsJson = JSON.stringify(items);
      const size = new Blob([settingsJson]).size;
      if (size < 1024) {
        document.getElementById('statStorage').textContent = size + ' B';
      } else if (size < 1024 * 1024) {
        document.getElementById('statStorage').textContent = (size / 1024).toFixed(1) + ' KB';
      } else {
        document.getElementById('statStorage').textContent = (size / (1024 * 1024)).toFixed(1) + ' MB';
      }
    });
  }

  function getCurrentSettings() {
    let cleanupDays = parseInt(document.getElementById('settingCleanup').value, 10);
    if (isNaN(cleanupDays) || cleanupDays < 0) cleanupDays = 7;

    let historyLimit = parseInt(document.getElementById('settingHistoryLimit').value, 10);
    if (isNaN(historyLimit) || historyLimit < 1) historyLimit = 1;
    if (historyLimit > 50) historyLimit = 50;
    document.getElementById('settingHistoryLimit').value = historyLimit;

    let debounce = parseInt(document.getElementById('settingDebounce').value, 10);
    if (isNaN(debounce) || debounce < 500) debounce = 500;
    if (debounce > 5000) debounce = 5000;
    document.getElementById('settingDebounce').value = debounce;

    return {
      enabled: document.getElementById('settingEnabled').checked,
      clipboard: false,
      shortcut: document.getElementById('settingShortcut').checked,
      cleanupDays: cleanupDays,
      historyLimit: historyLimit,
      debounce: debounce,
      syncEnabled: false,
      blacklist: document.getElementById('settingBlacklist').value
        .split('\n')
        .map(s => {
          let val = s.trim().toLowerCase();
          // Remove protocol, www, and wildcard prefix if present
          val = val.replace(/^(https?:\/\/)?(www\.)?(\*\.)?/, '');
          // Remove path and trailing slash if present
          val = val.split('/')[0];
          return val;
        })
        .filter(s => s.length > 0)
    };
  }

  function showConfirm(title, message, onConfirm) {
    const triggerElement = document.activeElement;
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.45);z-index:200;display:flex;align-items:center;justify-content:center;';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);

    const box = document.createElement('div');
    box.style.cssText = 'background:var(--card-bg);border:1px solid var(--border);border-radius:10px;padding:20px 18px;width:280px;box-shadow:0 8px 24px -4px rgba(0,0,0,0.1);';

    const h3 = document.createElement('h3');
    h3.textContent = title;
    h3.style.cssText = 'font-size:13px;font-weight:700;margin-bottom:6px;';

    const p = document.createElement('p');
    p.textContent = message;
    p.style.cssText = 'font-size:12px;color:var(--text-muted);margin-bottom:16px;line-height:1.5;';

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';

    const closeConfirm = () => {
      overlay.remove();
      if (triggerElement && typeof triggerElement.focus === 'function') {
        triggerElement.focus();
      }
    };

    const btnCancel = document.createElement('button');
    btnCancel.textContent = 'Cancel';
    btnCancel.style.cssText = 'font-size:12px;font-weight:600;padding:6px 14px;border-radius:6px;cursor:pointer;border:1px solid var(--border);background:var(--bg);color:var(--text-muted);font-family:inherit;';
    btnCancel.onclick = closeConfirm;

    const btnConfirm = document.createElement('button');
    btnConfirm.textContent = 'Confirm';
    btnConfirm.style.cssText = 'font-size:12px;font-weight:600;padding:6px 14px;border-radius:6px;cursor:pointer;border:1px solid #EF4444;background:#EF4444;color:white;font-family:inherit;';
    btnConfirm.onclick = () => {
      closeConfirm();
      onConfirm();
    };

    actions.appendChild(btnCancel);
    actions.appendChild(btnConfirm);
    box.appendChild(h3);
    box.appendChild(p);
    box.appendChild(actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    overlay.onclick = (e) => {
      if (e.target === overlay) closeConfirm();
    };

    const focusable = [btnCancel, btnConfirm];
    overlay.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
      if (e.key === 'Escape') {
        closeConfirm();
      }
    });

    requestAnimationFrame(() => btnCancel.focus());
  }

  function exportData() {
    chrome.storage.local.get(null, (items) => {
      if (chrome.runtime.lastError) {
        showToast('Failed to export data', 'error');
        return;
      }

      const exportData = {
        version: '1.2.1',
        exportDate: new Date().toISOString(),
        settings: items[SETTINGS_KEY] || DEFAULT_SETTINGS,
        entries: {}
      };

      Object.keys(items).forEach(key => {
        if (key.startsWith(STORAGE_PREFIX) && key !== SETTINGS_KEY) {
          exportData.entries[key] = items[key];
        }
      });

      const json = JSON.stringify(exportData, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = url;
      a.download = `mtr-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();

      URL.revokeObjectURL(url);
      showToast('Data exported successfully');
    });
  }

  function importData(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        
        if (!data || !data.entries || typeof data.entries !== 'object') {
          throw new Error('Invalid backup file');
        }

        chrome.storage.local.get(null, (existingData) => {
          if (chrome.runtime.lastError) {
            showToast('Failed to import: local storage error', 'error');
            return;
          }

          const updates = {};
          let totalImported = 0;

          Object.keys(data.entries).forEach(key => {
            if (key.startsWith(STORAGE_PREFIX) && key !== SETTINGS_KEY && Array.isArray(data.entries[key])) {
              const cleanArray = data.entries[key].filter(item => {
                  return item && typeof item === 'object' &&
                         typeof item.text === 'string' &&
                         item.text.trim().length > 0 &&
                         typeof item.timestamp === 'number' &&
                         isFinite(item.timestamp);
              }).map(item => ({
                  text: String(item.text),
                  timestamp: Number(item.timestamp),
                  domain: String(item.domain || ''),
                  path: String(item.path || ''),
                  inputId: String(item.inputId || ''),
                  sessionId: String(item.sessionId || '')
              }));

              if (cleanArray.length > 0) {
                let mergedArray = cleanArray;
                const existingList = existingData[key];
                if (existingList && Array.isArray(existingList)) {
                  const seen = new Set();
                  const combined = [...cleanArray, ...existingList];
                  mergedArray = [];
                  combined.forEach(item => {
                    const uniqueKey = `${item.text}_${item.timestamp}`;
                    if (!seen.has(uniqueKey)) {
                      seen.add(uniqueKey);
                      mergedArray.push(item);
                    }
                  });
                  mergedArray.sort((a, b) => b.timestamp - a.timestamp);
                }
                updates[key] = mergedArray;
                totalImported += cleanArray.length;
              }
            }
          });

          // Handle settings import as well in the same batch
          if (data.settings && typeof data.settings === 'object') {
            const cleanSettings = {};
            if (typeof data.settings.enabled === 'boolean') cleanSettings.enabled = data.settings.enabled;
            if (typeof data.settings.clipboard === 'boolean') cleanSettings.clipboard = data.settings.clipboard;
            if (typeof data.settings.shortcut === 'boolean') cleanSettings.shortcut = data.settings.shortcut;
            if (typeof data.settings.syncEnabled === 'boolean') cleanSettings.syncEnabled = data.settings.syncEnabled;
            if (Number.isInteger(data.settings.cleanupDays)) {
                cleanSettings.cleanupDays = Math.max(0, data.settings.cleanupDays);
            }
            if (Number.isInteger(data.settings.historyLimit)) {
                cleanSettings.historyLimit = Math.max(1, Math.min(50, data.settings.historyLimit));
            }
            if (Number.isInteger(data.settings.debounce)) {
                cleanSettings.debounce = Math.max(500, Math.min(5000, data.settings.debounce));
            }
            if (Array.isArray(data.settings.blacklist)) {
                cleanSettings.blacklist = data.settings.blacklist
                    .map(s => {
                        let val = String(s).trim().toLowerCase();
                        val = val.replace(/^(https?:\/\/)?(www\.)?(\*\.)?/, '');
                        val = val.split('/')[0];
                        return val;
                    })
                    .filter(s => s.length > 0);
            }
            updates[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, ...existingData[SETTINGS_KEY], ...cleanSettings };
          }

          if (Object.keys(updates).length > 0) {
            chrome.storage.local.set(updates, () => {
              if (chrome.runtime.lastError) {
                showToast('Failed to save imported data', 'error');
                return;
              }
              loadSettings();
              loadStats();
              showToast(`Imported ${totalImported} entries`);
            });
          } else {
            showToast('No new entries to import');
          }
        });
      } catch (err) {
        showToast('Failed to import: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  function wipeAllData() {
    if (!isExtensionAlive()) {
      showToast('Extension context unavailable', 'error');
      return;
    }
    chrome.storage.local.get(null, (items) => {
      if (!isExtensionAlive()) return;
      if (chrome.runtime.lastError || !items) {
        showToast('Failed to wipe data', 'error');
        return;
      }

      const keysToRemove = Object.keys(items).filter(k => k.startsWith(STORAGE_PREFIX) && k !== SETTINGS_KEY);
      
      if (keysToRemove.length === 0) {
        showToast('No data to wipe');
        return;
      }

      chrome.storage.local.remove(keysToRemove, () => {
        if (!isExtensionAlive()) return;
        if (chrome.runtime.lastError) {
          showToast('Failed to wipe data', 'error');
          return;
        }
        loadStats();
        showToast('All data wiped');
      });
    });
  }

  function runCleanup(days) {
    if (days <= 0) return;
    if (!isExtensionAlive()) return;

    const cutoff = Date.now() - (days * 24 * 60 * 60 * 1000);

    chrome.storage.local.get(null, (items) => {
      if (!isExtensionAlive()) return;
      if (chrome.runtime.lastError || !items) return;

      const updates = {};
      const removes = [];
      let changed = false;

      Object.keys(items).forEach(key => {
        if (!key.startsWith(STORAGE_PREFIX) || key === SETTINGS_KEY) return;
        
        const arr = items[key];
        if (Array.isArray(arr)) {
          const filtered = arr.filter(item => item && item.timestamp && item.timestamp > cutoff);
          if (filtered.length !== arr.length) {
            changed = true;
            if (filtered.length === 0) {
              removes.push(key);
            } else {
              updates[key] = filtered;
            }
          }
        }
      });

      if (changed) {
        const checkCompleted = () => {
          if (isExtensionAlive()) loadStats();
        };

        if (Object.keys(updates).length > 0 && removes.length > 0) {
          chrome.storage.local.set(updates, () => {
            chrome.storage.local.remove(removes, checkCompleted);
          });
        } else if (Object.keys(updates).length > 0) {
          chrome.storage.local.set(updates, checkCompleted);
        } else if (removes.length > 0) {
          chrome.storage.local.remove(removes, checkCompleted);
        }
      }
    });
  }



  document.addEventListener('DOMContentLoaded', () => {
    if (!isExtensionAlive()) {
      showToast('Extension context unavailable', 'error');
      return;
    }

    loadSettings();
    loadStats();

    var tabs = document.querySelectorAll('.tab');
    tabs.forEach(function(tab) {
      tab.addEventListener('click', function() {
        var target = this.getAttribute('data-target');
        tabs.forEach(function(t) {
          t.classList.remove('active');
          t.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('.pane').forEach(function(p) { p.classList.remove('active'); });
        this.classList.add('active');
        this.setAttribute('aria-selected', 'true');
        document.getElementById('pane-' + target).classList.add('active');
      });
    });

    const tabList = document.querySelector('.tabs');
    if (tabList) {
      tabList.addEventListener('keydown', (e) => {
        const activeTab = document.activeElement;
        if (!activeTab || !activeTab.classList.contains('tab')) return;
        
        const tabArray = Array.from(tabs);
        const index = tabArray.indexOf(activeTab);
        if (index === -1) return;
        
        let nextIndex = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          nextIndex = (index + 1) % tabArray.length;
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          nextIndex = (index - 1 + tabArray.length) % tabArray.length;
        } else if (e.key === 'Home') {
          nextIndex = 0;
        } else if (e.key === 'End') {
          nextIndex = tabArray.length - 1;
        }
        
        if (nextIndex !== -1) {
          e.preventDefault();
          tabArray[nextIndex].focus();
          tabArray[nextIndex].click();
        }
      });
    }

    document.querySelectorAll('input[type="checkbox"], select, input[type="number"], textarea').forEach(el => {
      el.addEventListener('change', () => {
        const settings = getCurrentSettings();
        saveSettings(settings);
        showToast('Settings saved');

        if (settings.cleanupDays > 0) {
          runCleanup(settings.cleanupDays);
        }
      });
    });

    document.getElementById('btnExport').addEventListener('click', exportData);
    document.getElementById('btnImport').addEventListener('click', () => {
      document.getElementById('fileImport').click();
    });
    document.getElementById('fileImport').addEventListener('change', (e) => {
      if (e.target.files[0]) {
        importData(e.target.files[0]);
        e.target.value = '';
      }
    });

    document.getElementById('btnWipe').addEventListener('click', () => {
      showConfirm(
        'Wipe All Data?',
        'This will permanently delete all saved text entries. This cannot be undone.',
        wipeAllData
      );
    });


    document.getElementById('btnResetBlacklist').addEventListener('click', () => {
      const defaultSites = ['paypal.com', 'stripe.com', '1password.com', 'bitwarden.com'];
      document.getElementById('settingBlacklist').value = defaultSites.join('\n');
      const settings = getCurrentSettings();
      settings.blacklist = defaultSites;
      saveSettings(settings);
      showToast('Excluded sites reset to defaults');
    });

    document.getElementById('btnClearBlacklist').addEventListener('click', () => {
      document.getElementById('settingBlacklist').value = '';
      const settings = getCurrentSettings();
      settings.blacklist = [];
      saveSettings(settings);
      showToast('Excluded sites list cleared');
    });

    if (chrome.commands) {
      chrome.commands.getAll((commands) => {
        const cmd = commands.find(c => c.name === 'restore-last');
        if (cmd && cmd.shortcut) {
          document.getElementById('currentShortcutDisplay').textContent = cmd.shortcut;
        } else {
          document.getElementById('currentShortcutDisplay').textContent = 'Not set';
        }
      });
    }

    const btnChangeShortcut = document.getElementById('btnChangeShortcut');
    if (btnChangeShortcut) {
      btnChangeShortcut.addEventListener('click', () => {
        chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
      });
    }

    window.addEventListener('beforeunload', () => {
      if (isExtensionAlive()) {
        const settings = getCurrentSettings();
        saveSettings(settings);
      }
    });
  });

})();
