'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vscode = require('vscode');
const {
    resolveOpenTarget,
    parseXoppAnnotations,
    CoalescedPdfSyncQueue,
} = require('./xoppSync');

const VIEW_TYPE = 'pazPdfStudio.editor';
const STATE_THEME_KEY = 'pazPdfStudio.activeThemeId';
const STATE_SLOTS_KEY = 'pazPdfStudio.quickThemeSlots';
const DEFAULT_SLOTS = ['dracula', 'catppuccin-mocha', 'nord-dark', 'obsidian-dark', 'firefox-sepia'];

class PdfStudioDocument {
    constructor(uri) {
        this.uri = uri;
        this.target = resolveOpenTarget(uri.fsPath);
        this.sourcePdfBytes = null;
        this.initialAnnotations = { pages: {} };
        this.syncQueue = new CoalescedPdfSyncQueue();

        if (this.target.pdfLoadPath && fs.existsSync(this.target.pdfLoadPath)) {
            // Read into RAM so Windows never locks the PDF on disk
            this.sourcePdfBytes = fs.readFileSync(this.target.pdfLoadPath);
        }
        if (this.target.xoppLoadPath && fs.existsSync(this.target.xoppLoadPath)) {
            this.initialAnnotations = parseXoppAnnotations(this.target.xoppLoadPath);
        }
    }

    async dispose() {
        await this.syncQueue.flush();
    }
}

class PdfStudioEditorProvider {
    constructor(context) {
        this.context = context;
        /** @type {Map<string, vscode.WebviewPanel>} */
        this.openPanelsByCanonicalKey = new Map();
        /** @type {vscode.WebviewPanel | null} */
        this.activePanel = null;
        this.fullViewState = false;
    }

    async openCustomDocument(uri) {
        return new PdfStudioDocument(uri);
    }

    async resolveCustomEditor(document, webviewPanel) {
        const canonicalKey = document.target.canonicalKey;

        // Duplicate-tab focus rule: if this canonical PDF / .xopp / _annotated.pdf is already open,
        // focus the existing tab and close the redundant duplicate!
        if (canonicalKey && this.openPanelsByCanonicalKey.has(canonicalKey)) {
            const existing = this.openPanelsByCanonicalKey.get(canonicalKey);
            if (existing && existing !== webviewPanel) {
                existing.reveal(existing.viewColumn, false);
                setImmediate(() => {
                    try {
                        webviewPanel.dispose();
                    } catch {
                        // already disposed
                    }
                });
                return;
            }
        }

        if (canonicalKey) {
            this.openPanelsByCanonicalKey.set(canonicalKey, webviewPanel);
        }
        this.activePanel = webviewPanel;
        webviewPanel.title = `${document.target.displayName || path.basename(document.uri.fsPath)} — Zournal Studio`;

        const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, 'media');
        const pdfjsRoot = vscode.Uri.joinPath(this.context.extensionUri, 'node_modules', 'pdfjs-dist', 'build');

        webviewPanel.webview.options = {
            enableScripts: true,
            localResourceRoots: [mediaRoot, pdfjsRoot],
        };

        webviewPanel.webview.html = this.buildWebviewHtml(webviewPanel.webview, mediaRoot, pdfjsRoot);

        webviewPanel.onDidChangeViewState((e) => {
            if (e.webviewPanel.active) {
                this.activePanel = e.webviewPanel;
            }
        });

        webviewPanel.onDidDispose(() => {
            if (canonicalKey && this.openPanelsByCanonicalKey.get(canonicalKey) === webviewPanel) {
                this.openPanelsByCanonicalKey.delete(canonicalKey);
            }
            if (this.activePanel === webviewPanel) {
                this.activePanel = null;
            }
            document.syncQueue.flush().catch(() => {});
        });

