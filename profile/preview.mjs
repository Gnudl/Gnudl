import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const PORT = Number(process.env.PORT || 4173);

function renderStackHtml(config, theme) {
  const projects = (config.projects ?? []).slice(0, 4);
  const links = (config.links ?? []).slice(0, 4);
  const img = (name, alt, width) =>
    `<img src="/profile/cards/${name}-${theme}.svg" alt="${alt.replace(/"/g, '&quot;')}" style="width:${width};height:auto;display:block;" />`;

  return `
    <div class="gh-readme gh-${theme}">
      <div class="gh-bar">
        <span class="gh-path">${config.username} / <strong>README.md</strong></span>
        <span class="gh-badge">${theme.toUpperCase()} MODE · 896px</span>
      </div>
      <div class="gh-body">
        <div class="row">${img('header', `${config.shortName} header`, '100%')}</div>
        <div class="row">${img('about', 'About git log', '100%')}</div>
        <div class="row">${img('stack', 'Tech stack', '100%')}</div>
        <div class="row pair">
          ${img('stats', 'GitHub stats', '49%')}
          ${img('languages', 'Top languages', '49%')}
        </div>
        <div class="row">${img('streak', 'Contribution streak', '100%')}</div>
        <div class="row">${img('projects-heading', 'Projects heading', '100%')}</div>
        <div class="row pair">
          <a href="${projects[0].url}" target="_blank" rel="noreferrer" style="width:49%">${img('project-0', projects[0].name, '100%')}</a>
          <a href="${projects[1].url}" target="_blank" rel="noreferrer" style="width:49%">${img('project-1', projects[1].name, '100%')}</a>
        </div>
        <div class="row pair">
          <a href="${projects[2].url}" target="_blank" rel="noreferrer" style="width:49%">${img('project-2', projects[2].name, '100%')}</a>
          <a href="${projects[3].url}" target="_blank" rel="noreferrer" style="width:49%">${img('project-3', projects[3].name, '100%')}</a>
        </div>
        <div class="row quad">
          ${links
            .map(
              (l, i) =>
                `<a href="${l.url}" target="_blank" rel="noreferrer" style="width:23%">${img(`link-${i}`, l.label, '100%')}</a>`
            )
            .join('')}
        </div>
        <div class="row">${img('footer', 'Footer', '100%')}</div>
      </div>
    </div>
  `;
}

function buildHtml(config) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${config.username} — GitHub Profile README Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px 48px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      background: #1a1b20;
      color: #e6edf3;
    }
    .toolbar {
      max-width: 960px;
      margin: 0 auto 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .toolbar h1 {
      font-size: 16px;
      margin: 0;
      font-weight: 600;
    }
    .tabs {
      display: flex;
      gap: 8px;
    }
    .tabs button {
      font-family: inherit;
      font-size: 13px;
      padding: 7px 14px;
      border-radius: 8px;
      border: 1px solid #30363d;
      background: #21262d;
      color: #c9d1d9;
      cursor: pointer;
    }
    .tabs button.active {
      background: #0080ff;
      border-color: #0080ff;
      color: #ffffff;
    }
    .stage {
      display: flex;
      justify-content: center;
      gap: 28px;
      flex-wrap: wrap;
      align-items: flex-start;
    }
    .pane {
      width: 100%;
      max-width: 896px;
    }
    .pane.hidden {
      display: none;
    }
    .gh-readme {
      border-radius: 10px;
      overflow: hidden;
      border: 1px solid;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
    }
    .gh-light {
      background: #ffffff;
      border-color: #d0d7de;
      color: #1f2328;
    }
    .gh-dark {
      background: #0d1117;
      border-color: #30363d;
      color: #e6edf3;
    }
    .gh-bar {
      padding: 12px 18px;
      font-size: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid;
    }
    .gh-light .gh-bar {
      background: #f6f8fa;
      border-color: #d0d7de;
      color: #57606a;
    }
    .gh-dark .gh-bar {
      background: #161b22;
      border-color: #30363d;
      color: #8b949e;
    }
    .gh-body {
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .row {
      width: 100%;
    }
    .row.pair, .row.quad {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1.5%;
    }
    .row a {
      display: block;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>@${config.username} — GitHub Profile README Preview (896px)</h1>
    <div class="tabs">
      <button id="btn-both" class="active" onclick="setMode('both')">Light + Dark</button>
      <button id="btn-light" onclick="setMode('light')">Light Only</button>
      <button id="btn-dark" onclick="setMode('dark')">Dark Only</button>
    </div>
  </div>
  <div class="stage">
    <div id="pane-light" class="pane">${renderStackHtml(config, 'light')}</div>
    <div id="pane-dark" class="pane">${renderStackHtml(config, 'dark')}</div>
  </div>
  <script>
    function setMode(m) {
      document.getElementById('pane-light').classList.toggle('hidden', m === 'dark');
      document.getElementById('pane-dark').classList.toggle('hidden', m === 'light');
      for (const id of ['both', 'light', 'dark']) {
        document.getElementById('btn-' + id).classList.toggle('active', id === m);
      }
    }
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

    if (urlPath === '/' || urlPath === '/index.html') {
      const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(buildHtml(config));
      return;
    }

    if (urlPath.startsWith('/profile/cards/') && urlPath.endsWith('.svg')) {
      const safeName = path.basename(urlPath);
      const filePath = path.join(ROOT, 'profile', 'cards', safeName);
      const svg = await fs.readFile(filePath);
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(svg);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(String(err));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}`);
});
