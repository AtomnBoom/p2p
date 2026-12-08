import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AttachmentMeta } from '@shared/types/content';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfBookReaderProps {
  bookPdf: AttachmentMeta;
  title: string;
  onClose: () => void;
}

export function PdfBookReader({
  bookPdf,
  title,
  onClose,
}: PdfBookReaderProps): React.ReactElement {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [leftPageNum, setLeftPageNum] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isLandscape, setIsLandscape] = useState(false);
  const [zoom, setZoom] = useState<number>(1);
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadPdf(): Promise<void> {
      try {
        setLoading(true);
        const b64 = await window.electronAPI.readAttachmentBase64(bookPdf);
        if (!b64) {
          setError('Файл книги ещё синхронизируется с узлами сети. Повторите через пару секунд.');
          setLoading(false);
          return;
        }
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

        const doc = await pdfjsLib.getDocument({ data: bytes }).promise;
        if (!cancelled) {
          setPdfDoc(doc);
          setTotalPages(doc.numPages);
          setLeftPageNum(1);
          setZoom(1);
          setLoading(false);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Ошибка открытия PDF-книги');
          setLoading(false);
        }
      }
    }
    void loadPdf();
    return () => {
      cancelled = true;
    };
  }, [bookPdf]);

  useEffect(() => {
    let isCancelled = false;
    async function renderSpread(): Promise<void> {
      if (!pdfDoc) return;
      const firstPage = await pdfDoc.getPage(leftPageNum);
      const baseViewport = firstPage.getViewport({ scale: 1 });
      const landscape = baseViewport.width > baseViewport.height;
      setIsLandscape(landscape);

      const pagesPerSpread = landscape ? 1 : 2;
      const availWidth = Math.max(400, window.innerWidth - 260);
      const availHeight = Math.max(300, window.innerHeight - 130);
      const fitScaleW = availWidth / pagesPerSpread / baseViewport.width;
      const fitScaleH = availHeight / baseViewport.height;
      const effectiveScale = Math.min(fitScaleW, fitScaleH) * zoom;
      const dpr = window.devicePixelRatio || 1;

      const renderPage = async (pageNum: number, canvas: HTMLCanvasElement | null): Promise<void> => {
        if (!canvas || isCancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        if (pageNum > pdfDoc.numPages) {
          const cssW = Math.round(baseViewport.width * effectiveScale);
          const cssH = Math.round(baseViewport.height * effectiveScale);
          canvas.width = Math.round(cssW * dpr);
          canvas.height = Math.round(cssH * dpr);
          canvas.style.width = `${cssW}px`;
          canvas.style.height = `${cssH}px`;
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          return;
        }

        const page = await pdfDoc.getPage(pageNum);
        const cssViewport = page.getViewport({ scale: effectiveScale });
        const renderViewport = page.getViewport({ scale: effectiveScale * dpr });

        canvas.width = Math.round(renderViewport.width);
        canvas.height = Math.round(renderViewport.height);
        canvas.style.width = `${Math.round(cssViewport.width)}px`;
        canvas.style.height = `${Math.round(cssViewport.height)}px`;

        await page.render({ canvasContext: ctx, viewport: renderViewport, canvas }).promise;
      };

      await renderPage(leftPageNum, leftCanvasRef.current);
      if (!landscape) {
        await renderPage(leftPageNum + 1, rightCanvasRef.current);
      }
    }
    void renderSpread();
    return () => {
      isCancelled = true;
    };
  }, [pdfDoc, leftPageNum, zoom]);
  const step = isLandscape ? 1 : 2;

  const turnPage = (dir: 'next' | 'prev'): void => {
    if (dir === 'next' && leftPageNum + step <= totalPages) {
      setFlipDirection('next');
      setTimeout(() => {
        setLeftPageNum((p) => p + step);
        setFlipDirection(null);
      }, 200);
    } else if (dir === 'prev' && leftPageNum - step >= 1) {
      setFlipDirection('prev');
      setTimeout(() => {
        setLeftPageNum((p) => p - step);
        setFlipDirection(null);
      }, 200);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowRight') turnPage('next');
      if (e.key === 'ArrowLeft') turnPage('prev');
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))));
      if (e.key === '-') setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const ctrlBtnStyle: React.CSSProperties = {
    padding: '0.4rem 0.75rem',
    borderRadius: '6px',
    border: '1px solid #475569',
    background: '#1e293b',
    color: '#fff',
    fontWeight: 600,
    cursor: 'pointer',
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.92)', display: 'flex', flexDirection: 'column', zIndex: 60, padding: '0.85rem 1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#fff', marginBottom: '0.65rem', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <strong>{title}</strong> •{' '}
          {isLandscape
            ? `Слайд ${leftPageNum} из ${totalPages}`
            : `Стр. ${leftPageNum}–${Math.min(leftPageNum + 1, totalPages)} из ${totalPages}`}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <button type="button" onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))} style={ctrlBtnStyle}>
            − Уменьшить
          </button>
          <span style={{ minWidth: '54px', textAlign: 'center', fontWeight: 700, fontSize: '0.9rem' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button type="button" onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))} style={ctrlBtnStyle}>
            + Приблизить
          </button>
          <button type="button" onClick={() => setZoom(1)} style={ctrlBtnStyle}>
            По экрану
          </button>
          <button type="button" onClick={onClose} style={{ padding: '0.45rem 0.95rem', borderRadius: '6px', border: 'none', background: '#ef4444', color: '#fff', fontWeight: 600, cursor: 'pointer', marginLeft: '0.5rem' }}>
            Закрыть (Esc)
          </button>
        </div>
      </div>

      {loading && <div style={{ color: '#fff', padding: '2rem', textAlign: 'center' }}>Загрузка страниц электронной книги...</div>}
      {error && <div style={{ background: '#fee2e2', color: '#991b1b', padding: '1rem', borderRadius: '8px' }}>{error}</div>}

      {!loading && !error && (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', overflow: 'hidden' }}>
          <button
            type="button"
            disabled={leftPageNum <= 1}
            onClick={() => turnPage('prev')}
            style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', border: 'none', background: leftPageNum <= 1 ? '#334155' : '#2563eb', color: '#fff', fontWeight: 700, cursor: leftPageNum <= 1 ? 'not-allowed' : 'pointer', flexShrink: 0 }}
          >
            ← Назад
          </button>

          <div style={{ flex: 1, height: '100%', overflow: 'auto', display: 'flex', alignItems: zoom > 1 ? 'flex-start' : 'center', justifyContent: zoom > 1 ? 'flex-start' : 'center', padding: '0.5rem' }}>
            <div
              style={{
                display: 'inline-flex',
                background: '#cbd5e1',
                padding: '8px',
                borderRadius: '10px',
                boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
                perspective: '1600px',
                transform: flipDirection === 'next' ? 'rotateY(-6deg)' : flipDirection === 'prev' ? 'rotateY(6deg)' : 'rotateY(0deg)',
                transition: 'transform 0.2s ease-in-out',
                margin: 'auto',
              }}
            >
              <canvas
                ref={leftCanvasRef}
                style={{
                  background: '#fff',
                  borderRight: isLandscape ? 'none' : '2px solid #94a3b8',
                  boxShadow: isLandscape ? 'none' : 'inset -12px 0 20px rgba(0,0,0,0.06)',
                  display: 'block',
                }}
              />
              {!isLandscape && (
                <canvas
                  ref={rightCanvasRef}
                  style={{
                    background: '#fff',
                    boxShadow: 'inset 12px 0 20px rgba(0,0,0,0.06)',
                    display: 'block',
                  }}
                />
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={leftPageNum + step > totalPages}
            onClick={() => turnPage('next')}
            style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', border: 'none', background: leftPageNum + step > totalPages ? '#334155' : '#2563eb', color: '#fff', fontWeight: 700, cursor: leftPageNum + step > totalPages ? 'not-allowed' : 'pointer', flexShrink: 0 }}
          >
            Вперёд →
          </button>
        </div>
      )}
    </div>
  );
}
