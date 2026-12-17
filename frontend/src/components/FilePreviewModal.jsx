import React, { useEffect, useState } from 'react';
import api from '../api';
import ViewportPortal from './ViewportPortal';

export default function FilePreviewModal({ open, url, filename, title, onClose }) {
  const [blobUrl, setBlobUrl] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !url) return undefined;
    let active = true;
    let createdUrl = '';

    async function loadFile() {
      setLoading(true);
      setError('');
      setBlobUrl('');
      try {
        const cleanUrl = url.startsWith('/api/') ? url.slice(4) : url;
        const response = await api.get(cleanUrl, {
          params: { inline: 1 },
          responseType: 'blob',
          cache: false,
        });
        if (!active) return;
        const contentType = response.headers?.['content-type'] || response.data?.type || '';
        const blob = new Blob([response.data], { type: contentType || 'application/octet-stream' });
        createdUrl = URL.createObjectURL(blob);
        setMimeType(contentType);
        setBlobUrl(createdUrl);
      } catch (err) {
        if (active) {
          setError('Unable to preview this file right now. Try downloading it instead.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadFile();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, url]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const lowerName = (filename || '').toLowerCase();
  const isPdf = mimeType.includes('pdf') || lowerName.endsWith('.pdf');
  const isImage = mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(lowerName);

  const handleDownload = async () => {
    if (blobUrl) {
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = filename || 'document';
      anchor.click();
      return;
    }
    try {
      const cleanUrl = url.startsWith('/api/') ? url.slice(4) : url;
      const response = await api.get(cleanUrl, { responseType: 'blob', cache: false });
      const dlUrl = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = dlUrl;
      anchor.download = filename || 'document';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
    } catch {
      setError('Unable to download the file.');
    }
  };

  return (
    <ViewportPortal>
      <div
        className="fixed inset-0 z-[9995] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-label={title || filename || 'Document preview'}
        onClick={onClose}
      >
        <div
          className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4b94]">
              Document Preview
            </p>
            <h3 className="truncate text-base font-black text-slate-900">
              {title || filename || 'Uploaded Document'}
            </h3>
            {filename ? (
              <p className="truncate text-xs text-slate-500">{filename}</p>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="rounded-xl bg-[#0f4b94] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0b3b76]"
            >
              Download File
            </button>
            {blobUrl ? (
              <a
                href={blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
              >
                Open in New Tab
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
            >
              ✕ Close
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-4">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <div className="rounded-xl bg-white px-6 py-4 text-sm font-semibold text-slate-600 shadow-sm">
                Loading document preview...
              </div>
            </div>
          ) : error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="rounded-xl bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-800">{error}</p>
              <button
                type="button"
                onClick={handleDownload}
                className="rounded-xl bg-[#0f4b94] px-4 py-2 text-sm font-bold text-white"
              >
                Download Instead
              </button>
            </div>
          ) : blobUrl && isPdf ? (
            <iframe
              src={blobUrl}
              title={filename || 'PDF Preview'}
              className="h-full w-full rounded-xl border border-slate-200 bg-white shadow-inner"
            />
          ) : blobUrl && isImage ? (
            <div className="flex h-full items-center justify-center">
              <img
                src={blobUrl}
                alt={filename || 'Uploaded image'}
                className="max-h-full max-w-full rounded-xl border border-slate-200 bg-white object-contain shadow-md"
              />
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm font-semibold text-slate-600">Preview is not supported for this file format.</p>
              <button
                type="button"
                onClick={handleDownload}
                className="rounded-xl bg-[#0f4b94] px-4 py-2 text-sm font-bold text-white"
              >
                Download File
              </button>
            </div>
          )}
        </div>
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-2 text-center text-[11px] font-medium text-slate-500">
          Press Esc or click outside to close · Background scroll locked
        </div>
      </div>
    </div>
    </ViewportPortal>
  );
}
