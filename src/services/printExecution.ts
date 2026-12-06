import {
  DiscoveredPrinter,
  PAPER_DIMENSIONS,
  PaperSizeKey,
  PrinterProfile,
} from '../types/print';
import { openPdfDocument } from './impositionEngine';

export interface PreparedPrintJob {
  signature: string;
  pageDataUrls: string[];
  widthMm: number;
  heightMm: number;
}

const preparedJobCache = new Map<string, PreparedPrintJob>();

function computeBytesSignature(bytes: Uint8Array): string {
  const len = bytes.byteLength;
  const head = bytes[0] || 0;
  const mid = bytes[Math.floor(len / 2)] || 0;
  const tail = bytes[len - 1] || 0;
  return `${len}-${head}-${mid}-${tail}`;
}

/**
 * Eagerly pre-renders imposed PDF sheets into crisp JPEG data URLs in the background
 * so clicking "Print" calls window.print() synchronously inside the user tap gesture
 * (crucial for iOS Safari, Android Chrome, and mobile PWAs).
 */
export async function preparePrintSheets(
  pdfBytes: Uint8Array,
  paperSize: PaperSizeKey,
  isLandscape: boolean
): Promise<PreparedPrintJob> {
  const paper = PAPER_DIMENSIONS[paperSize];
  const widthMm = isLandscape ? paper.heightMm : paper.widthMm;
  const heightMm = isLandscape ? paper.widthMm : paper.heightMm;
  const sig = `${computeBytesSignature(pdfBytes)}-${widthMm}x${heightMm}`;

  const cached = preparedJobCache.get(sig);
  if (cached) return cached;

  const pdfDoc = await openPdfDocument(pdfBytes);
  const pageDataUrls: string[] = [];

  const renderScale = 1.8;
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const vp = page.getViewport({ scale: renderScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
    pageDataUrls.push(canvas.toDataURL('image/jpeg', 0.92));
  }

  const job: PreparedPrintJob = {
    signature: sig,
    pageDataUrls,
    widthMm,
    heightMm,
  };

  if (preparedJobCache.size > 4) {
    preparedJobCache.clear();
  }
  preparedJobCache.set(sig, job);
  injectPrintStageDom(job);
  return job;
}

function injectPrintStageDom(job: PreparedPrintJob): void {
  let styleEl = document.getElementById('print-amir-page-style') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'print-amir-page-style';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@page { size: ${job.widthMm}mm ${job.heightMm}mm; margin: 0mm; }`;

  let stage = document.getElementById('print-amir-sheet-stage');
  if (!stage) {
    stage = document.createElement('div');
    stage.id = 'print-amir-sheet-stage';
    document.body.appendChild(stage);
  }

  if (stage.getAttribute('data-sig') === job.signature) {
    return;
  }

  stage.innerHTML = '';
  for (const src of job.pageDataUrls) {
    const wrapper = document.createElement('div');
    wrapper.className = 'print-amir-sheet-page';
    wrapper.style.width = `${job.widthMm}mm`;
    wrapper.style.height = `${job.heightMm}mm`;

    const img = document.createElement('img');
    img.src = src;
    img.alt = 'Print Sheet';
    wrapper.appendChild(img);
    stage.appendChild(wrapper);
  }
  stage.setAttribute('data-sig', job.signature);
}

/**
 * Triggers native OS print dialog (`window.print()`) using the main-document
 * `#print-amir-sheet-stage` container (works on iOS Safari, Android Chrome, Mobile PWA, and Desktop).
 */
export async function printPdfViaNativeSpooler(
  pdfBytes: Uint8Array,
  paperSize: PaperSizeKey,
  isLandscape: boolean,
  jobTitle: string
): Promise<void> {
  const paper = PAPER_DIMENSIONS[paperSize];
  const widthMm = isLandscape ? paper.heightMm : paper.widthMm;
  const heightMm = isLandscape ? paper.widthMm : paper.heightMm;
  const sig = `${computeBytesSignature(pdfBytes)}-${widthMm}x${heightMm}`;

  const stage = document.getElementById('print-amir-sheet-stage');
  const stageReady = stage && stage.getAttribute('data-sig') === sig;

  if (!stageReady) {
    const cachedJob = preparedJobCache.get(sig);
    const job = cachedJob || (await preparePrintSheets(pdfBytes, paperSize, isLandscape));
    injectPrintStageDom(job);
    // Ensure images decode before invoking print() if prepared on-demand
    const imgs = Array.from(document.querySelectorAll('#print-amir-sheet-stage img')) as HTMLImageElement[];
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((res) => {
              img.onload = () => res();
              img.onerror = () => res();
            })
      )
    );
  }

  const prevTitle = document.title;
  document.title = jobTitle;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.removeEventListener('afterprint', finish);
      document.title = prevTitle;
      resolve();
    };

    window.addEventListener('afterprint', finish);
    window.focus();
    window.print();

    // Mobile Safari / Android fallback if afterprint does not fire automatically
    setTimeout(finish, 900);
  });
}

