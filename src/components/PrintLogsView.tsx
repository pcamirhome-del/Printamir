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
      'Type',
      'Size',
      'Printer',
      'IP',
      'Paper',
      'Layout',
      'Color',
      'Quality',
      'Copies',
      'Sheets',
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
    a.download = `Print-Amir-Logs-${new Date().toISOString().slice(0, 10)}.csv`;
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
        return <ImageIcon className="w-4 h-4 text-cyan-500 shrink-0" />;
      case 'excel':
        return <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />;
      case 'word':
        return <FileText className="w-4 h-4 text-blue-500 shrink-0" />;
      case 'pdf':
      default:
        return <FileText className="w-4 h-4 text-rose-500 shrink-0" />;
    }
  };

  return (
    <div className="space-y-4">
      {/* Search + Category Filter + Export */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 shadow-xs">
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
            className={`w-full rounded-xl bg-slate-50 dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 py-2 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 ${
              lang === 'ar' ? 'pr-10 pl-3' : 'pl-10 pr-3'
            }`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#1e293b] border border-slate-200 dark:border-slate-800">
          {filterButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => setCategoryFilter(btn.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                categoryFilter === btn.key
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-800 dark:text-cyan-300 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{t.exportCsv}</span>
          </button>
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={onClearAllLogs}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/70 disabled:opacity-40 text-rose-600 dark:text-rose-300 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t.clearLogs}</span>
          </button>
        </div>
      </div>

      {/* Logs List */}
      {filteredLogs.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-white dark:bg-[#0f172a]/80 border border-slate-200 dark:border-slate-800">
          <FileText className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">
            {t.noLogs}
          </h3>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 shadow-xs">
          <table className="w-full text-xs text-left rtl:text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1e293b]/70 text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 font-bold">{lang === 'ar' ? 'الملف' : 'File'}</th>
                <th className="py-3 px-4 font-bold">{lang === 'ar' ? 'الطابعة' : 'Printer'}</th>
                <th className="py-3 px-4 font-bold">{lang === 'ar' ? 'الإعدادات' : 'Layout'}</th>
                <th className="py-3 px-4 font-bold">{lang === 'ar' ? 'الوقت' : 'Time'}</th>
                <th className="py-3 px-4 font-bold text-end"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
              {filteredLogs.map((entry) => (
                <tr
                  key={entry.id}
                  className="hover:bg-slate-50 dark:hover:bg-[#1e293b]/40 transition-colors"
                >
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      {getFileTypeIcon(entry.fileType)}
                      <div>
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {entry.fileName}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {entry.fileType.toUpperCase()} · {formatBytes(entry.fileSize)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    <div>{entry.printerName}</div>
                    <div className="text-[11px] text-slate-400">{entry.printerIp}</div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {entry.paperSize} · {entry.layoutMode} · {entry.totalSheets}×{entry.copies}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleString(
                      lang === 'ar' ? 'ar-EG' : 'en-US'
                    )}
                  </td>
                  <td className="py-3 px-4 text-end">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(entry)}
                        className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLog(entry.id)}
                        className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950 text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {selectedLog.fileName}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              {selectedLog.thumbnailDataUrl && (
                <div className="col-span-2 flex justify-center p-3 rounded-xl bg-slate-50 dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800">
                  <img
                    key={selectedLog.id}
                    src={selectedLog.thumbnailDataUrl}
                    alt={selectedLog.fileName}
                    loading="lazy"
                    crossOrigin="anonymous"
                    referrerPolicy="no-referrer"
                    className="max-h-44 object-contain border border-slate-300 dark:border-slate-700 bg-white"
                  />
                </div>
              )}
              <div>
                <span className="text-slate-400 block">{lang === 'ar' ? 'الطابعة' : 'Printer'}</span>
                <strong className="text-slate-900 dark:text-slate-100">
                  {selectedLog.printerName}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">{lang === 'ar' ? 'المقاس' : 'Paper'}</span>
                <strong className="text-slate-900 dark:text-slate-100 font-mono">
                  {selectedLog.paperSize} · {selectedLog.layoutMode}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">{lang === 'ar' ? 'الجودة' : 'Quality'}</span>
                <strong className="text-slate-900 dark:text-slate-100 font-mono">
                  {selectedLog.colorMode} · {selectedLog.quality}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">{lang === 'ar' ? 'الورق' : 'Sheets'}</span>
                <strong className="text-emerald-600 dark:text-emerald-400 font-mono">
                  {selectedLog.totalSheets} × {selectedLog.copies}
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
