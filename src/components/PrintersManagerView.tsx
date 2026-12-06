import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Loader2,
  Plus,
  Printer,
  Radar,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { BRAND_PRESETS } from '../services/db';
import {
  checkPrinterReachability,
  downloadLocalPrintBridgeScript,
  scanLocalNetworkForPrinters,
} from '../services/printExecution';
import {
  DiscoveredPrinter,
  Language,
  PAPER_DIMENSIONS,
  PaperSizeKey,
  PrinterProfile,
} from '../types/print';
import { translations } from '../i18n/translations';

interface PrintersManagerViewProps {
  lang: Language;
  printers: PrinterProfile[];
  activePrinter: PrinterProfile;
  onSelectPrinter: (printer: PrinterProfile) => void;
  onSaveCustomPrinter: (printer: PrinterProfile) => Promise<void>;
  onDeleteCustomPrinter: (id: string) => Promise<void>;
}

export const PrintersManagerView: React.FC<PrintersManagerViewProps> = ({
  lang,
  printers,
  activePrinter,
  onSelectPrinter,
  onSaveCustomPrinter,
  onDeleteCustomPrinter,
}) => {
  const t = translations[lang];
  const [reachabilityMap, setReachabilityMap] = useState<
    Record<string, 'idle' | 'checking' | 'online' | 'offline'>
  >({});

  // Network Scanner State
  const [subnetPrefix, setSubnetPrefix] = useState('192.168.1');
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [discoveredPrinters, setDiscoveredPrinters] = useState<DiscoveredPrinter[]>([]);
  const scanAbortRef = useRef<AbortController | null>(null);

  // Add Custom Printer Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [brand, setBrand] = useState<PrinterProfile['brand']>('Kyocera');
  const [name, setName] = useState('Kyocera ECOSYS M2640idw');
  const [ipAddress, setIpAddress] = useState('192.168.1.205');
  const [hostname, setHostname] = useState('KM-OFFICE-03');
  const [port, setPort] = useState<number>(9100);
  const [isColor, setIsColor] = useState<boolean>(true);
  const [maxPaperSize, setMaxPaperSize] = useState<PaperSizeKey>('A3');
  const [supportsDuplex, setSupportsDuplex] = useState<boolean>(true);

  const handleBrandChange = (newBrand: PrinterProfile['brand']) => {
    setBrand(newBrand);
    const preset = BRAND_PRESETS[newBrand];
    setName(`${newBrand} ${preset.defaultModel}`);
    setPort(preset.defaultPort);
    setIsColor(preset.defaultColor);
    setSupportsDuplex(preset.defaultDuplex);
    setMaxPaperSize(preset.defaultMaxPaper);
  };

  const handleCheckIp = async (printer: PrinterProfile) => {
    setReachabilityMap((prev) => ({ ...prev, [printer.id]: 'checking' }));
    const res = await checkPrinterReachability(printer.ipAddress, printer.port);
    setReachabilityMap((prev) => ({ ...prev, [printer.id]: res }));
  };

  const handleScanNetwork = async () => {
    if (isScanning) {
      scanAbortRef.current?.abort();
      setIsScanning(false);
      return;
    }

    const ctrl = new AbortController();
    scanAbortRef.current = ctrl;
    setIsScanning(true);
    setScanProgress(0);
    setDiscoveredPrinters([]);

    // Simultaneously check all saved printers honestly
    printers.forEach(async (p) => {
      setReachabilityMap((prev) => ({ ...prev, [p.id]: 'checking' }));
      const status = await checkPrinterReachability(p.ipAddress, p.port);
      setReachabilityMap((prev) => ({ ...prev, [p.id]: status }));
    });

    try {
      const results = await scanLocalNetworkForPrinters(
        subnetPrefix,
        printers,
        (pct, found) => {
          setScanProgress(pct);
          setDiscoveredPrinters(found);
        },
        ctrl.signal
      );
      setDiscoveredPrinters(results);
    } finally {
      setIsScanning(false);
      setScanProgress(100);
    }
  };

  const handleAddDiscovered = async (dp: DiscoveredPrinter) => {
    const existing = printers.find((p) => p.ipAddress === dp.ip);
    if (existing) {
      onSelectPrinter(existing);
      return;
    }
    const preset = BRAND_PRESETS[dp.brandGuess];
    const newProfile: PrinterProfile = {
      id: `discovered-${dp.ip.replace(/\./g, '-')}`,
      name: dp.name,
      brand: dp.brandGuess,
      model: preset.defaultModel,
      ipAddress: dp.ip,
      hostname: `LAN-${dp.ip.split('.').pop()}`,
      port: dp.port === 631 ? 631 : 9100,
      isColor: true,
      maxPaperSize: 'A4',
      supportedSizes: ['A4', 'A5', 'Letter', 'Legal'],
      supportsDuplex: true,
      isBuiltIn: false,
      specsAr: preset.specsAr,
      specsEn: preset.specsEn,
    };
    await onSaveCustomPrinter(newProfile);
    onSelectPrinter(newProfile);
    setReachabilityMap((prev) => ({ ...prev, [newProfile.id]: 'online' }));
  };

  const handleSaveNewPrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const preset = BRAND_PRESETS[brand];
    const allSizes: PaperSizeKey[] =
      maxPaperSize === 'A3'
        ? ['A3', 'A4', 'A5', 'B5', 'Letter', 'Legal']
        : ['A4', 'A5', 'B5', 'Letter', 'Legal'];

    const newProfile: PrinterProfile = {
      id: `custom-${Date.now()}`,
      name: name.trim(),
      brand,
      model: preset.defaultModel,
      ipAddress: ipAddress.trim() || '192.168.1.100',
      hostname: hostname.trim() || 'PRINTER-HOST',
      port: Number(port) || 9100,
      isColor,
      maxPaperSize,
      supportedSizes: allSizes,
      supportsDuplex,
      isBuiltIn: false,
      specsAr: preset.specsAr,
      specsEn: preset.specsEn,
    };

    await onSaveCustomPrinter(newProfile);
    onSelectPrinter(newProfile);
    setShowAddModal(false);
  };

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-[#1e293b]/75 border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-100 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t.subnetLabel}:
            </span>
            <input
              type="text"
              value={subnetPrefix}
              onChange={(e) => setSubnetPrefix(e.target.value)}
              placeholder="192.168.1"
              className="w-28 bg-transparent text-slate-900 dark:text-white font-mono focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleScanNetwork}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              isScanning
                ? 'bg-amber-600 hover:bg-amber-500 text-white'
                : 'bg-cyan-600 hover:bg-cyan-500 text-white'
            }`}
          >
            {isScanning ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Radar className="w-4 h-4" />
            )}
            <span>
              {isScanning
                ? `${t.scanningNetwork} (${scanProgress}%)`
                : t.scanNetwork}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={downloadLocalPrintBridgeScript}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-cyan-300 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{t.downloadBridge}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.addPrinter}</span>
          </button>
        </div>
      </div>

      {/* Real Scan Progress & Discovered Printers */}
      {(isScanning || discoveredPrinters.length > 0) && (
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0f172a] border border-cyan-500/40 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100">
            <span>
              {t.discoveredTitle} ({discoveredPrinters.length})
            </span>
            <span className="font-mono tabular-nums text-cyan-600 dark:text-cyan-400">
              {scanProgress}%
            </span>
          </div>
          {isScanning && (
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-cyan-500 transition-all duration-200"
                style={{ width: `${scanProgress}%` }}
              />
            </div>
          )}
          {discoveredPrinters.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {discoveredPrinters.map((dp) => (
                <button
                  key={`${dp.ip}:${dp.port}`}
                  type="button"
                  onClick={() => handleAddDiscovered(dp)}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-start cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {dp.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {dp.ip}:{dp.port} · {dp.via === 'bridge-tcp' ? 'TCP 9100' : 'HTTP/IPP'}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    {t.setActive}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Printers Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {printers.map((printer) => {
          const isSelected = activePrinter.id === printer.id;
          const reach = reachabilityMap[printer.id] || 'idle';

          return (
            <div
              key={printer.id}
              className={`p-5 rounded-2xl border transition-all ${
                isSelected
                  ? 'bg-emerald-50/70 dark:bg-[#1e293b] border-emerald-500 shadow-sm'
                  : 'bg-white dark:bg-[#0f172a]/90 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`p-3 rounded-xl ${
                      isSelected
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Printer className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {printer.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      <span>{printer.ipAddress}</span>
                      <span aria-hidden="true">·</span>
                      <span>{printer.hostname}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          printer.isColor
                            ? 'text-cyan-600 dark:text-cyan-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-300 font-semibold'
                        }
                      >
                        {printer.isColor ? t.colorFull : t.colorGray}
                      </span>
                    </div>
                  </div>
                </div>

                {!printer.isBuiltIn && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPrinter(printer.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectPrinter(printer)}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSelected ? t.activeBadge : t.setActive}</span>
                  </button>

                  {printer.ipAddress && (
                    <a
                      href={`http://${printer.ipAddress}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-cyan-700 dark:text-cyan-300 text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t.btnPortal}</span>
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleCheckIp(printer)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  {reach === 'checking' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-500" />
                  ) : reach === 'online' ? (
                    <Wifi className="w-3.5 h-3.5 text-emerald-500" />
                  ) : reach === 'offline' ? (
                    <WifiOff className="w-3.5 h-3.5 text-rose-500" />
                  ) : (
                    <Wifi className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span
                    className={
                      reach === 'online'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : reach === 'offline'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }
                  >
                    {reach === 'online'
                      ? t.statusOnline
                      : reach === 'offline'
                      ? t.statusOffline
                      : t.statusUnknown}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Button-Driven Add Custom Printer Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t.addPrinter}
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveNewPrinter} className="mt-4 space-y-4">
              {/* Brand Presets as Buttons */}
              <div className="grid grid-cols-4 gap-1.5">
                {(['Kyocera', 'HP', 'Dell', 'Generic'] as Array<PrinterProfile['brand']>).map(
                  (b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => handleBrandChange(b)}
                      className={`py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        brand === b
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {b}
                    </button>
                  )
                )}
              </div>

              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Kyocera TASKalfa..."
                className="w-full rounded-xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-slate-900 dark:text-white"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={ipAddress}
                  onChange={(e) => setIpAddress(e.target.value)}
                  placeholder="192.168.1.201"
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-slate-900 dark:text-white font-mono"
                />
                <input
                  type="text"
                  value={hostname}
                  onChange={(e) => setHostname(e.target.value)}
                  placeholder="KM292BD5"
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-slate-900 dark:text-white font-mono"
                />
              </div>

              {/* Color & Port Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsColor(true)}
                  className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    isColor
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.colorFull}
                </button>
                <button
                  type="button"
                  onClick={() => setIsColor(false)}
                  className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    !isColor
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.colorGray}
                </button>
              </div>

              {/* Max Paper Size Buttons */}
              <div className="grid grid-cols-6 gap-1.5">
                {(Object.keys(PAPER_DIMENSIONS) as PaperSizeKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setMaxPaperSize(k)}
                    className={`py-2 rounded-lg text-xs font-mono font-bold border cursor-pointer ${
                      maxPaperSize === k
                        ? 'bg-cyan-600 border-cyan-600 text-white'
                        : 'bg-slate-50 dark:bg-[#0f172a] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="submit"
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                >
                  {t.saveBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
