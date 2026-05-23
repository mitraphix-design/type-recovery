/**
 * Mitraphix Type Recovery — settings.js
 * Version: 1.2.0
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
    blacklist: []
  };

  function isExtensionAlive() {
    try {
      return !!(chrome && chrome.runtime && chrome.runtime.id);
    } catch (_) {
      return false;
    }
  }

  function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = 'toast show ' + type;
    setTimeout(() => {
      toast.className = 'toast';
    }, 3000);
  }

  function loadSettings() {
    chrome.storage.local.get([SETTINGS_KEY], (result) => {
      const settings = { ...DEFAULT_SETTINGS, ...result[SETTINGS_KEY] };
      
      document.getElementById('settingEnabled').checked = settings.enabled;
      document.getElementById('settingClipboard').checked = settings.clipboard;
      document.getElementById('settingShortcut').checked = settings.shortcut;
      document.getElementById('settingCleanup').value = settings.cleanupDays;
      document.getElementById('settingHistoryLimit').value = settings.historyLimit;
      document.getElementById('settingDebounce').value = settings.debounce;
      document.getElementById('settingSync').checked = settings.syncEnabled;
      document.getElementById('settingBlacklist').value = settings.blacklist.join('\n');
    });
  }

  function saveSettings(settings) {
    chrome.storage.local.set({ [SETTINGS_KEY]: settings }, () => {
      if (chrome.runtime.lastError) {
        showToast('Failed to save settings', 'error');
      }
    });
  }

  function loadStats() {
    chrome.storage.local.get(null, (items) => {
      if (chrome.runtime.lastError) return;

      let totalEntries = 0;
      let totalDomains = new Set();

      Object.keys(items).forEach(key => {
        if (!key.startsWith(STORAGE_PREFIX) || key === SETTINGS_KEY) return;
        
        const arr = items[key];
        if (Array.isArray(arr)) {
          totalEntries += arr.length;
          arr.forEach(item => {
            if (item.domain) totalDomains.add(item.domain);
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
    return {
      enabled: document.getElementById('settingEnabled').checked,
      clipboard: document.getElementById('settingClipboard').checked,
      shortcut: document.getElementById('settingShortcut').checked,
      cleanupDays: parseInt(document.getElementById('settingCleanup').value, 10),
      historyLimit: parseInt(document.getElementById('settingHistoryLimit').value, 10),
      debounce: parseInt(document.getElementById('settingDebounce').value, 10),
      syncEnabled: document.getElementById('settingSync').checked,
      blacklist: document.getElementById('settingBlacklist').value
        .split('\n')
        .map(s => s.trim().toLowerCase())
        .filter(s => s.length > 0)
    };
  }

  function showConfirm(title, message, onConfirm) {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.45);z-index:200;display:flex;align-items:center;justify-content:center;';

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

    const btnCancel = document.createElement('button');
    btnCancel.textContent = 'Cancel';
    btnCancel.style.cssText = 'font-size:12px;font-weight:600;padding:6px 14px;border-radius:6px;cursor:pointer;border:1px solid var(--border);background:var(--bg);color:var(--text-muted);font-family:inherit;';
    btnCancel.onclick = () => overlay.remove();

    const btnConfirm = document.createElement('button');
    btnConfirm.textContent = 'Confirm';
    btnConfirm.style.cssText = 'font-size:12px;font-weight:600;padding:6px 14px;border-radius:6px;cursor:pointer;border:1px solid #EF4444;background:#EF4444;color:white;font-family:inherit;';
    btnConfirm.onclick = () => {
      overlay.remove();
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
      if (e.target === overlay) overlay.remove();
    };
  }

  function exportData() {
    chrome.storage.local.get(null, (items) => {
      if (chrome.runtime.lastError) {
        showToast('Failed to export data', 'error');
        return;
      }

      const exportData = {
        version: '1.2.0',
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
        
        if (!data.entries || typeof data.entries !== 'object') {
          throw new Error('Invalid backup file');
        }

        let imported = 0;
        Object.keys(data.entries).forEach(key => {
          if (key.startsWith(STORAGE_PREFIX) && Array.isArray(data.entries[key])) {
            chrome.storage.local.set({ [key]: data.entries[key] });
            imported += data.entries[key].length;
          }
        });

        if (data.settings) {
          chrome.storage.local.set({ [SETTINGS_KEY]: data.settings });
          loadSettings();
        }

        loadStats();
        showToast(`Imported ${imported} entries`);
      } catch (err) {
        showToast('Failed to import: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  function wipeAllData() {
    chrome.storage.local.get(null, (items) => {
      if (chrome.runtime.lastError) {
        showToast('Failed to wipe data', 'error');
        return;
      }

      const keysToRemove = Object.keys(items).filter(k => k.startsWith(STORAGE_PREFIX));
      
      if (keysToRemove.length === 0) {
        showToast('No data to wipe');
        return;
      }

      chrome.storage.local.remove(keysToRemove, () => {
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

    const cutoff = Date.now() - (days * 24 * 60 * 60 * 1000);

    chrome.storage.local.get(null, (items) => {
      if (chrome.runtime.lastError) return;

      let changed = false;
      Object.keys(items).forEach(key => {
        if (!key.startsWith(STORAGE_PREFIX) || key === SETTINGS_KEY) return;
        
        const arr = items[key];
        if (Array.isArray(arr)) {
          const filtered = arr.filter(item => item.timestamp && item.timestamp > cutoff);
          if (filtered.length !== arr.length) {
            changed = true;
            if (filtered.length === 0) {
              chrome.storage.local.remove(key);
            } else {
              chrome.storage.local.set({ [key]: filtered });
            }
          }
        }
      });

      if (changed) {
        loadStats();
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
        tabs.forEach(function(t) { t.classList.remove('active'); });
        document.querySelectorAll('.pane').forEach(function(p) { p.classList.remove('active'); });
        this.classList.add('active');
        document.getElementById('pane-' + target).classList.add('active');
      });
    });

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


    document.getElementById('btnClearBlacklist').addEventListener('click', () => {
      document.getElementById('settingBlacklist').value = '';
      const settings = getCurrentSettings();
      settings.blacklist = [];
      saveSettings(settings);
      showToast('Blacklist cleared');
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
  });

})();
