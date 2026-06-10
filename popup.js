/**
 * Mitraphix Type Recovery — popup.js
 * Version: 1.2.2
 */

(function () {
  'use strict';

  const STORAGE_PREFIX = 'mtr_';
  const SETTINGS_KEY = 'mtr_settings';
  const MAX_URL_DISPLAY = 46;
  const COPY_RESET_MS = 1600;

  let allData = [];
  let searchQuery = '';

  const recoveryList = document.getElementById('recoveryList');
  const btnClear = document.getElementById('btnClear');
  const countBadge = document.getElementById('countBadge');
  const searchInput = document.getElementById('searchInput');

  function isExtensionAlive() {
    try {
      return !!(chrome && chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.local);
    } catch (_) {
      return false;
    }
  }

  function text(str) {
    return document.createTextNode(String(str));
  }

  function el(tag, className, styles) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (styles) Object.assign(e.style, styles);
    return e;
  }

  function createSvg(attrs) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    attrs.forEach(({ tag, attrs: tagAttrs }) => {
      const elem = document.createElementNS('http://www.w3.org/2000/svg', tag);
      tagAttrs.forEach(([k, v]) => elem.setAttribute(k, v));
      svg.appendChild(elem);
    });
    return svg;
  }

  const COPY_ICON = () => createSvg([
    { tag: 'rect', attrs: [['x', '9'], ['y', '9'], ['width', '13'], ['height', '13'], ['rx', '2'], ['ry', '2']] },
    { tag: 'path', attrs: [['d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1']] }
  ]);

  const CHECK_ICON = () => createSvg([
    { tag: 'polyline', attrs: [['points', '20 6 9 17 4 12']] }
  ]);

  const EDIT_ICON = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path1.setAttribute('d', 'M12 20h9');
    svg.appendChild(path1);
    const path2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path2.setAttribute('d', 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z');
    svg.appendChild(path2);
    return svg;
  };

  const SEARCH_ICON = () => createSvg([
    { tag: 'circle', attrs: [['cx', '11'], ['cy', '11'], ['r', '8']] },
    { tag: 'line', attrs: [['x1', '21'], ['y1', '21'], ['x2', '16.65'], ['y2', '16.65']] }
  ]);

  function formatTimestamp(ts) {
    try {
      const d = new Date(ts);
      if (isNaN(d.getTime())) return '';
      const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      return `${dateStr}, ${timeStr}`;
    } catch (_) {
      return '';
    }
  }

  function formatUrl(domain, path) {
    try {
      const full = (domain || '') + (path && path !== '/' ? path : '');
      return full.length > MAX_URL_DISPLAY
        ? full.slice(0, MAX_URL_DISPLAY - 1) + '…'
        : full || 'unknown';
    } catch (_) {
      return 'unknown';
    }
  }

  function isValidEntry(item) {
    return (
      item !== null &&
      typeof item === 'object' &&
      typeof item.text === 'string' &&
      item.text.trim().length > 0 &&
      typeof item.timestamp === 'number' &&
      isFinite(item.timestamp)
    );
  }

  function copyToClipboard(str, onSuccess, onFail) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(onSuccess).catch(() => {
        execCommandCopy(str, onSuccess, onFail);
      });
    } else {
      execCommandCopy(str, onSuccess, onFail);
    }
  }

  function execCommandCopy(str, onSuccess, onFail) {
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) { onSuccess && onSuccess(); }
      else { onFail && onFail(); }
    } catch (_) {
      onFail && onFail();
    }
  }

  function showLoading() {
    recoveryList.innerHTML = '';
    const wrap = el('div', 'loading-state');
    const spinner = el('div', 'spinner');
    const msg = el('span');
    msg.appendChild(text('Loading…'));
    wrap.appendChild(spinner);
    wrap.appendChild(msg);
    recoveryList.appendChild(wrap);
  }

  function showEmpty() {
    recoveryList.innerHTML = '';
    updateBadge(0);
    const wrap = el('div', 'empty-state');
    const iconWrap = el('div', 'empty-icon');
    iconWrap.appendChild(EDIT_ICON());
    const h3 = el('h3');
    h3.appendChild(text(searchQuery ? 'No matches found' : 'No saved text yet'));
    const p = el('p');
    p.appendChild(text(searchQuery ? `No saved text matches "${searchQuery}"` : 'Start typing in any web form and your text will be auto-saved here for recovery.'));
    wrap.appendChild(iconWrap);
    wrap.appendChild(h3);
    wrap.appendChild(p);
    recoveryList.appendChild(wrap);
  }

  function showError(msg) {
    recoveryList.innerHTML = '';
    updateBadge(0);
    const wrap = el('div', 'error-state');
    wrap.appendChild(text(msg || 'An error occurred. Please try again.'));
    recoveryList.appendChild(wrap);
  }

  function updateBadge() {
    if (!countBadge) return;
    const displayCount = searchQuery ? filteredData().length : allData.length;
    if (displayCount > 0) {
      countBadge.textContent = displayCount + (displayCount === 1 ? ' entry' : ' entries');
      countBadge.classList.add('visible');
    } else {
      countBadge.textContent = '';
      countBadge.classList.remove('visible');
    }
  }

  function filteredData() {
    if (!searchQuery) return allData;
    const query = searchQuery.toLowerCase();
    return allData.filter(item =>
      item.text.toLowerCase().includes(query) ||
      (item.domain && item.domain.toLowerCase().includes(query)) ||
      (item.path && item.path.toLowerCase().includes(query))
    );
  }

  function highlightText(textContent, query) {
    const fragment = document.createDocumentFragment();
    const lowerText = textContent.toLowerCase();
    const lowerQuery = query.toLowerCase();
    let lastIndex = 0;
    let index = lowerText.indexOf(lowerQuery);

    while (index !== -1) {
      if (index > lastIndex) {
        fragment.appendChild(text(textContent.substring(lastIndex, index)));
      }
      const highlight = document.createElement('mark');
      highlight.style.cssText = 'background:#FEF08A !important;color:#854D0E !important;padding:0 2px !important;border-radius:2px !important;';
      highlight.textContent = textContent.substring(index, index + query.length);
      fragment.appendChild(highlight);
      lastIndex = index + query.length;
      index = lowerText.indexOf(lowerQuery, lastIndex);
    }

    if (lastIndex < textContent.length) {
      fragment.appendChild(text(textContent.substring(lastIndex)));
    }

    return fragment;
  }

  function showConfirm(title, message, onConfirm) {
    const existing = document.querySelector('.confirm-overlay');
    if (existing) existing.remove();

    const triggerElement = document.activeElement;
    const overlay = el('div', 'confirm-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);

    const box = el('div', 'confirm-box');

    const h3 = el('h3');
    h3.appendChild(text(title));

    const p = el('p');
    p.appendChild(text(message));

    const actions = el('div', 'confirm-actions');

    const closeConfirm = () => {
      overlay.remove();
      if (triggerElement && typeof triggerElement.focus === 'function') {
        triggerElement.focus();
      }
    };

    const btnCancel = el('button', 'btn-cancel');
    btnCancel.type = 'button';
    btnCancel.appendChild(text('Cancel'));
    btnCancel.addEventListener('click', closeConfirm);

    const btnConfirm = el('button', 'btn-confirm-wipe');
    btnConfirm.type = 'button';
    btnConfirm.appendChild(text('Wipe All'));
    btnConfirm.addEventListener('click', () => {
      closeConfirm();
      onConfirm();
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeConfirm();
    });

    const onKey = (e) => {
      if (e.key === 'Escape') {
        closeConfirm();
        document.removeEventListener('keydown', onKey);
      }
    };
    document.addEventListener('keydown', onKey);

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
    });

    actions.appendChild(btnCancel);
    actions.appendChild(btnConfirm);
    box.appendChild(h3);
    box.appendChild(p);
    box.appendChild(actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    requestAnimationFrame(() => btnCancel.focus());
  }

  function showEditModal(data, storageKey) {
    const triggerElement = document.activeElement;
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:2147483648;display:flex;align-items:center;justify-content:center;';

    const modalBox = document.createElement('div');
    modalBox.style.cssText = 'background:var(--card-bg, #fff);border-radius:10px;padding:20px;width:380px;max-width:90%;box-shadow:0 10px 25px rgba(0,0,0,0.2);';
    modalBox.setAttribute('role', 'dialog');
    modalBox.setAttribute('aria-modal', 'true');
    modalBox.setAttribute('aria-label', 'Edit Text');

    const title = document.createElement('h3');
    title.textContent = 'Edit Text';
    title.style.cssText = 'font-size:14px;font-weight:700;margin-bottom:12px;color:var(--text-main, #1E293B);';

    const textarea = document.createElement('textarea');
    textarea.value = data.text;
    textarea.style.cssText = 'width:100%;height:150px;padding:10px;border:1px solid var(--border, #E2E8F0);border-radius:6px;font-size:13px;font-family:inherit;resize:vertical;margin-bottom:6px;';
    textarea.setAttribute('aria-label', 'Text content');

    const warning = document.createElement('div');
    warning.style.cssText = 'font-size:11px;color:#EF4444;margin-bottom:6px;display:none;font-weight:500;';
    warning.textContent = 'Text content cannot be empty';

    const charCount = document.createElement('div');
    charCount.style.cssText = 'font-size:11px;color:var(--text-muted, #64748B);text-align:right;margin-bottom:12px;';
    charCount.textContent = textarea.value.length + ' characters';

    textarea.addEventListener('input', () => {
      charCount.textContent = textarea.value.length + ' characters';
      warning.style.display = 'none';
      textarea.style.borderColor = 'var(--border, #E2E8F0)';
    });

    const btnGroup = document.createElement('div');
    btnGroup.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';

    const closeModal = () => {
      modal.remove();
      if (triggerElement && typeof triggerElement.focus === 'function') {
        triggerElement.focus();
      }
    };

    const btnCancel = document.createElement('button');
    btnCancel.textContent = 'Cancel';
    btnCancel.style.cssText = 'padding:8px 16px;border:1px solid var(--border, #E2E8F0);border-radius:6px;background:var(--bg, #F8FAFC);cursor:pointer;font-size:12px;font-weight:600;';
    btnCancel.onclick = closeModal;

    const btnCopy = document.createElement('button');
    btnCopy.textContent = 'Copy';
    btnCopy.style.cssText = 'padding:8px 16px;border:1px solid var(--border, #E2E8F0);border-radius:6px;background:var(--bg, #F8FAFC);cursor:pointer;font-size:12px;font-weight:600;';
    btnCopy.onclick = () => {
      copyToClipboard(textarea.value, () => {
        btnCopy.textContent = 'Copied!';
        setTimeout(() => { btnCopy.textContent = 'Copy'; }, 2000);
      });
    };

    const saveAction = () => {
      const newText = textarea.value.trim();
      if (newText) {
        updateEntry(data, storageKey, newText, modal, triggerElement);
      } else {
        warning.style.display = 'block';
        textarea.style.borderColor = '#EF4444';
      }
    };

    const btnSave = document.createElement('button');
    btnSave.textContent = 'Save';
    btnSave.style.cssText = 'padding:8px 16px;border:none;border-radius:6px;background:#2563EB;color:white;cursor:pointer;font-size:12px;font-weight:600;';
    btnSave.onclick = saveAction;

    btnGroup.appendChild(btnCancel);
    btnGroup.appendChild(btnCopy);
    btnGroup.appendChild(btnSave);
    modalBox.appendChild(title);
    modalBox.appendChild(textarea);
    modalBox.appendChild(warning);
    modalBox.appendChild(charCount);
    modalBox.appendChild(btnGroup);
    modal.appendChild(modalBox);
    document.body.appendChild(modal);

    modal.onclick = (e) => {
      if (e.target === modal) closeModal();
    };

    const focusableElements = [textarea, btnCancel, btnCopy, btnSave];
    modal.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        const first = focusableElements[0];
        const last = focusableElements[focusableElements.length - 1];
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
        closeModal();
      }
    });

    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.ctrlKey) {
        saveAction();
      }
    });

    requestAnimationFrame(() => {
      textarea.focus();
    });
  }

  function updateEntry(data, storageKey, newText, modal, triggerElement) {
    if (!isExtensionAlive()) return;
    chrome.storage.local.get([storageKey], (result) => {
      if (!isExtensionAlive()) return;
      if (chrome.runtime.lastError) return;

      let history = Array.isArray(result[storageKey]) ? result[storageKey] : [];

      const index = history.findIndex(item =>
        item.timestamp === data.timestamp && item.text === data.text
      );

      if (index !== -1) {
        history[index].text = newText;
        chrome.storage.local.set({ [storageKey]: history }, () => {
          if (!isExtensionAlive()) return;
          modal.remove();
          if (triggerElement && typeof triggerElement.focus === 'function') {
            triggerElement.focus();
          }
          loadDashboardData();
        });
      }
    });
  }

  function buildItemCard(data, storageKey) {
    if (!isValidEntry(data)) return null;

    const isDuplicate = allData.slice(0, allData.indexOf(data)).some(d => d.text === data.text);

    const card = el('div', 'item');
    card.setAttribute('role', 'listitem');

    const header = el('div', 'item-header');

    const domainSpan = el('span', 'domain');

    if (isDuplicate) {
      const badge = el('span', 'duplicate-badge');
      badge.style.cssText = 'font-size:9px !important;font-weight:600 !important;color:var(--warning) !important;background:var(--warning-bg) !important;border:1px solid var(--border) !important;padding:2px 6px !important;border-radius:10px !important;margin-right:6px !important;';
      badge.textContent = 'Similar';
      domainSpan.appendChild(badge);
    }

    const globeSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    globeSvg.setAttribute('width', '11');
    globeSvg.setAttribute('height', '11');
    globeSvg.setAttribute('viewBox', '0 0 24 24');
    globeSvg.setAttribute('fill', 'none');
    globeSvg.setAttribute('stroke', 'currentColor');
    globeSvg.setAttribute('stroke-width', '2');
    globeSvg.setAttribute('stroke-linecap', 'round');
    globeSvg.setAttribute('stroke-linejoin', 'round');
    globeSvg.setAttribute('aria-hidden', 'true');

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '10');
    globeSvg.appendChild(circle);

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', '2');
    line.setAttribute('y1', '12');
    line.setAttribute('x2', '22');
    line.setAttribute('y2', '12');
    globeSvg.appendChild(line);

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z');
    globeSvg.appendChild(path);

    domainSpan.appendChild(globeSvg);
    domainSpan.appendChild(text(formatUrl(data.domain, data.path)));



    const meta = el('div', 'item-meta');
    const timeSpan = el('span', 'time');
    timeSpan.appendChild(text(formatTimestamp(data.timestamp)));
    meta.appendChild(timeSpan);

    header.appendChild(domainSpan);
    header.appendChild(meta);

    const textDiv = el('div', 'item-text');
    if (searchQuery) {
      textDiv.appendChild(highlightText(data.text, searchQuery));
    } else {
      textDiv.appendChild(text(data.text));
    }

    const actions = el('div', 'item-actions');

    const btnCopy = el('button', 'btn-copy');
    btnCopy.type = 'button';
    btnCopy.title = 'Copy to clipboard';
    btnCopy.setAttribute('aria-label', 'Copy text to clipboard');
    const copyLabel = text(' Copy');
    btnCopy.appendChild(COPY_ICON());
    btnCopy.appendChild(copyLabel);

    btnCopy.addEventListener('click', (e) => {
      e.stopPropagation();
      copyToClipboard(
        data.text,
        () => {
          btnCopy.classList.add('copied');
          btnCopy.innerHTML = '';
          const check = CHECK_ICON();
          check.setAttribute('stroke-width', '3');
          btnCopy.appendChild(check);
          btnCopy.appendChild(text(' Copied!'));
          setTimeout(() => {
            btnCopy.classList.remove('copied');
            btnCopy.innerHTML = '';
            btnCopy.appendChild(COPY_ICON());
            btnCopy.appendChild(text(' Copy'));
          }, COPY_RESET_MS);
        },
        () => {
          const orig = btnCopy.textContent;
          btnCopy.textContent = 'Failed';
          setTimeout(() => { btnCopy.textContent = orig; }, COPY_RESET_MS);
        }
      );
    });

    const btnEdit = el('button', 'btn-edit');
    btnEdit.type = 'button';
    btnEdit.title = 'Edit before copying';
    btnEdit.setAttribute('aria-label', 'Edit text');
    const editIcon = EDIT_ICON();
    editIcon.style.cssText = 'width:12px;height:12px;';
    btnEdit.appendChild(editIcon);
    btnEdit.appendChild(text(' Edit'));

    btnEdit.addEventListener('click', (e) => {
      e.stopPropagation();
      showEditModal(data, storageKey);
    });

    const btnDel = el('button', 'btn-delete');
    btnDel.type = 'button';
    btnDel.title = 'Delete this entry';
    btnDel.setAttribute('aria-label', 'Delete this entry');
    btnDel.appendChild(createSvg([
      { tag: 'polyline', attrs: [['points', '3 6 5 6 21 6']] },
      { tag: 'path', attrs: [['d', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2']] }
    ]));
    btnDel.appendChild(text(' Delete'));

    btnDel.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteEntry(data, storageKey, card);
    });

    actions.appendChild(btnCopy);
    actions.appendChild(btnEdit);
    actions.appendChild(btnDel);

    card.appendChild(header);
    card.appendChild(textDiv);
    card.appendChild(actions);

    return card;
  }

  function deleteEntry(data, storageKey, cardEl) {
    if (!isExtensionAlive()) return;

    chrome.storage.local.get([storageKey], (result) => {
      if (chrome.runtime.lastError) return;

      let history = Array.isArray(result[storageKey]) ? result[storageKey] : [];

      history = history.filter(item =>
        item && !(item.timestamp === data.timestamp && item.text === data.text)
      );

      const save = (cb) => {
        if (history.length === 0) {
          chrome.storage.local.remove(storageKey, cb);
        } else {
          chrome.storage.local.set({ [storageKey]: history }, cb);
        }
      };

      save(() => {
        if (chrome.runtime.lastError) return;

        cardEl.style.transition = 'opacity 0.2s ease, transform 0.2s ease, max-height 0.25s ease, margin 0.25s ease, padding 0.25s ease';
        cardEl.style.opacity = '0';
        cardEl.style.transform = 'translateX(8px)';
        cardEl.style.maxHeight = cardEl.offsetHeight + 'px';
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            cardEl.style.maxHeight = '0';
            cardEl.style.marginBottom = '0';
            cardEl.style.paddingTop = '0';
            cardEl.style.paddingBottom = '0';
            cardEl.style.borderTopWidth = '0';
            cardEl.style.borderBottomWidth = '0';
            cardEl.style.borderColor = 'transparent';
          });
        });
        setTimeout(() => {
          cardEl.remove();
          allData = allData.filter(d => !(d.timestamp === data.timestamp && d.text === data.text));
          const remaining = recoveryList.querySelectorAll('.item');
          if (remaining.length === 0) showEmpty();
          else updateBadge();
        }, 280);
      });
    });
  }

  function loadDashboardData() {
    if (!isExtensionAlive()) {
      showError('Extension context unavailable. Please reload.');
      return;
    }

    showLoading();

    chrome.storage.local.get(null, (items) => {
      if (!isExtensionAlive()) return;
      if (chrome.runtime.lastError) {
        showError('Could not load saved data: ' + chrome.runtime.lastError.message);
        return;
      }

      if (!items || typeof items !== 'object') {
        showEmpty();
        return;
      }

      const keys = Object.keys(items).filter(k => k.startsWith(STORAGE_PREFIX) && k !== SETTINGS_KEY);

      if (keys.length === 0) {
        showEmpty();
        return;
      }

      allData = [];
      keys.forEach(key => {
        const arr = items[key];
        if (!Array.isArray(arr)) return;
        arr.forEach(item => {
          if (isValidEntry(item)) {
            allData.push({ ...item, _storageKey: key });
          }
        });
      });

      if (allData.length === 0) {
        showEmpty();
        return;
      }

      allData.sort((a, b) => b.timestamp - a.timestamp);

      renderList();
    });
  }

  function renderList() {
    recoveryList.innerHTML = '';
    const filtered = filteredData();
    updateBadge();

    if (filtered.length === 0) {
      showEmpty();
      return;
    }

    const fragment = document.createDocumentFragment();

    filtered.forEach((data) => {
      const card = buildItemCard(data, data._storageKey);
      if (card) fragment.appendChild(card);
    });

    recoveryList.appendChild(fragment);
  }

  function wipeAllData() {
    if (!isExtensionAlive()) {
      showError('Extension context unavailable.');
      return;
    }

    chrome.storage.local.get(null, (items) => {
      if (chrome.runtime.lastError) {
        showError('Could not access storage: ' + chrome.runtime.lastError.message);
        return;
      }

      const keys = Object.keys(items || {}).filter(k => k.startsWith(STORAGE_PREFIX) && k !== SETTINGS_KEY);

      if (keys.length === 0) {
        showEmpty();
        return;
      }

      chrome.storage.local.remove(keys, () => {
        if (!isExtensionAlive()) return;
        if (chrome.runtime.lastError) {
          showError('Could not wipe data: ' + chrome.runtime.lastError.message);
          return;
        }
        allData = [];
        showEmpty();
      });
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value.trim();
      renderList();
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        searchInput.value = '';
        searchQuery = '';
        renderList();
        searchInput.blur();
      }
    });
  }

  if (btnClear) {
    btnClear.addEventListener('click', () => {
      showConfirm(
        'Wipe All Saved Text?',
        'This will permanently delete all recovered text across all websites. This cannot be undone.',
        wipeAllData
      );
    });
  }

  let loaded = false;
  function init() {
    if (loaded) return;
    loaded = true;
    loadDashboardData();
  }

  document.addEventListener('DOMContentLoaded', () => {
    init();
    
    var btnSettings = document.getElementById('btnSettings');
    if (btnSettings) {
      btnSettings.addEventListener('click', function(e) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (!isExtensionAlive()) return;
        var url = chrome.runtime.getURL('settings.html');
        chrome.tabs.create({ url: url });
      });
    }
  });

  if (document.readyState !== 'loading') {
    init();
  }

})();
