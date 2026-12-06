import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Language, PrintLogEntry, SupportedFileType } from '../types/print';
import { translations } from '../i18n/translations';

interface PrintLogsViewProps {
  lang: Language;
  logs: PrintLogEntry[];
  onDeleteLog: (id: string) => Promise<void>;
  onClearAllLogs: () => Promise<void>;
}

type CategoryFilter = 'all' | SupportedFileType;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export const PrintLogsView: React.FC<PrintLogsViewProps> = ({
  lang,
  logs,
  onDeleteLog,
  onClearAllLogs,
}) => {
  const t = translations[lang];
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [selectedLog, setSelectedLog] = useState<PrintLogEntry | null>(null);

  const filteredLogs = useMemo(() => {
    return logs.filter((entry) => {
      const matchesCat =
        categoryFilter === 'all' || entry.fileType === categoryFilter;
      const matchesSearch =
        !searchQuery.trim() ||
        entry.fileName.toLowerCase().includes(searchQuery.trim().toLowerCase());
      return matchesCat && matchesSearch;
    });
  }, [logs, categoryFilter, searchQuery]);

  const handleExportCsv = () => {
    if (logs.length === 0) return;
    const headers = [
      'ID',
      'Timestamp',
      'File Name',
      'File Type',
      'File Size (Bytes)',
      'Printer Name',
      'Printer IP',
      'Paper Size',
      'Layout Mode',
      'Color Mode',
      'Quality',
      'Copies',
      'Total Sheets',
    ];
    const rows = logs.map((l) => [
      l.id,
      new Date(l.timestamp).toISOString(),
      `"${l.fileName.replace(/"/g, '""')}"`,
      l.fileType,
      l.fileSize,
      `"${l.printerName.replace(/"/g, '""')}"`,
      l.printerIp,
      l.paperSize,
      `"${l.layoutMode.replace(/"/g, '""')}"`,
      l.colorMode,
      l.quality,
      l.copies,
      l.totalSheets,
    ]);

    const csvContent =
      '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Print-Amir-History-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const filterButtons: Array<{ key: CategoryFilter; label: string }> = [
    { key: 'all', label: t.filterAll },
    { key: 'image', label: t.filterImages },
    { key: 'excel', label: t.filterExcel },
    { key: 'word', label: t.filterWord },
    { key: 'pdf', label: t.filterPdf },
  ];

  const getFileTypeIcon = (type: SupportedFileType) => {
    switch (type) {
      case 'image':
        return <ImageIcon className="w-4 h-4 text-cyan-400 shrink-0" />;
      case 'excel':
        return <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />;
      case 'word':
        return <FileText className="w-4 h-4 text-blue-400 shrink-0" />;
      case 'pdf':
      default:
        return <FileText className="w-4 h-4 text-rose-400 shrink-0" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-[#1e293b]/70 border border-slate-800">
        <div>
          <h1 className="text-lg font-bold text-slate-100">{t.logsTitle}</h1>
          <p className="text-xs text-slate-400 mt-1">{t.logsSub}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={handleExportCsv}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-cyan-300 border border-cyan-500/30 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{t.exportCsvBtn}</span>
          </button>
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={onClearAllLogs}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-rose-950/70 disabled:opacity-40 text-rose-300 border border-rose-500/30 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t.clearLogsBtn}</span>
          </button>
        </div>
      </div>

      {/* Search Bar & Category Segmented Filter Controls */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 p-4 rounded-xl bg-[#0f172a]/90 border border-slate-800">
        <div className="relative flex-1">
          <Search
            className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 ${
              lang === 'ar' ? 'right-3.5' : 'left-3.5'
            }`}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className={`w-full rounded-lg bg-[#1e293b] border border-slate-700 py-2 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 ${
              lang === 'ar' ? 'pr-10 pl-3' : 'pl-10 pr-3'
            }`}
          />
        </div>

        {/* Interactive Filter Segmented Control */}
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#1e293b] border border-slate-800">
          {filterButtons.map((btn) => {
            const active = categoryFilter === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => setCategoryFilter(btn.key)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Logs Table / List */}
      {filteredLogs.length === 0 ? (
        <div className="p-12 text-center rounded-xl bg-[#0f172a]/80 border border-slate-800">
          <FileText className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-200">{t.noLogsFound}</h3>
          <p className="text-xs text-slate-400 mt-1">{t.noLogsSub}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-[#0f172a]/90 border border-slate-800">
          <table className="w-full text-xs text-left rtl:text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-[#1e293b]/70 text-slate-300">
                <th className="py-3 px-4 font-semibold">
                  {lang === 'ar' ? 'الملف' : 'File Name'}
                </th>
                <th className="py-3 px-4 font-semibold">
                  {lang === 'ar' ? 'الطابعة (IP)' : 'Printer (IP)'}
                </th>
                <th className="py-3 px-4 font-semibold">
                  {lang === 'ar' ? 'إعدادات التخطيط' : 'Layout & Paper'}
                </th>
                <th className="py-3 px-4 font-semibold">
                  {lang === 'ar' ? 'الورق والنسخ' : 'Sheets & Copies'}
                </th>
                <th className="py-3 px-4 font-semibold">
                  {lang === 'ar' ? 'التاريخ والوقت' : 'Timestamp'}
                </th>
                <th className="py-3 px-4 font-semibold text-end">
                  {lang === 'ar' ? 'إجراءات' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredLogs.map((entry) => (
                <tr
                  key={entry.id}
                  className="hover:bg-[#1e293b]/40 transition-colors"
                >
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      {getFileTypeIcon(entry.fileType)}
                      <div>
                        <div className="font-semibold text-slate-100">
                          {entry.fileName}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400">
                          {entry.fileType.toUpperCase()} · {formatBytes(entry.fileSize)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-200">
                    <div>{entry.printerName}</div>
                    <div className="text-[11px] text-slate-400">
                      {entry.printerIp}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-300">
                    {entry.paperSize} · {entry.layoutMode} ·{' '}
                    {entry.colorMode === 'grayscale' ? 'B&W' : 'Color'} ({entry.quality})
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-200">
                    {entry.totalSheets} {lang === 'ar' ? 'ورقة' : 'sheets'} ·{' '}
                    {entry.copies} {lang === 'ar' ? 'نسخة' : 'copies'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleString(
                      lang === 'ar' ? 'ar-EG' : 'en-US'
                    )}
                  </td>
                  <td className="py-3 px-4 text-end">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(entry)}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{t.viewDetailsBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLog(entry.id)}
                        className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-rose-950 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                        title={t.deleteLogBtn}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Details Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl bg-[#1e293b] border border-slate-700 p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-slate-100">
                {t.logDetailsModalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {selectedLog.thumbnailDataUrl && (
                <div className="sm:col-span-2 flex justify-center p-3 rounded-lg bg-[#0f172a] border border-slate-800">
                  <img
                    key={selectedLog.id}
                    src={selectedLog.thumbnailDataUrl}
                    alt={selectedLog.fileName}
                    loading="lazy"
                    crossOrigin="anonymous"
                    referrerPolicy="no-referrer"
                    className="max-h-48 object-contain border border-slate-700 bg-white"
                  />
                </div>
              )}
              <div>
                <span className="text-slate-400 block">File Name</span>
                <strong className="text-slate-100">{selectedLog.fileName}</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Format & Size</span>
                <strong className="text-slate-100 font-mono tabular-nums">
                  {selectedLog.fileType.toUpperCase()} · {formatBytes(selectedLog.fileSize)}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">Target Printer</span>
                <strong className="text-slate-100">
                  {selectedLog.printerName} ({selectedLog.printerIp})
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">Paper & Layout</span>
                <strong className="text-slate-100 font-mono tabular-nums">
                  {selectedLog.paperSize} · {selectedLog.layoutMode}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">Color & Quality</span>
                <strong className="text-slate-100 font-mono">
                  {selectedLog.colorMode} · {selectedLog.quality.toUpperCase()}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">Copies & Sheets</span>
                <strong className="text-emerald-400 font-mono tabular-nums">
                  {selectedLog.copies} copies · {selectedLog.totalSheets} output sheets
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
