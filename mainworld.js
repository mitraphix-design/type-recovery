/**
 * Mitraphix Type Recovery — mainworld.js
 * Version: 1.2.1
 * 
 * Runs in the MAIN world (page JS context) to intercept shadow DOM creation.
 * Forces all shadow roots to mode:'open' so the content script can access
 * inputs hidden inside Web Components (e.g. Google Mixboard, Lit, Stencil apps).
 */
(function() {
    'use strict';

    if (Element.prototype.attachShadow) {
        const _origAttachShadow = Element.prototype.attachShadow;

        Element.prototype.attachShadow = function(init) {
            // Force open mode so content script can traverse into shadow roots
            if (init && init.mode === 'closed') {
                init = Object.assign({}, init, { mode: 'open' });
            }
            const shadow = _origAttachShadow.call(this, init);
            try {
                this.dispatchEvent(new CustomEvent('mtr-shadow-attached', { bubbles: true, composed: true }));
            } catch (_) {}
            return shadow;
        };
    }
})();
