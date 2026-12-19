import { DocsifyOptions, PasswordProtection } from '../types/docsify-options.js';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeLogoAlign(value: DocsifyOptions['logoAlign']): 'left' | 'center' | 'right' {
  if (value === 'center' || value === 'right') {
    return value;
  }
  return 'left';
}

function buildDocsifyConfig(options: DocsifyOptions): string {
  const plugins: string[] = [];

  if (options.logo && options.logoPosition === 'below') {
    const logoSrc = JSON.stringify(`./${options.logo}`);
    const logoAlign = JSON.stringify(safeLogoAlign(options.logoAlign));
    plugins.push(`function(hook) {
      hook.doneEach(function() {
        var h1 = document.querySelector('article h1, .markdown-section h1, #main h1');
        if (h1 && !h1.nextElementSibling?.classList?.contains('docsify-logo')) {
          var logoDiv = document.createElement('div');
          logoDiv.className = 'docsify-logo';
          logoDiv.style.textAlign = ${logoAlign};
          logoDiv.style.padding = '10px';
          var img = document.createElement('img');
          img.src = ${logoSrc};
          img.alt = 'Logo';
          img.style.maxWidth = '200px';
          logoDiv.appendChild(img);
          h1.parentNode.insertBefore(logoDiv, h1.nextSibling);
        }
      });
    }`);
  }

  const pluginEntry = plugins.length ? `,\n  "plugins": [${plugins.join(', ')}]` : '';

  return `{
  "name": ${JSON.stringify(options.name)},
  "repo": ${JSON.stringify(options.repo)},
  "loadSidebar": ${options.loadSidebar},
  "auto2top": ${options.auto2top},
  "homepage": ${JSON.stringify(options.homepage)},
  "stylesheet": ${JSON.stringify(options.stylesheet)},
  "supportSearch": ${options.supportSearch},
  "mermaidConfig": {
    "querySelector": ".mermaid"
  }${pluginEntry}
}`;
}