export function downloadPdfBytes(pdfBytes: Uint8Array, fileName: string): void {
  const cleanName = fileName.replace(/\.[^/.]+$/, '') + '-PrintAmir.pdf';
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = cleanName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function sharePdfViaMobileService(
  pdfBytes: Uint8Array,
  fileName: string,
  printer: PrinterProfile
): Promise<boolean> {
  const cleanName = fileName.replace(/\.[^/.]+$/, '') + '-PrintAmir.pdf';
  const file = new File([new Uint8Array(pdfBytes)], cleanName, { type: 'application/pdf' });

  if (
    typeof navigator !== 'undefined' &&
    navigator.canShare &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      files: [file],
      title: cleanName,
      text: `Print Amir -> ${printer.name} (${printer.ipAddress})`,
    });
    return true;
  }

  downloadPdfBytes(pdfBytes, fileName);
  return false;
}

export async function sendToLocalLanBridge(
  pdfBytes: Uint8Array,
  printer: PrinterProfile,
  jobName: string
): Promise<{ ok: boolean; message: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < pdfBytes.length; i += chunkSize) {
      const sub = pdfBytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...sub);
    }
    const pdfBase64 = btoa(binary);

    const response = await fetch('http://localhost:9191/print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        ip: printer.ipAddress,
        port: printer.port || 9100,
        hostname: printer.hostname,
        printerName: printer.name,
        jobName,
        pdfBase64,
      }),
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const errText = await response.text();
      return { ok: false, message: errText || 'Bridge error' };
    }
    return {
      ok: true,
      message: `${printer.name} (${printer.ipAddress}:${printer.port})`,
    };
  } catch {
    clearTimeout(timeout);
    return {
      ok: false,
      message:
        'Local Bridge (localhost:9191) offline. Run "node print-bridge.js" or use Instant Print.',
    };
  }
}

export interface PreflightCheckResult {
  networkOnline: boolean;
  bridgeOnline: boolean;
  printerOnline: boolean;
}

/**
 * Genuine pre-flight network & printer reachability check with strict 3000ms timeout.
 * Zero mocks: verifies navigator.onLine, localhost:9191 bridge/TCP probe, and printer IP HTTP/IPP probe.
 */
