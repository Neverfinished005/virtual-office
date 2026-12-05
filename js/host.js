// When the app runs inside the VS Code extension (vscode-extension/), it talks to VS Code here.
// VS Code does the GitHub sign-in and keeps the session; the app only sends it messages.
const api = typeof window.acquireVsCodeApi === 'function' ? window.acquireVsCodeApi() : null;

export const IN_VSCODE = !!api;
// Put into the page by the extension: { access_token, refresh_token, provider_token } or null.
export const hostSession = () => window.__VO_HOST?.session || null;
export const toHost = (msg) => api?.postMessage(msg);
