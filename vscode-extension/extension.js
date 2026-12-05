// Virtual Office for VS Code: shows the web app (copied into media/app at build time) in a tab.
// VS Code does the GitHub sign-in (Supabase OAuth with PKCE, returning to vscode://…/auth),
// keeps the session in its secret storage, and hands it to the page when the tab opens.
const vscode = require('vscode');
const crypto = require('crypto');
const fs = require('fs');

const SUPABASE_URL = 'https://hfdminbspsslwljdwpvb.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_WJ4ymjpcJSP-Pr4li6yRtw_klQapuya'; // public by design
const SESSION_KEY = 'virtualOffice.session';
const VERIFIER_KEY = 'virtualOffice.verifier';

let panel = null;
let status = null;

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function activate(ctx) {
  status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  status.command = 'virtualOffice.open';
  showCount(0);
  status.show();

  ctx.subscriptions.push(
    status,
    vscode.commands.registerCommand('virtualOffice.open', () => open(ctx)),
    vscode.commands.registerCommand('virtualOffice.signOut', () => signOut(ctx)),
    vscode.window.registerUriHandler({ handleUri: (uri) => finishSignIn(ctx, uri) }),
  );
}

function showCount(n) {
  status.text = n > 0 ? `$(organization) Virtual Office · Needs you ${n}` : '$(organization) Virtual Office';
  status.tooltip = n > 0 ? `${n} thing${n === 1 ? '' : 's'} waiting on you` : 'Open the office';
  status.backgroundColor = n > 0 ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
}

async function open(ctx) {
  if (panel) return panel.reveal();
  const appRoot = vscode.Uri.joinPath(ctx.extensionUri, 'media', 'app');
  panel = vscode.window.createWebviewPanel('virtualOffice', 'Virtual Office', vscode.ViewColumn.Active, {
    enableScripts: true,
    retainContextWhenHidden: true, // keeps you online in the office while the tab is in the background
    localResourceRoots: [appRoot],
  });
  panel.iconPath = vscode.Uri.joinPath(ctx.extensionUri, 'icon.png');
  panel.onDidDispose(() => { panel = null; showCount(0); });
  panel.webview.onDidReceiveMessage((msg) => onMessage(ctx, msg));
  await render(ctx);
}

async function render(ctx) {
  if (!panel) return;
  const { webview } = panel;
  const appRoot = vscode.Uri.joinPath(ctx.extensionUri, 'media', 'app');
  const raw = await ctx.secrets.get(SESSION_KEY);
  const session = raw ? JSON.parse(raw) : null;
  const nonce = b64url(crypto.randomBytes(18));
  const src = webview.cspSource;
  const csp = [
    "default-src 'none'",
    `img-src ${src} https: data: blob:`,
    `style-src ${src} 'unsafe-inline' https://fonts.googleapis.com`,
    `font-src ${src} https://fonts.gstatic.com`,
    `script-src ${src} 'nonce-${nonce}'`,
    'connect-src https://*.supabase.co wss://*.supabase.co https://api.github.com',
  ].join('; ');
  const boot = JSON.stringify({ session }).replace(/</g, '\\u003c');
  const head = `<head>
  <base href="${webview.asWebviewUri(appRoot)}/">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <script nonce="${nonce}">window.__VO_HOST = ${boot};</script>`;
  const index = fs.readFileSync(vscode.Uri.joinPath(appRoot, 'index.html').fsPath, 'utf8');
  webview.html = index.replace('<head>', head);
}

async function onMessage(ctx, msg) {
  if (msg?.type === 'signIn') return startSignIn(ctx);
  if (msg?.type === 'signOut') return signOut(ctx);
  if (msg?.type === 'needs') return showCount(Number(msg.count) || 0);
  if (msg?.type === 'session' && msg.session?.refresh_token) {
    // Supabase refreshed the tokens; keep GitHub's token from the sign-in.
    const old = JSON.parse((await ctx.secrets.get(SESSION_KEY)) || '{}');
    await ctx.secrets.store(SESSION_KEY, JSON.stringify({ ...old, ...msg.session }));
  }
}

async function startSignIn(ctx) {
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  await ctx.globalState.update(VERIFIER_KEY, verifier);
  const back = await vscode.env.asExternalUri(vscode.Uri.parse(`${vscode.env.uriScheme}://${ctx.extension.id}/auth`));
  const query = new URLSearchParams({
    provider: 'github',
    redirect_to: back.toString(true),
    scopes: 'read:user repo', // `repo` lets the office raise PRs and issues as you
    code_challenge: challenge,
    code_challenge_method: 's256',
  });
  await vscode.env.openExternal(vscode.Uri.parse(`${SUPABASE_URL}/auth/v1/authorize?${query}`, true));
}

async function finishSignIn(ctx, uri) {
  if (uri.path !== '/auth') return;
  const params = new URLSearchParams(uri.query);
  const code = params.get('code');
  const verifier = ctx.globalState.get(VERIFIER_KEY);
  if (!code || !verifier) {
    vscode.window.showErrorMessage(`Virtual Office sign-in failed: ${params.get('error_description') || 'no code came back'}`);
    return;
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=pkce`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error_description || body.msg || body.message || res.statusText);
    await ctx.globalState.update(VERIFIER_KEY, undefined);
    await ctx.secrets.store(SESSION_KEY, JSON.stringify({
      access_token: body.access_token, refresh_token: body.refresh_token, provider_token: body.provider_token || '',
    }));
    if (panel) await render(ctx); else await open(ctx);
  } catch (e) {
    vscode.window.showErrorMessage(`Virtual Office sign-in failed: ${e.message}`);
  }
}

async function signOut(ctx) {
  await ctx.secrets.delete(SESSION_KEY);
  showCount(0);
  await render(ctx);
}

module.exports = { activate, deactivate() {} };