        webviewPanel.webview.onDidReceiveMessage(async (msg) => {
            if (!msg || typeof msg !== 'object') return;
            switch (msg.type) {
                case 'ready': {
                    const activeThemeId = this.context.globalState.get(STATE_THEME_KEY, 'original-white');
                    const quickSlots = this.context.globalState.get(STATE_SLOTS_KEY, DEFAULT_SLOTS);
                    webviewPanel.webview.postMessage({
                        type: 'initDocument',
                        fileName: document.target.displayName,
                        pdfBase64: document.sourcePdfBytes ? document.sourcePdfBytes.toString('base64') : null,
                        initialAnnotations: document.initialAnnotations,
                        isPdfBacked: document.target.isPdfBacked,
                        activeThemeId,
                        quickSlots,
                    });
                    break;
                }
                case 'syncAnnotations': {
                    // Blank/non-PDF docs never auto-save companion files
                    if (!document.target.isPdfBacked || !document.sourcePdfBytes) return;
                    document.syncQueue.enqueue({
                        pdfLoadPath: document.target.pdfLoadPath,
                        sourcePdfBytes: document.sourcePdfBytes,
                        xoppTarget: document.target.xoppTarget,
                        annotatedPdfTarget: document.target.annotatedPdfTarget,
                        pageDimensions: msg.pageDimensions || [],
                        pagesAnnotations: msg.pagesAnnotations || {},
                        onResult: (result) => {
                            try {
                                webviewPanel.webview.postMessage({
                                    type: 'syncStatus',
                                    ok: result.ok,
                                    error: result.error || null,
                                    xoppName: document.target.xoppTarget ? path.basename(document.target.xoppTarget) : null,
                                    pdfName: document.target.annotatedPdfTarget ? path.basename(document.target.annotatedPdfTarget) : null,
                                });
                            } catch {
                                // panel closed
                            }
                        },
                    });
                    break;
                }
                case 'saveThemeState': {
                    if (typeof msg.activeThemeId === 'string') {
                        await this.context.globalState.update(STATE_THEME_KEY, msg.activeThemeId);
                    }
                    if (Array.isArray(msg.quickSlots) && msg.quickSlots.length === 5) {
                        await this.context.globalState.update(STATE_SLOTS_KEY, msg.quickSlots);
                    }
                    break;
                }
                case 'toggleFullView': {
                    await this.toggleFullView(msg.enabled);
                    break;
                }
                default:
                    break;
            }
        });
    }

    async toggleFullView(forceState) {
        const next = typeof forceState === 'boolean' ? forceState : !this.fullViewState;
        this.fullViewState = next;
        if (this.activePanel) {
            this.activePanel.webview.postMessage({ type: 'setFullView', enabled: next });
        }
        try {
            await vscode.commands.executeCommand('workbench.action.toggleFullScreen');
        } catch {
            // Optional if host disallows fullscreen toggle
        }
    }

    buildWebviewHtml(webview, mediaRoot, pdfjsRoot) {
        const nonce = crypto.randomBytes(16).toString('hex');
        const cssUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'studio.css'));
        const themesUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'themes.js'));
        const inkUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'inkEngine.js'));
        const studioUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'studio.js'));
        const pdfJsUri = webview.asWebviewUri(vscode.Uri.joinPath(pdfjsRoot, 'pdf.min.mjs'));
        const pdfWorkerUri = webview.asWebviewUri(vscode.Uri.joinPath(pdfjsRoot, 'pdf.worker.min.mjs'));

        const htmlPath = path.join(this.context.extensionPath, 'media', 'studio.html');
        let html = fs.readFileSync(htmlPath, 'utf8');
        html = html
            .replace(/\{\{CSP_SOURCE\}\}/g, webview.cspSource)
            .replace(/\{\{NONCE\}\}/g, nonce)
            .replace(/\{\{CSS_URI\}\}/g, cssUri.toString())
            .replace(/\{\{THEMES_URI\}\}/g, themesUri.toString())
            .replace(/\{\{INK_URI\}\}/g, inkUri.toString())
            .replace(/\{\{STUDIO_URI\}\}/g, studioUri.toString())
            .replace(/\{\{PDFJS_URI\}\}/g, pdfJsUri.toString())
            .replace(/\{\{PDFWORKER_URI\}\}/g, pdfWorkerUri.toString());
        return html;
    }
}

function activate(context) {
    const provider = new PdfStudioEditorProvider(context);

    context.subscriptions.push(
        vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
            webviewOptions: {
                retainContextWhenHidden: true,
            },
            supportsMultipleEditorsPerDocument: false,
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('pazPdfStudio.openFile', async (uri) => {
            let targetUri = uri;
            if (!targetUri) {
                const active = vscode.window.activeTextEditor?.document?.uri;
                if (active && /\.(pdf|xopp)$/i.test(active.fsPath)) {
                    targetUri = active;
                } else {
                    const picked = await vscode.window.showOpenDialog({
                        canSelectMany: false,
                        filters: { 'PDF & Xournal++': ['pdf', 'xopp'] },
                        openLabel: 'Open in Zournal PDF Studio',
                    });
                    if (!picked || !picked.length) return;
                    targetUri = picked[0];
                }
            }
            const resolved = resolveOpenTarget(targetUri.fsPath);
            if (resolved.canonicalKey && provider.openPanelsByCanonicalKey.has(resolved.canonicalKey)) {
                provider.openPanelsByCanonicalKey.get(resolved.canonicalKey).reveal(undefined, false);
                return;
            }
            await vscode.commands.executeCommand('vscode.openWith', targetUri, VIEW_TYPE);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('pazPdfStudio.toggleFullView', async () => {
            await provider.toggleFullView();
        })
    );
}

function deactivate() {}

module.exports = { activate, deactivate };