export function getPasswordProtectionScript(passwordProtection: PasswordProtection): string {
  const paramsJson = JSON.stringify(passwordProtection);
  return `<script>
  window.__C4DSL_PASSWORD_PROTECTION__ = ${paramsJson};
  </script>
  <script>
  (function() {
    var STORAGE_KEY = 'c4dslbuilder-dek';
    var params = window.__C4DSL_PASSWORD_PROTECTION__;

    function b64ToBytes(b64) {
      var binary = atob(b64);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }

    function bytesToB64(bytes) {
      var binary = '';
      var arr = new Uint8Array(bytes);
      for (var i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
      return btoa(binary);
    }

    async function deriveKek(password, saltB64, iterations) {
      var enc = new TextEncoder();
      var keyMaterial = await crypto.subtle.importKey(
        'raw',
        enc.encode(password),
        'PBKDF2',
        false,
        ['deriveKey']
      );
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: b64ToBytes(saltB64), iterations: iterations, hash: 'SHA-256' },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
    }

    async function unwrapDek(password) {
      var kek = await deriveKek(password, params.salt, params.iterations);
      var wrapped = b64ToBytes(params.wrappedDek);
      var dekBytes = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: b64ToBytes(params.wrapIv) },
        kek,
        wrapped
      );
      return crypto.subtle.importKey('raw', dekBytes, { name: 'AES-GCM' }, true, ['decrypt']);
    }

    async function exportDek(dek) {
      var raw = await crypto.subtle.exportKey('raw', dek);
      return bytesToB64(raw);
    }

    async function importDek(dekB64) {
      return crypto.subtle.importKey('raw', b64ToBytes(dekB64), { name: 'AES-GCM' }, false, ['decrypt']);
    }

    function isEncryptedEnvelope(text) {
      if (!text) return false;
      try {
        var parsed = JSON.parse(text);
        return parsed && parsed.v === 1 && parsed.alg === 'AES-GCM' && typeof parsed.iv === 'string' && typeof parsed.ct === 'string';
      } catch (e) {
        return false;
      }
    }

    async function decryptText(envelopeJson, dek) {
      var envelope = JSON.parse(envelopeJson);
      var plainBuffer = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: b64ToBytes(envelope.iv) },
        dek,
        b64ToBytes(envelope.ct)
      );
      return new TextDecoder().decode(plainBuffer);
    }

    function shouldDecrypt(url) {
      var clean = (url || '').split('?')[0].toLowerCase();
      return clean.endsWith('.md') || clean.endsWith('.markdown') || clean.endsWith('.yml') || clean.endsWith('.yaml') || clean.endsWith('_sidebar.md');
    }

    function installFetchWrapper(dek) {
      var originalFetch = window.fetch.bind(window);
      window.fetch = async function(input, init) {
        var response = await originalFetch(input, init);
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        if (!shouldDecrypt(url)) return response;
        var text = await response.clone().text();
        if (!isEncryptedEnvelope(text)) return response;
        try {
          var decrypted = await decryptText(text, dek);
          return new Response(decrypted, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers
          });
        } catch (e) {
          console.error('Failed to decrypt content:', url, e);
          return response;
        }
      };
    }

    function showPrompt(message) {
      var app = document.getElementById('app');
      if (app) app.style.display = 'none';
      var existing = document.getElementById('c4dsl-password-gate');
      if (existing) existing.remove();
      var gate = document.createElement('div');
      gate.id = 'c4dsl-password-gate';
      gate.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:100vh;font-family:sans-serif;padding:24px;box-sizing:border-box;';
      gate.innerHTML = ''
        + '<div style="max-width:32rem;width:100%;">'
        + '<h2 style="margin-top:0;">Password required</h2>'
        + '<p style="color:#555;line-height:1.5;">This is a client-side deterrent. It encrypts the published documentation content to block casual access and direct file links, but it is not secure access control. A determined person who has the files may still be able to recover the content. For real access control, use hosting protection such as Cloudflare Access, Netlify access control, Vercel Deployment Protection, or basic auth.</p>'
        + '<label for="c4dsl-pwd" style="display:block;margin-bottom:8px;">Password</label>'
        + '<input type="password" id="c4dsl-pwd" placeholder="Enter password" style="width:100%;padding:10px;font-size:16px;box-sizing:border-box;">'
        + '<button id="c4dsl-unlock" style="margin-top:12px;padding:10px 16px;font-size:16px;cursor:pointer;">Unlock</button>'
        + '<div id="c4dsl-msg" style="color:#b00020;margin-top:12px;min-height:1.2em;"></div>'
        + '</div>';
      document.body.insertBefore(gate, document.body.firstChild);
      var input = document.getElementById('c4dsl-pwd');
      var button = document.getElementById('c4dsl-unlock');
      var msg = document.getElementById('c4dsl-msg');
      function setMessage(text) { if (msg) msg.textContent = text || ''; }
      async function handleUnlock() {
        setMessage('');
        var password = input ? input.value : '';
        if (!password) { setMessage('Password cannot be empty.'); return; }
        button.disabled = true;
        button.textContent = 'Unlocking...';
        try {
          var dek = await unwrapDek(password);
          var dekB64 = await exportDek(dek);
          sessionStorage.setItem(STORAGE_KEY, dekB64);
          window.location.reload();
        } catch (e) {
          sessionStorage.removeItem(STORAGE_KEY);
          setMessage('Wrong password, or the protected content could not be unlocked.');
          button.disabled = false;
          button.textContent = 'Unlock';
        }
      }
      if (button) button.addEventListener('click', function() { void handleUnlock(); });
      if (input) input.addEventListener('keypress', function(event) {
        if (event.key === 'Enter') { void handleUnlock(); }
      });
      if (message) setMessage(message);
      if (input) input.focus();
    }

    window.__C4DSL_LOAD_PROTECTED_SITE__ = async function(loadSite) {
      var stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        try {
          var dek = await importDek(stored);
          installFetchWrapper(dek);
          loadSite();
          return;
        } catch (e) {
          sessionStorage.removeItem(STORAGE_KEY);
        }
      }
      showPrompt();
    };
  })();
  </script>`;
}