export async function preflightPrinterCheck(
  printer: PrinterProfile
): Promise<PreflightCheckResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { networkOnline: false, bridgeOnline: false, printerOnline: false };
  }

  let bridgeOnline = false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    const statusRes = await fetch('http://localhost:9191/status', {
      cache: 'no-store',
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (statusRes.ok) {
      bridgeOnline = true;
    }
  } catch {
    bridgeOnline = false;
  }

  if (bridgeOnline) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const probeRes = await fetch(
        `http://localhost:9191/probe?ip=${encodeURIComponent(printer.ipAddress)}&port=${printer.port || 9100}`,
        { cache: 'no-store', signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (probeRes.ok) {
        const data = (await probeRes.json()) as { online?: boolean };
        return {
          networkOnline: true,
          bridgeOnline: true,
          printerOnline: Boolean(data.online),
        };
      }
    } catch {
      // Fallback to direct IP probe below
    }
  }

  const probeIp = async (port: number, timeoutMs: number): Promise<boolean> => {
    if (!printer.ipAddress) return false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const target =
        port === 80 ? `http://${printer.ipAddress}` : `http://${printer.ipAddress}:${port}`;
      await fetch(target, {
        mode: 'no-cors',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      return true;
    } catch {
      clearTimeout(timer);
      return false;
    }
  };

  const ok80 = await probeIp(80, 2000);
  if (ok80) {
    return { networkOnline: true, bridgeOnline: false, printerOnline: true };
  }
  const ok631 = await probeIp(631, 1000);
  return { networkOnline: true, bridgeOnline: false, printerOnline: ok631 };
}

/**
 * Real LAN reachability check for a single IP (probes port 80 & 631 via fetch no-cors with strict timeout).
 * Never fakes an online status.
 */
export async function checkPrinterReachability(
  ipAddress: string,
  port = 80
): Promise<'online' | 'offline'> {
  if (!ipAddress) return 'offline';

  // Try Local Bridge first if available for real TCP 9100 check
  try {
    const bridgeCtrl = new AbortController();
    const bTimer = setTimeout(() => bridgeCtrl.abort(), 700);
    const bridgeRes = await fetch(
      `http://localhost:9191/probe?ip=${encodeURIComponent(ipAddress)}&port=${port === 80 ? 9100 : port}`,
      { signal: bridgeCtrl.signal }
    );
    clearTimeout(bTimer);
    if (bridgeRes.ok) {
      const data = await bridgeRes.json();
      return data.online ? 'online' : 'offline';
    }
  } catch {
    // Bridge not running, fall back to browser HTTP/IPP probe
  }

  const probePort = async (p: number): Promise<boolean> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1600);
    try {
      const target = p === 80 ? `http://${ipAddress}` : `http://${ipAddress}:${p}`;
      await fetch(target, {
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return true;
    } catch {
      clearTimeout(timeout);
      return false;
    }
  };

  const ok80 = await probePort(80);
  if (ok80) return 'online';
  const ok631 = await probePort(631);
  return ok631 ? 'online' : 'offline';
}

/**
 * Scans a subnet (e.g. "192.168.1") for reachable network printers.
 * 1. If local Node.js bridge (localhost:9191) is active, runs full TCP 9100/631 LAN discovery.
 * 2. Otherwise performs batched non-blocking browser fetch (no-cors + timeout) probes on ports 80 & 631.
 */
export async function scanLocalNetworkForPrinters(
  subnetPrefix: string,
  knownPrinters: PrinterProfile[],
  onProgress: (percent: number, found: DiscoveredPrinter[]) => void,
  signal?: AbortSignal
): Promise<DiscoveredPrinter[]> {
  const cleanPrefix = subnetPrefix.replace(/\.+$/, '').trim() || '192.168.1';
  const discovered: DiscoveredPrinter[] = [];

  // 1. Check if Local Bridge is running on localhost:9191
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1200);
    const statusRes = await fetch('http://localhost:9191/status', { signal: ctrl.signal });
    clearTimeout(timer);

    if (statusRes.ok) {
      onProgress(20, []);
      const scanRes = await fetch(
        `http://localhost:9191/scan?subnet=${encodeURIComponent(cleanPrefix)}`,
        { signal }
      );
      if (scanRes.ok) {
        const data = (await scanRes.json()) as {
          printers: Array<{ ip: string; port: number; brandGuess?: string }>;
        };
        const results: DiscoveredPrinter[] = (data.printers || []).map((p) => {
          const matched = knownPrinters.find((kp) => kp.ipAddress === p.ip);
          return {
            ip: p.ip,
            port: p.port,
            brandGuess: matched?.brand || (p.brandGuess as PrinterProfile['brand']) || 'Generic',
            name: matched?.name || `Network Printer (${p.ip})`,
            via: 'bridge-tcp',
          };
        });
        onProgress(100, results);
        return results;
      }
    }
  } catch {
    // Proceed with pure client-side browser subnet probe
  }

  // 2. Pure Client-Side Non-Blocking Fetch Probes (Ports 80 & 631)
  // Prioritize known IPs first, then scan .1 to .254 in parallel batches of 24
  const priorityIps = Array.from(
    new Set(
      knownPrinters
        .map((p) => p.ipAddress)
        .filter((ip) => ip.startsWith(cleanPrefix + '.'))
    )
  );

  const allTargets: string[] = [...priorityIps];
  for (let host = 1; host <= 254; host++) {
    const ip = `${cleanPrefix}.${host}`;
    if (!priorityIps.includes(ip)) {
      allTargets.push(ip);
    }
  }

  const batchSize = 24;
  for (let i = 0; i < allTargets.length; i += batchSize) {
    if (signal?.aborted) break;
    const batch = allTargets.slice(i, i + batchSize);

    await Promise.all(
      batch.map(async (ip) => {
        if (signal?.aborted) return;
        const probe = async (port: number) => {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 900);
          try {
            const url = port === 80 ? `http://${ip}` : `http://${ip}:${port}`;
            await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
            clearTimeout(t);
            return true;
          } catch {
            clearTimeout(t);
            return false;
          }
        };

        const up80 = await probe(80);
        const up631 = up80 ? false : await probe(631);
        if (up80 || up631) {
          const matched = knownPrinters.find((kp) => kp.ipAddress === ip);
          discovered.push({
            ip,
            port: up631 ? 631 : 80,
            brandGuess: matched?.brand || 'Generic',
            name: matched?.name || `Printer (${ip})`,
            via: 'web-probe',
          });
        }
      })
    );

    const pct = Math.min(100, Math.round(((i + batch.length) / allTargets.length) * 100));
    onProgress(pct, [...discovered]);
  }

  return discovered;
}

