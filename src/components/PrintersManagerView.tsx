import React, { useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Network,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { BRAND_PRESETS } from '../services/db';
import {
  checkPrinterReachability,
  downloadLocalPrintBridgeScript,
} from '../services/printExecution';
import {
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
    Record<string, 'idle' | 'checking' | 'reachable' | 'unreachable'>
  >({});
  const [showAddModal, setShowAddModal] = useState(false);

  // Add Printer form state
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
    const res = await checkPrinterReachability(printer.ipAddress);
    setReachabilityMap((prev) => ({ ...prev, [printer.id]: res }));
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
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-[#1e293b]/70 border border-slate-800">
        <div>
          <h1 className="text-lg font-bold text-slate-100">{t.printersManagerTitle}</h1>
          <p className="text-xs text-slate-400 mt-1">{t.printersManagerSub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={downloadLocalPrintBridgeScript}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-cyan-500/30 text-cyan-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{t.downloadBridgeBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.addCustomPrinterBtn}</span>
          </button>
        </div>
      </div>

      {/* Printers Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {printers.map((printer) => {
          const isSelected = activePrinter.id === printer.id;
          const reachability = reachabilityMap[printer.id] || 'idle';

          return (
            <div
              key={printer.id}
              className={`p-5 rounded-xl border transition-all ${
                isSelected
                  ? 'bg-[#1e293b]/90 border-emerald-500/70'
                  : 'bg-[#0f172a]/85 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`p-3 rounded-lg ${
                      isSelected
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Printer className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-100">
                        {printer.name}
                      </h3>
                      <span className="text-xs font-mono text-slate-400">
                        · {printer.brand}
                      </span>
                    </div>

                    {/* Clean unboxed metadata row */}
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs font-mono tabular-nums text-slate-300">
                      <span>IP: {printer.ipAddress}</span>
                      <span aria-hidden="true">·</span>
                      <span>ID: {printer.hostname}</span>
                      <span aria-hidden="true">·</span>
                      <span>Port: {printer.port}</span>
                      <span aria-hidden="true">·</span>
                      <span className={printer.isColor ? 'text-cyan-400' : 'text-amber-300'}>
                        {printer.isColor
                          ? lang === 'ar'
                            ? 'ألوان (Color Laser)'
                            : 'Color Laser'
                          : lang === 'ar'
                          ? 'أبيض وأسود (Monochrome B&W)'
                          : 'Monochrome (B&W)'}
                      </span>
                    </div>
                  </div>
                </div>

                {!printer.isBuiltIn && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPrinter(printer.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                    title={t.deletePrinterBtn}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <p className="mt-3 text-xs text-slate-400 leading-relaxed">
                {lang === 'ar' ? printer.specsAr : printer.specsEn}
              </p>

              {/* Supported Paper Sizes */}
              <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono">
                <span>
                  {lang === 'ar' ? 'الأحجام المدعومة:' : 'Supported Sizes:'}{' '}
                  <strong className="text-slate-200">
                    {printer.supportedSizes.join(' / ')}
                  </strong>
                </span>
                <span>
                  {printer.supportsDuplex
                    ? lang === 'ar'
                      ? 'يدعم الطباعة على الوجهين (Auto-Duplex)'
                      : 'Auto-Duplex Ready'
                    : lang === 'ar'
                    ? 'وجه واحد / يدوي'
                    : 'Simplex / Manual Duplex'}
                </span>
              </div>

              {/* Action Buttons Row */}
              <div className="mt-4 pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectPrinter(printer)}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSelected ? t.selectedBadge : t.selectPrinterBtn}</span>
                  </button>

                  {printer.ipAddress && (
                    <a
                      href={`http://${printer.ipAddress}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-cyan-300 text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t.openPrinterPortalBtn}</span>
                    </a>
                  )}
                </div>

                {/* Reachability Test */}
                <button
                  type="button"
                  onClick={() => handleCheckIp(printer)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {reachability === 'checking' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                  ) : (
                    <Network className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>
                    {reachability === 'checking'
                      ? t.statusChecking
                      : reachability === 'reachable'
                      ? t.statusReachable
                      : reachability === 'unreachable'
                      ? t.statusLocalNetwork
                      : t.checkReachabilityBtn}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Custom Printer Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl bg-[#1e293b] border border-slate-700 p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-slate-100">
                {t.addCustomPrinterBtn}
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewPrinter} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t.printerBrandLabel}
                </label>
                <select
                  value={brand}
                  onChange={(e) =>
                    handleBrandChange(e.target.value as PrinterProfile['brand'])
                  }
                  className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                >
                  {(Object.keys(BRAND_PRESETS) as Array<PrinterProfile['brand']>).map(
                    (b) => (
                      <option key={b} value={b}>
                        {lang === 'ar'
                          ? BRAND_PRESETS[b].labelAr
                          : BRAND_PRESETS[b].labelEn}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t.printerNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {t.printerIpLabel}
                  </label>
                  <input
                    type="text"
                    value={ipAddress}
                    onChange={(e) => setIpAddress(e.target.value)}
                    placeholder="192.168.1.201"
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {t.printerHostLabel}
                  </label>
                  <input
                    type="text"
                    value={hostname}
                    onChange={(e) => setHostname(e.target.value)}
                    placeholder="KM292BD5"
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {t.printerPortLabel}
                  </label>
                  <select
                    value={port}
                    onChange={(e) => setPort(Number(e.target.value))}
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100 font-mono"
                  >
                    <option value={9100}>9100 (Raw TCP)</option>
                    <option value={631}>631 (IPP / AirPrint)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {t.printerColorLabel}
                  </label>
                  <select
                    value={isColor ? 'color' : 'mono'}
                    onChange={(e) => setIsColor(e.target.value === 'color')}
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                  >
                    <option value="color">{t.colorFull}</option>
                    <option value="mono">{t.colorGray}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {t.printerMaxPaperLabel}
                  </label>
                  <select
                    value={maxPaperSize}
                    onChange={(e) => setMaxPaperSize(e.target.value as PaperSizeKey)}
                    className="w-full rounded-lg bg-[#0f172a] border border-slate-700 px-3 py-2 text-slate-100"
                  >
                    {(Object.keys(PAPER_DIMENSIONS) as PaperSizeKey[]).map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={supportsDuplex}
                  onChange={(e) => setSupportsDuplex(e.target.checked)}
                  className="rounded border-slate-600 text-emerald-500 focus:ring-emerald-500"
                />
                <span>{t.printerDuplexLabel}</span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 cursor-pointer"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                >
                  {t.savePrinterBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
