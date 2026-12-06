// Additional UI polish injected into the proxied OpenCode web app.
// Kept separate from the runtime patch script so both concerns stay readable.
//
// The selectors below target stable `data-component` / `data-slot` attributes
// used by the upstream OpenCode web bundle. They intentionally avoid layout
// rewrites: only borders, shadows, spacing, typography, and state accents are
// adjusted so existing behavior (streaming, sessions, attachments, tools)
// remains untouched.

export const INJECTED_UI_STYLE = /*html*/ `
<style id="oc-chat-ui-polish">
  :root {
    --oc-neon-rgb: 94, 234, 212;
  }

  /* ── Chat composer ─────────────────────────────────────────────────── */
  form[data-component="prompt-input-v2"] {
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 14px;
    background-color: var(--v2-background-bg-base, #0c0c0c);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.025),
      0 0 0 0 rgba(var(--oc-neon-rgb), 0);
    transition:
      border-color 180ms ease,
      box-shadow 220ms ease,
      background-color 180ms ease;
  }

  form[data-component="prompt-input-v2"]:hover {
    border-color: rgba(255, 255, 255, 0.13);
  }

  form[data-component="prompt-input-v2"]:focus-within {
    border-color: rgba(var(--oc-neon-rgb), 0.42);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.03),
      0 0 0 1px rgba(var(--oc-neon-rgb), 0.16),
      0 0 18px -6px rgba(var(--oc-neon-rgb), 0.38);
  }

  form[data-component="prompt-input-v2"] [data-component="prompt-input"] {
    caret-color: rgba(var(--oc-neon-rgb), 0.9);
  }

  form[data-component="prompt-input-v2"] [data-component="prompt-input"]::selection {
    background: rgba(var(--oc-neon-rgb), 0.18);
  }

  form[data-component="prompt-input-v2"] [data-component="prompt-input-v2-attachments"] {
    padding-inline: 6px;
  }

  form[data-component="prompt-input-v2"] button {
    transition:
      background-color 150ms ease,
      color 150ms ease,
      opacity 150ms ease;
  }

  /* ── Agent activity ────────────────────────────────────────────────── */
  [data-component="session-turn"][data-oc-thinking="true"] {
    box-shadow: inset 2px 0 0 rgba(var(--oc-neon-rgb), 0.08);
    transition: box-shadow 240ms ease;
  }

  [data-component="session-turn"][data-oc-executing="true"] {
    box-shadow: inset 2px 0 0 rgba(var(--oc-neon-rgb), 0.12);
    transition: box-shadow 240ms ease;
  }

  [data-slot="session-turn-thinking"] {
    position: relative;
    padding-inline-start: 12px;
  }

  [data-slot="session-turn-thinking"]::before {
    content: "";
    position: absolute;
    inset-block: 3px;
    inset-inline-start: 0;
    width: 2px;
    border-radius: 2px;
    background: linear-gradient(
      180deg,
      rgba(var(--oc-neon-rgb), 0.55),
      rgba(var(--oc-neon-rgb), 0.06)
    );
  }

  [data-slot="session-turn-thinking"] [data-component="spinner"] {
    color: rgba(var(--oc-neon-rgb), 0.8);
  }

  [data-component="tool-status-title"][data-active="true"] [data-slot="tool-status-active"] {
    color: rgba(var(--oc-neon-rgb), 0.92);
  }

  [data-component="tool-trigger"][data-clickable="true"] {
    border-radius: 6px;
    transition: box-shadow 150ms ease;
  }

  [data-component="tool-trigger"][data-clickable="true"]:hover {
    box-shadow: 0 0 0 4px var(--v2-overlay-simple-overlay-hover, rgba(255, 255, 255, 0.035));
  }

  [data-component="progress-circle-v2"] [data-slot="progress-circle-v2-progress"] {
    stroke: rgba(var(--oc-neon-rgb), 0.9);
  }

  /* ── Changed files ─────────────────────────────────────────────────── */
  [data-slot="session-turn-diffs-header"] {
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  }

  [data-slot="session-turn-diffs-label"] {
    letter-spacing: 0.01em;
  }

  [data-slot="session-turn-diff-filename"],
  [data-slot="session-turn-diff-directory"] {
    font-family: var(--vscode-editor-font-family, var(--font-family-mono, monospace));
  }

  [data-slot="session-turn-diff-changes"] {
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.01em;
  }

  [data-slot="session-turn-diff-trigger"] {
    border-radius: 6px;
    transition: box-shadow 150ms ease;
  }

  [data-slot="session-turn-diff-trigger"]:hover {
    box-shadow: 0 0 0 4px var(--v2-overlay-simple-overlay-hover, rgba(255, 255, 255, 0.035));
  }

  /* ── Long-form response scanning ───────────────────────────────────── */
  [data-slot="session-turn-assistant-content"] [data-component="markdown"] h2:not(:first-child) {
    margin-top: 30px;
    padding-top: 14px;
    border-top: 1px solid rgba(255, 255, 255, 0.055);
  }

  [data-slot="session-turn-assistant-content"] [data-component="markdown"] h3 {
    margin-top: 22px;
  }

  @media (prefers-reduced-motion: reduce) {
    form[data-component="prompt-input-v2"],
    form[data-component="prompt-input-v2"] button,
    [data-component="session-turn"][data-oc-thinking="true"],
    [data-component="session-turn"][data-oc-executing="true"],
    [data-component="tool-trigger"][data-clickable="true"],
    [data-slot="session-turn-diff-trigger"] {
      transition: none;
    }
  }
</style>
`;

export const INJECTED_UI_SCRIPT = /*html*/ `
<script>
  (function () {
    "use strict";

    function init() {
      var root = document.getElementById("root");
      if (!root || typeof MutationObserver === "undefined") return;

      var scheduled = false;

      function setFlag(el, name, on) {
        if (on) {
          if (el.getAttribute(name) !== "true") el.setAttribute(name, "true");
        } else if (el.hasAttribute(name)) {
          el.removeAttribute(name);
        }
      }

      function tagTurn(turn) {
        var thinkingEl = turn.querySelector('[data-slot="session-turn-thinking"]');
        var thinking = !!(
          thinkingEl && thinkingEl.querySelector('[data-component="spinner"]')
        );

        var executing = !!(
          turn.querySelector('[data-component="tool-status-title"][data-active="true"]') ||
          turn.querySelector('[data-slot="basic-tool-tool-spinner"] [data-component="spinner"]') ||
          turn.querySelector('[data-component="task-tool-spinner"] [data-component="spinner"]')
        );

        setFlag(turn, "data-oc-thinking", thinking);
        setFlag(turn, "data-oc-executing", executing);
      }

      function scan() {
        scheduled = false;
        var turns = root.querySelectorAll('[data-component="session-turn"]');
        for (var i = 0; i < turns.length; i++) {
          tagTurn(turns[i]);
        }
      }

      function schedule() {
        if (scheduled) return;
        scheduled = true;
        if (window.requestAnimationFrame) {
          window.requestAnimationFrame(scan);
        } else {
          window.setTimeout(scan, 16);
        }
      }

      var observer = new MutationObserver(schedule);
      observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-active", "data-expanded"],
      });

      window.addEventListener(
        "beforeunload",
        function () {
          observer.disconnect();
        },
        { once: true },
      );

      schedule();
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
      init();
    }
  })();
</script>
`;