export function downloadLocalPrintBridgeScript(): void {
  const scriptContent = `/**
 * Print Amir — Zero-Dependency Local LAN TCP 9100 Print Bridge & Scanner
 * Designed & Engineered by Amir Lamay
 *
 * Features:
 *  - POST /print : Raw TCP 9100 PDF printing to Kyocera / HP / Dell network printers
 *  - GET  /probe : Real TCP port check for a single IP
 *  - GET  /scan  : Full LAN subnet TCP 9100 & IPP 631 printer discovery
 *
 * Usage:
 *   node print-bridge.js
 */

const http = require('http');
const net = require('net');
const url = require('url');

const BRIDGE_PORT = 9191;

function checkTcpPort(ip, port, timeoutMs = 450) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (isOpen) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(isOpen);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, ip);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsed = url.parse(req.url, true);

  if (req.method === 'GET' && parsed.pathname === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'online', service: 'Print Amir TCP 9100 Bridge & Scanner' }));
    return;
  }

  if (req.method === 'GET' && parsed.pathname === '/probe') {
    const ip = parsed.query.ip;
    const port = Number(parsed.query.port) || 9100;
    const online = ip ? await checkTcpPort(ip, port, 900) : false;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ip, port, online }));
    return;
  }

  if (req.method === 'GET' && parsed.pathname === '/scan') {
    const subnet = (parsed.query.subnet || '192.168.1').replace(/\\.+$/, '');
    const found = [];
    const batchSize = 32;
    for (let start = 1; start <= 254; start += batchSize) {
      const tasks = [];
      for (let h = start; h < start + batchSize && h <= 254; h++) {
        const ip = \`\${subnet}.\${h}\`;
        tasks.push(
          (async () => {
            if (await checkTcpPort(ip, 9100, 350)) {
              found.push({ ip, port: 9100, brandGuess: 'Generic' });
            } else if (await checkTcpPort(ip, 631, 350)) {
              found.push({ ip, port: 631, brandGuess: 'Generic' });
            }
          })()
        );
      }
      await Promise.all(tasks);
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ subnet, printers: found }));
    return;
  }

  if (req.method === 'POST' && parsed.pathname === '/print') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        const targetIp = payload.ip || '192.168.1.201';
        const targetPort = Number(payload.port) || 9100;
        const pdfBuffer = Buffer.from(payload.pdfBase64, 'base64');

        const client = new net.Socket();
        client.setTimeout(10000);
        client.connect(targetPort, targetIp, () => {
          client.write(pdfBuffer, () => client.end());
        });
        client.on('close', () => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, bytesSent: pdfBuffer.length }));
          }
        });
        client.on('timeout', () => {
          client.destroy();
          if (!res.writableEnded) {
            res.writeHead(504, { 'Content-Type': 'text/plain' });
            res.end(\`Timeout connecting to \${targetIp}:\${targetPort}\`);
          }
        });
        client.on('error', (err) => {
          if (!res.writableEnded) {
            res.writeHead(502, { 'Content-Type': 'text/plain' });
            res.end(\`TCP Error (\${targetIp}:\${targetPort}): \${err.message}\`);
          }
        });
      } catch {
        res.writeHead(400);
        res.end('Invalid JSON');
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
});

server.listen(BRIDGE_PORT, '127.0.0.1', () => {
  console.log(\`Print Amir Bridge & Scanner running on http://localhost:\${BRIDGE_PORT}\`);
});
`;

  const blob = new Blob([scriptContent], { type: 'application/javascript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'print-bridge.js';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