function getDocsifyScripts(options: DocsifyOptions): string {
  return `  <script>
  window.$docsify = ${buildDocsifyConfig(options)};
  </script>
  <script src="//unpkg.com/docsify/lib/docsify.min.js"></script>
  <script src="//cdn.jsdelivr.net/npm/d3@7"></script>
  <script type="module">
      import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs";
      mermaid.initialize({ startOnLoad: true });
      window.mermaid = mermaid;
  </script>
  <script src="//unpkg.com/docsify-mermaid@2.0.1/dist/docsify-mermaid.js"></script>
  <script src="//unpkg.com/docsify-mermaid-zoom/dist/docsify-mermaid-zoom.js"></script>
  <script src="//cdn.jsdelivr.net/npm/docsify/lib/plugins/zoom-image.min.js"></script>${options.supportSearch ? '\n  <script src="//cdn.jsdelivr.net/npm/docsify/lib/plugins/search.min.js"></script>' : ''}`;
}

function getProtectedDocsifyLoader(options: DocsifyOptions): string {
  const config = buildDocsifyConfig(options);
  const searchScript = options.supportSearch
    ? `loadScript('//cdn.jsdelivr.net/npm/docsify/lib/plugins/search.min.js');`
    : '';
  return `  <script>
  (function() {
    window.$docsify = ${config};
    function loadScript(src, type) {
      var s = document.createElement('script');
      s.src = src;
      if (type) s.type = type;
      s.async = false;
      document.body.appendChild(s);
      return s;
    }
    function loadSite() {
      var app = document.getElementById('app');
      if (app) app.style.display = '';
      var gate = document.getElementById('c4dsl-password-gate');
      if (gate) gate.remove();
      loadScript('//unpkg.com/docsify/lib/docsify.min.js');
      loadScript('//cdn.jsdelivr.net/npm/d3@7');
      var mermaidModule = document.createElement('script');
      mermaidModule.type = 'module';
      mermaidModule.textContent = "import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs'; mermaid.initialize({ startOnLoad: true }); window.mermaid = mermaid;";
      document.body.appendChild(mermaidModule);
      loadScript('//unpkg.com/docsify-mermaid@2.0.1/dist/docsify-mermaid.js');
      loadScript('//unpkg.com/docsify-mermaid-zoom/dist/docsify-mermaid-zoom.js');
      loadScript('//cdn.jsdelivr.net/npm/docsify/lib/plugins/zoom-image.min.js');
      ${searchScript}
    }
    if (window.__C4DSL_LOAD_PROTECTED_SITE__) {
      window.__C4DSL_LOAD_PROTECTED_SITE__(loadSite);
    } else {
      console.error('Password protection bootstrap did not load.');
    }
  })();
  </script>`;
}

export function docsifyTemplate(options: DocsifyOptions) {
  const logoHtml =
    options.logo && options.logoPosition !== 'below'
      ? `<div style="text-align: ${safeLogoAlign(options.logoAlign)}; padding: 10px;">
      <img src="./${escapeHtml(options.logo)}" alt="Logo" style="max-width: 200px;" />
    </div>`
      : '';

  const protectionScript = options.passwordProtection
    ? getPasswordProtectionScript(options.passwordProtection)
    : '';

  const bodyScripts = options.passwordProtection
    ? getProtectedDocsifyLoader(options)
    : getDocsifyScripts(options);

  return `<!DOCTYPE html>
  <html lang="en">

  <head>
      <meta charset="UTF-8">
      <title>${escapeHtml(options.name)}</title>
      <meta http-equiv="X-UA-Compatible" content="IE=edge,chrome=1" />
      <meta name="description" content="Description">
      <meta name="viewport"
      content="width=device-width, user-scalable=no, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0">
      <link rel="stylesheet" href="${escapeHtml(options.stylesheet)}">
  </head>

  <body>
      ${protectionScript}
      ${logoHtml}
      <div id="app"></div>
${bodyScripts}
  </body>

  </html>`;
}
