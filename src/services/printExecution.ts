import { PAPER_DIMENSIONS, PaperSizeKey, PrinterProfile } from '../types/print';
import { pdfjsLib } from './impositionEngine';

/**
 * Renders the imposed PDF sheets at high print resolution into a hidden iframe
 * with exact @page CSS dimensions matching the chosen paper size & orientation,
 * then invokes the native OS Print Spooler (AirPrint, Mopria, Windows/macOS drivers).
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

  const loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice() });
  const pdfDoc = await loadingTask.promise;
  const pageDataUrls: string[] = [];

  // Render at high crisp print resolution
  const renderScale = 2.5;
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
    pageDataUrls.push(canvas.toDataURL('image/png'));
  }

  const existingFrame = document.getElementById('print-amir-spooler-frame');
  if (existingFrame) {
    existingFrame.remove();
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'print-amir-spooler-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentWindow?.document;
  if (!frameDoc) {
    throw new Error('Could not initialize print spooler frame.');
  }

  const imagesHtml = pageDataUrls
    .map(
      (src) =>
        `<div class="print-sheet"><img src="${src}" alt="Print Sheet" /></div>`
    )
    .join('');

  frameDoc.open();
  frameDoc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${jobTitle}</title>
    <style>
      @page {
        size: ${widthMm}mm ${heightMm}mm;
        margin: 0mm;
      }
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .print-sheet {
        width: ${widthMm}mm;
        height: ${heightMm}mm;
        page-break-after: always;
        break-after: page;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .print-sheet:last-child {
        page-break-after: auto;
        break-after: auto;
      }
      .print-sheet img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
      }
    </style>
  </head>
  <body>
    ${imagesHtml}
  </body>
</html>`);
  frameDoc.close();

  await new Promise<void>((resolve) => {
    const imgs = Array.from(frameDoc.querySelectorAll('img'));
    if (imgs.length === 0) {
      resolve();
      return;
    }
    let loaded = 0;
    const check = () => {
      loaded++;
      if (loaded >= imgs.length) resolve();
    };
    imgs.forEach((img) => {
      if (img.complete) {
        check();
      } else {
        img.onload = check;
        img.onerror = check;
      }
    });
  });

  iframe.contentWindow?.focus();
  iframe.contentWindow?.print();
}

/**
 * Downloads the final imposed PDF directly to the user's device.
 */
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

/**
 * Uses the native Web Share API (`navigator.share({ files: [pdfFile] })`)
 * to hand off the imposed PDF directly to Kyocera Mobile Print, HP Smart, or Android/iOS print services.
 */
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

  // Fallback to downloading if Web Share API with files is not supported on desktop
  downloadPdfBytes(pdfBytes, fileName);
  return false;
}

/**
 * Sends the imposed PDF directly to the local LAN Print Bridge (`http://localhost:9191/print`)
 * which forwards raw PDF bytes over TCP Port 9100 to 192.168.1.201 or 192.168.1.200.
 */
export async function sendToLocalLanBridge(
  pdfBytes: Uint8Array,
  printer: PrinterProfile,
  jobName: string
): Promise<{ ok: boolean; message: string }> {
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
      body: JSON.stringify({
        ip: printer.ipAddress,
        port: printer.port || 9100,
        hostname: printer.hostname,
        printerName: printer.name,
        jobName,
        pdfBase64,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return { ok: false, message: errText || 'Bridge returned an error' };
    }
    return {
      ok: true,
      message: `Sent ${pdfBytes.byteLength} bytes to ${printer.name} (${printer.ipAddress}:${printer.port})`,
    };
  } catch {
    return {
      ok: false,
      message:
        'Local Print Bridge (localhost:9191) is not running. Download print-bridge.js from Printers Manager and run "node print-bridge.js", or use Instant Print (Native Spooler).',
    };
  }
}

/**
 * Checks local LAN reachability of a printer's Embedded Web Server (e.g., http://192.168.1.201).
 */
export async function checkPrinterReachability(ipAddress: string): Promise<'reachable' | 'unreachable'> {
  if (!ipAddress) return 'unreachable';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2800);
  try {
    await fetch(`http://${ipAddress}`, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return 'reachable';
  } catch {
    clearTimeout(timeout);
    return 'unreachable';
  }
}

/**
 * Generates and downloads a zero-dependency Node.js script (`print-bridge.js`)
 * that enables silent one-click direct-to-IP Raw TCP Port 9100 printing on Windows/macOS/Linux LANs.
 */
export function downloadLocalPrintBridgeScript(): void {
  const scriptContent = `/**
 * Print Amir — Zero-Dependency Local LAN Direct TCP 9100 Print Bridge
 * Designed & Engineered by Amir Lamay
 *
 * Pre-configured for:
 *  - Kyocera TASKalfa 5052ci (IP: 192.168.1.201 | Hostname: KM292BD5 | Port: 9100)
 *  - Kyocera TASKalfa 5002i  (IP: 192.168.1.200 | Hostname: KM898FF0 | Port: 9100)
 *  - Any HP / Dell / Generic Raw TCP 9100 network printer
 *
 * Usage:
 *   node print-bridge.js
 */

const http = require('http');
const net = require('net');

const BRIDGE_PORT = 9191;

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'online', service: 'Print Amir TCP 9100 Bridge' }));
    return;
  }

  if (req.method === 'POST' && req.url === '/print') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });

    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        const targetIp = payload.ip || '192.168.1.201';
        const targetPort = Number(payload.port) || 9100;
        const pdfBuffer = Buffer.from(payload.pdfBase64, 'base64');

        console.log(\`[Print Amir] Connecting to \${payload.printerName || targetIp} at \${targetIp}:\${targetPort}...\`);

        const client = new net.Socket();
        client.setTimeout(10000);

        client.connect(targetPort, targetIp, () => {
          console.log(\`[Print Amir] Sending \${pdfBuffer.length} bytes of imposed PDF...\`);
          client.write(pdfBuffer, () => {
            client.end();
          });
        });

        client.on('close', () => {
          console.log(\`[Print Amir] Print job completed successfully on \${targetIp}:\${targetPort}\`);
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, bytesSent: pdfBuffer.length }));
          }
        });

        client.on('timeout', () => {
          client.destroy();
          if (!res.writableEnded) {
            res.writeHead(504, { 'Content-Type': 'text/plain' });
            res.end(\`Connection timed out to printer \${targetIp}:\${targetPort}\`);
          }
        });

        client.on('error', (err) => {
          console.error('[Print Amir] Socket Error:', err.message);
          if (!res.writableEnded) {
            res.writeHead(502, { 'Content-Type': 'text/plain' });
            res.end(\`TCP 9100 Error (\${targetIp}:\${targetPort}): \${err.message}\`);
          }
        });
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('Invalid JSON payload');
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
});

server.listen(BRIDGE_PORT, '127.0.0.1', () => {
  console.log('==============================================================');
  console.log('  Print Amir — Local LAN TCP 9100 Print Bridge Running');
  console.log(\`  Listening on: http://localhost:\${BRIDGE_PORT}/print\`);
  console.log('  Ready for Kyocera TASKalfa 5052ci (192.168.1.201)');
  console.log('  Ready for Kyocera TASKalfa 5002i  (192.168.1.200)');
  console.log('==============================================================');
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
