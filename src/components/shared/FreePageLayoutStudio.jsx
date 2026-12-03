import React, { useState, useRef, useEffect } from 'react';
import {
  X, Crop, RotateCw, RefreshCw, Printer, Check, Loader2, Move, Undo2,
  AlignLeft, AlignCenter, AlignRight, ArrowUp, ArrowDown, MoveVertical,
  ArrowLeft, ArrowRight, CreditCard, Columns, Rows, Layers, Sparkles,
  AlertTriangle, ArrowLeftRight, Plus, Minus, ShieldCheck,
  Copy, ClipboardPaste, CopyPlus, Trash2, FilePlus2, CheckSquare
} from 'lucide-react';
import {
  PAPER_MM,
  ID_CARD_MM,
  DEFAULT_CORNERS,
  FULL_CORNERS,
  detectAutoEdges,
  loadImageElement,
  rotateImage90,
  warpAndFilterDocument,
  composeMultiPageSheets
} from '../../utils/idCardCanvas';
import LiveCropModal from './LiveCropModal';

/**
 * Helper to create initial nicely positioned items on A4/A3/Legal sheet (runs ONLY once on first open)
 */
export async function buildInitialLayoutItems(
  sourceImages = [],
  paperSize = 'A4',
  orientation = 'portrait',
  isIdMode = false,
  initialMode = 'side_by_side'
) {
  const basePaper = PAPER_MM[paperSize] || PAPER_MM.A4;
  const pageMmW = orientation === 'landscape' ? basePaper.height : basePaper.width;
  const pageMmH = orientation === 'landscape' ? basePaper.width : basePaper.height;
  const pageAspect = pageMmW / pageMmH;

  const out = [];
  for (let i = 0; i < sourceImages.length; i++) {
    const src = sourceImages[i];
    const url = src.croppedUrl || src.url || src.originalUrl || src.previewUrl;
    if (!url) continue;

    let aspect = src.aspectRatio || 1.586;
    let naturalW = src.naturalWidth || 1200;
    let naturalH = src.naturalHeight || 800;
    try {
      const img = await loadImageElement(url);
      aspect = img.width / Math.max(1, img.height);
      naturalW = img.width;
      naturalH = img.height;
    } catch {
      // fallback dimensions
    }

    if (isIdMode || sourceImages.length >= 2) {
      const wFrac = Math.min(0.44, ID_CARD_MM.width / pageMmW);
      const hFrac = Math.min(0.44, (ID_CARD_MM.width / Math.max(0.2, aspect)) / pageMmH);
      const gapX = 10 / pageMmW;
      const gapY = 12 / pageMmH;

      let x = 0.08;
      let y = 0.06;
      let pageIndex = 1;

      if (initialMode === 'separate_pages') {
        pageIndex = i + 1;
        x = (1 - wFrac) / 2;
        y = 0.08;
      } else if (initialMode === 'up_down') {
        x = (1 - wFrac) / 2;
        y = 0.06 + i * (hFrac + gapY);
      } else {
        const totalW = sourceImages.length >= 2 ? wFrac * 2 + gapX : wFrac;
        const startX = Math.max(0.03, (1 - totalW) / 2);
        const col = i % 2;
        const row = Math.floor(i / 2);
        x = startX + col * (wFrac + gapX);
        y = 0.06 + row * (hFrac + gapY);
      }

      out.push({
        id: src.id || `item-${i}`,
        sourceFileId: src.id || `item-${i}`,
        label: src.label || (i === 0 ? 'Front Side' : i === 1 ? 'Back Side' : `Image ${i + 1}`),
        pageIndex: src.pageIndex || pageIndex,
        rawUrl: src.rawUrl || url,
        croppedUrl: url,
        corners: src.corners || DEFAULT_CORNERS.map(c => ({ ...c })),
        filter: src.filter || 'original',
        brightness: src.brightness || 0,
        contrast: src.contrast || 0,
        aspectRatio: aspect,
        naturalWidth: naturalW,
        naturalHeight: naturalH,
        rotation: src.rotation || 0,
        x: src.x ?? x,
        y: src.y ?? y,
        w: src.w ?? wFrac,
        h: src.h ?? hFrac
      });
    } else {
      let wFrac = 0.84;
      let hFrac = (wFrac * pageAspect) / aspect;
      if (hFrac > 0.84) {
        hFrac = 0.84;
        wFrac = (hFrac * aspect) / pageAspect;
      }

      out.push({
        id: src.id || `item-${i}`,
        sourceFileId: src.id || `item-${i}`,
        label: src.label || src.name || `Image ${i + 1}`,
        pageIndex: src.pageIndex || 1,
        rawUrl: src.rawUrl || url,
        croppedUrl: url,
        corners: src.corners || DEFAULT_CORNERS.map(c => ({ ...c })),
        filter: src.filter || 'original',
        brightness: src.brightness || 0,
        contrast: src.contrast || 0,
        aspectRatio: aspect,
        naturalWidth: naturalW,
        naturalHeight: naturalH,
        rotation: src.rotation || 0,
        x: src.x ?? Math.max(0.04, (1 - wFrac) / 2),
        y: src.y ?? Math.max(0.04, (1 - hFrac) / 2),
        w: src.w ?? wFrac,
        h: src.h ?? hFrac
      });
    }
  }
  return out;
}

export default function FreePageLayoutStudio({
  isOpen,
  sessionKey = 'default',
  title = 'Customize Page Layout & Crop',
  sourceImages = [],
  initialItems = null,
  initialPaperSize = 'A4',
  initialOrientation = 'portrait',
  initialColorMode = 'color',
  initialCopies = 1,
  initialLayoutPreset = 'side_by_side',
  isIdMode = false,
  showPrintButton = false,
  onClose,
  onSave
}) {
  const [paperSize, setPaperSize] = useState(initialPaperSize);
  const [orientation, setOrientation] = useState(initialOrientation);
  const [colorMode, setColorMode] = useState(initialColorMode);
  const [copies, setCopies] = useState(Math.max(1, Number(initialCopies) || 1));
  const [showCutGuides, setShowCutGuides] = useState(isIdMode);
  const [smartSnap, setSmartSnap] = useState(true);

  const [items, setItems] = useState([]);
  const [undoStack, setUndoStack] = useState([]);
  const [activePage, setActivePage] = useState(1);
  const [minPages, setMinPages] = useState(2);
  const [selectedIds, setSelectedIds] = useState([]);
  const [clipboardItems, setClipboardItems] = useState([]);
  const [studioNotice, setStudioNotice] = useState('');
  const [cropTargetId, setCropTargetId] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  const [interaction, setInteraction] = useState(null);
  const [guides, setGuides] = useState({ v: null, h: null });
  const [isApplyingAppearance, setIsApplyingAppearance] = useState(false);
  const [mobileTab, setMobileTab] = useState('edit'); // 'edit' | 'size' | 'color' | 'paper'
  const sheetRef = useRef(null);
  const appearanceTimerRef = useRef(null);
  const hasMovedRef = useRef(false);

  const completedInitKeyRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      completedInitKeyRef.current = null;
      return;
    }

    const currentSession = `${sessionKey}:${isOpen}`;
    if (completedInitKeyRef.current === currentSession) {
      return;
    }

    let cancelled = false;
    async function initOnce() {
      setIsInitializing(true);
      setPaperSize(initialPaperSize || 'A4');
      setOrientation(initialOrientation || 'portrait');
      setColorMode(initialColorMode || 'color');
      setCopies(Math.max(1, Number(initialCopies) || 1));
      setShowCutGuides(Boolean(isIdMode));
      setUndoStack([]);
      setActivePage(1);
      setMinPages(2);
      setClipboardItems([]);
      setStudioNotice('');

      if (Array.isArray(initialItems) && initialItems.length > 0) {
        const hydrated = [];
        for (let i = 0; i < initialItems.length; i++) {
          const it = initialItems[i];
          const srcFallback = sourceImages.find(s => s.id === it.id) || sourceImages[i];
          const rawUrl = it.rawUrl || srcFallback?.url || '';
          let croppedUrl = it.croppedUrl || '';
          let naturalWidth = it.naturalWidth || 1200;
          let naturalHeight = it.naturalHeight || 800;

          if (!croppedUrl && rawUrl) {
            try {
              const res = await warpAndFilterDocument(rawUrl, it.corners || DEFAULT_CORNERS, {
                filter: it.filter || 'original',
                brightness: it.brightness || 0,
                contrast: it.contrast || 0,
                maxDim: 1400
              });
              croppedUrl = res.dataUrl;
              naturalWidth = res.width;
              naturalHeight = res.height;
            } catch {
              croppedUrl = rawUrl;
            }
          }
          hydrated.push({
            ...it,
            pageIndex: Number(it.pageIndex) || 1,
            rawUrl,
            croppedUrl: croppedUrl || rawUrl,
            naturalWidth,
            naturalHeight
          });
        }
        if (!cancelled) {
          completedInitKeyRef.current = currentSession;
          setItems(hydrated);
          setSelectedIds(hydrated[0]?.id ? [hydrated[0].id] : []);
          setActivePage(hydrated[0]?.pageIndex || 1);
          setIsInitializing(false);
        }
        return;
      }

      const built = await buildInitialLayoutItems(
        sourceImages,
        initialPaperSize,
        initialOrientation,
        isIdMode,
        initialLayoutPreset
      );
      if (!cancelled) {
        completedInitKeyRef.current = currentSession;
        setItems(built);
        setSelectedIds(built[0]?.id ? [built[0].id] : []);
        setIsInitializing(false);
      }
    }

    initOnce();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, sessionKey]);

  // Keyboard shortcuts: Ctrl+A (Select All), Ctrl+C (Copy), Ctrl+V (Paste), Ctrl+Z (Undo), Delete
  useEffect(() => {
    if (!isOpen || cropTargetId) return;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'a') {
        e.preventDefault();
        const onPage = items.filter(it => (Number(it.pageIndex) || 1) === activePage);
        const idsToSelect = onPage.length > 0 ? onPage.map(it => it.id) : items.map(it => it.id);
        setSelectedIds(idsToSelect);
        setStudioNotice(`Selected all ${idsToSelect.length} item${idsToSelect.length === 1 ? '' : 's'} — edits now apply to all`);
        setTimeout(() => setStudioNotice(''), 2800);
      } else if (mod && key === 'c') {
        const curList = items.filter(it => selectedIds.includes(it.id));
        const fallback = items.find(it => (Number(it.pageIndex) || 1) === activePage);
        const toCopy = curList.length > 0 ? curList : (fallback ? [fallback] : []);
        if (toCopy.length > 0) {
          e.preventDefault();
          setClipboardItems(toCopy.map(it => ({ ...it })));
          setStudioNotice(`Copied ${toCopy.length} item${toCopy.length === 1 ? '' : 's'} — press Ctrl+V to paste`);
          setTimeout(() => setStudioNotice(''), 2800);
        }
      } else if (mod && key === 'v') {
        if (clipboardItems.length > 0) {
          e.preventDefault();
          setUndoStack(prev => [...prev.slice(-15), items.map(it => ({ ...it }))]);
          const newlyPasted = buildGroupPastedItems(clipboardItems, activePage, items);
          setItems(prev => [...prev, ...newlyPasted]);
          setSelectedIds(newlyPasted.map(p => p.id));
          setStudioNotice(`Pasted ${newlyPasted.length} item${newlyPasted.length === 1 ? '' : 's'} onto Page ${activePage}`);
          setTimeout(() => setStudioNotice(''), 2400);
        }
      } else if (mod && key === 'z') {
        if (undoStack.length > 0) {
          e.preventDefault();
          const last = undoStack[undoStack.length - 1];
          setItems(last);
          setUndoStack(prev => prev.slice(0, -1));
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        const remaining = items.filter(it => !selectedIds.includes(it.id));
        if (remaining.length >= 1 && remaining.length < items.length) {
          e.preventDefault();
          setUndoStack(prev => [...prev.slice(-15), items.map(it => ({ ...it }))]);
          setItems(remaining);
          const nextSel = remaining.find(it => (Number(it.pageIndex) || 1) === activePage)?.id || remaining[0]?.id;
          setSelectedIds(nextSel ? [nextSel] : []);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, cropTargetId, items, selectedIds, activePage, clipboardItems, undoStack]);

  if (!isOpen) return null;

  function computeSmartPastePos(base, pageItems) {
    if (!pageItems || pageItems.length === 0) {
      return { x: base.x, y: base.y };
    }
    const gap = 0.03;
    // Try right of base item
    if (base.x + base.w + gap + base.w <= 0.97) {
      const candX = base.x + base.w + gap;
      const candY = base.y;
      if (!pageItems.some(p => Math.abs(p.x - candX) < 0.03 && Math.abs(p.y - candY) < 0.03)) {
        return { x: candX, y: candY };
      }
    }
    // Try below base item
    if (base.y + base.h + gap + base.h <= 0.97) {
      const candX = base.x;
      const candY = base.y + base.h + gap;
      if (!pageItems.some(p => Math.abs(p.x - candX) < 0.03 && Math.abs(p.y - candY) < 0.03)) {
        return { x: candX, y: candY };
      }
    }
    // Cascade step offset cleanly inside bounds
    const step = (pageItems.length % 5) * 0.045 + 0.04;
    return {
      x: Math.max(0.02, Math.min(0.98 - base.w, (base.x + step) % Math.max(0.1, 0.96 - base.w))),
      y: Math.max(0.02, Math.min(0.98 - base.h, (base.y + step) % Math.max(0.1, 0.96 - base.h)))
    };
  }

  const basePaper = PAPER_MM[paperSize] || PAPER_MM.A4;
  const pageMmW = orientation === 'landscape' ? basePaper.height : basePaper.width;
  const pageMmH = orientation === 'landscape' ? basePaper.width : basePaper.height;
  const pageAspect = pageMmW / pageMmH;

  const totalAvailablePages = Math.max(minPages, ...items.map(it => Number(it.pageIndex) || 1));
  const pageNumbers = Array.from({ length: totalAvailablePages }, (_, idx) => idx + 1);

  const visibleItems = items.filter(it => (Number(it.pageIndex) || 1) === activePage);
  const selectedItemsList = items.filter(it => selectedIds.includes(it.id));
  const selectedItem = selectedItemsList[0]
    || visibleItems[0]
    || items[0]
    || null;
  const activeTargetIds = selectedItemsList.length > 0
    ? selectedItemsList.map(it => it.id)
    : (selectedItem ? [selectedItem.id] : []);
  const isMultiSelected = activeTargetIds.length > 1;
  const cropItem = items.find(it => it.id === cropTargetId) || null;

  const pushUndo = (snapshot = items) => {
    setUndoStack(prev => [...prev.slice(-15), snapshot.map(it => ({ ...it }))]);
  };

  const handleUndo = () => {
    setUndoStack(prev => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setItems(last);
      return prev.slice(0, -1);
    });
  };

  const flashNotice = (msg) => {
    setStudioNotice(msg);
    setTimeout(() => setStudioNotice(''), 2600);
  };

  const handleSelectAllOnPage = () => {
    const onPage = items.filter(it => (Number(it.pageIndex) || 1) === activePage);
    const ids = onPage.map(it => it.id);
    if (ids.length === 0) return;
    setSelectedIds(ids);
    flashNotice(`Selected all ${ids.length} on Page ${activePage} — edits apply to all`);
  };

  const handleSelectAllPages = () => {
    if (items.length === 0) return;
    setSelectedIds(items.map(it => it.id));
    flashNotice(`Selected all ${items.length} across all pages — edits apply to all`);
  };

  const handleCopySelected = () => {
    const toCopy = selectedItemsList.length > 0 ? selectedItemsList : (selectedItem ? [selectedItem] : []);
    if (toCopy.length === 0) return;
    setClipboardItems(toCopy.map(it => ({ ...it })));
    flashNotice(`Copied ${toCopy.length} item${toCopy.length === 1 ? '' : 's'} — switch page or press Ctrl+V`);
  };

  function buildGroupPastedItems(list, targetPage, currentItems) {
    const existingOnPage = currentItems.filter(it => (Number(it.pageIndex) || 1) === targetPage);

    if (list.length === 1) {
      const src = list[0];
      const pos = computeSmartPastePos(src, existingOnPage);
      const baseName = src.label.replace(/\s*\(Copy.*\)$/, '');
      return [{
        ...src,
        id: `copy-${Date.now()}-0-${Math.random().toString(36).slice(2, 5)}`,
        label: `${baseName} (Copy ${currentItems.length + 1})`,
        pageIndex: targetPage,
        x: pos.x,
        y: pos.y
      }];
    }

    // Group paste: preserve exact relative formation, size, and appearance for all items
    let shiftX = 0;
    let shiftY = 0;

    if (existingOnPage.length > 0) {
      const minX = Math.min(...list.map(it => it.x));
      const minY = Math.min(...list.map(it => it.y));
      const maxRight = Math.max(...list.map(it => it.x + it.w));
      const maxBottom = Math.max(...list.map(it => it.y + it.h));
      const groupW = maxRight - minX;
      const groupH = maxBottom - minY;

      const occMaxRight = Math.max(...existingOnPage.map(it => it.x + it.w));
      const occMaxBottom = Math.max(...existingOnPage.map(it => it.y + it.h));

      if (occMaxBottom + 0.03 + groupH <= 0.98) {
        shiftX = 0;
        shiftY = (occMaxBottom + 0.03) - minY;
      } else if (occMaxRight + 0.03 + groupW <= 0.98) {
        shiftX = (occMaxRight + 0.03) - minX;
        shiftY = 0;
      } else {
        shiftX = Math.min(0.05, 0.98 - maxRight);
        shiftY = Math.min(0.05, 0.98 - maxBottom);
      }
    }

    return list.map((src, i) => {
      const baseName = src.label.replace(/\s*\(Copy.*\)$/, '');
      return {
        ...src,
        id: `copy-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        label: `${baseName} (Copy ${currentItems.length + i + 1})`,
        pageIndex: targetPage,
        x: Math.max(0.01, Math.min(0.99 - src.w, src.x + shiftX)),
        y: Math.max(0.01, Math.min(0.99 - src.h, src.y + shiftY))
      };
    });
  }

  const handlePasteToActivePage = (sources = clipboardItems) => {
    const list = Array.isArray(sources) ? sources : (sources ? [sources] : []);
    if (list.length === 0) return;
    pushUndo();
    const newlyPasted = buildGroupPastedItems(list, activePage, items);
    setItems(prev => [...prev, ...newlyPasted]);
    setSelectedIds(newlyPasted.map(p => p.id));
    flashNotice(`Pasted ${newlyPasted.length} ${newlyPasted.length === 1 ? 'copy' : 'copies'} onto Page ${activePage}`);
  };

  const handleDuplicateSelectedOnSamePage = () => {
    const toDup = selectedItemsList.length > 0 ? selectedItemsList : (selectedItem ? [selectedItem] : []);
    if (toDup.length === 0) return;
    setClipboardItems(toDup.map(it => ({ ...it })));
    handlePasteToActivePage(toDup);
  };

  const handleDeleteSelected = () => {
    if (activeTargetIds.length === 0) return;
    const remaining = items.filter(it => !activeTargetIds.includes(it.id));
    if (remaining.length === 0) return;
    pushUndo();
    setItems(remaining);
    const nextId = remaining.find(it => (Number(it.pageIndex) || 1) === activePage)?.id || remaining[0]?.id;
    setSelectedIds(nextId ? [nextId] : []);
    flashNotice(`Removed ${activeTargetIds.length} item${activeTargetIds.length === 1 ? '' : 's'}`);
  };

  const handleDuplicateActivePage = () => {
    const onPage = items.filter(it => (Number(it.pageIndex) || 1) === activePage);
    if (onPage.length === 0) {
      flashNotice(`Page ${activePage} is empty — add or paste an image first`);
      return;
    }
    pushUndo();
    const nextPageNum = Math.max(totalAvailablePages, ...items.map(it => Number(it.pageIndex) || 1)) + 1;
    const cloned = onPage.map((it, idx) => ({
      ...it,
      id: `dup-p${nextPageNum}-${Date.now()}-${idx}`,
      pageIndex: nextPageNum
    }));
    setMinPages(nextPageNum);
    setItems(prev => [...prev, ...cloned]);
    setActivePage(nextPageNum);
    setSelectedIds(cloned.map(c => c.id));
    flashNotice(`Duplicated Page ${activePage} → Page ${nextPageNum}`);
  };

  /**
   * Preserves real-world physical millimeter dimensions & exact aspect ratio
   * when switching Portrait <-> Landscape or Paper Size (A4/A3/Legal) — ZERO stretching!
   */
  const handlePaperOrOrientationChange = (nextPaperSize, nextOrientation) => {
    const nextBase = PAPER_MM[nextPaperSize] || PAPER_MM.A4;
    const nextMmW = nextOrientation === 'landscape' ? nextBase.height : nextBase.width;
    const nextMmH = nextOrientation === 'landscape' ? nextBase.width : nextBase.height;

    pushUndo();
    setItems(prev => prev.map((it) => {
      const aspect = Math.max(0.15, it.aspectRatio || 1);
      // Compute true physical mm size from current paper
      let physW = it.w * pageMmW;
      let physH = physW / aspect;

      // Scale uniformly ONLY if it overflows the new sheet bounds
      const maxFitW = nextMmW * 0.94;
      const maxFitH = nextMmH * 0.94;
      const shrink = Math.min(1, maxFitW / physW, maxFitH / physH);
      physW *= shrink;
      physH *= shrink;

      const newW = physW / nextMmW;
      const newH = physH / nextMmH;

      // Keep center position proportionally safe
      const centerX = it.x + it.w / 2;
      const centerY = it.y + it.h / 2;
      const newX = Math.max(0.02, Math.min(1 - newW - 0.02, centerX - newW / 2));
      const newY = Math.max(0.02, Math.min(1 - newH - 0.02, centerY - newH / 2));

      return { ...it, w: newW, h: newH, x: newX, y: newY };
    }));

    setPaperSize(nextPaperSize);
    setOrientation(nextOrientation);
  };

  const updateSelected = (updater, recordUndo = true) => {
    if (activeTargetIds.length === 0) return;
    if (recordUndo) pushUndo();
    setItems(prev => prev.map(it => (activeTargetIds.includes(it.id) ? updater(it) : it)));
  };

  const handlePointerDownItem = (e, item, mode) => {
    e.preventDefault();
    e.stopPropagation();

    const isToggleKey = e.shiftKey || e.ctrlKey || e.metaKey;
    let nextGroupIds = activeTargetIds;
    if (isToggleKey) {
      if (selectedIds.includes(item.id)) {
        nextGroupIds = selectedIds.length > 1 ? selectedIds.filter(id => id !== item.id) : selectedIds;
      } else {
        nextGroupIds = [...selectedIds, item.id];
      }
      setSelectedIds(nextGroupIds);
      return;
    } else if (!selectedIds.includes(item.id)) {
      nextGroupIds = [item.id];
      setSelectedIds(nextGroupIds);
    }

    pushUndo();
    if (sheetRef.current?.setPointerCapture) {
      try { sheetRef.current.setPointerCapture(e.pointerId); } catch {}
    } else {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    const origMap = {};
    items.forEach(it => {
      if (nextGroupIds.includes(it.id)) origMap[it.id] = { ...it };
    });

    const rect = sheetRef.current?.getBoundingClientRect();
    const centerClientX = rect ? rect.left + (item.x + item.w / 2) * rect.width : e.clientX;
    const centerClientY = rect ? rect.top + (item.y + item.h / 2) * rect.height : e.clientY;
    const startVecX = e.clientX - centerClientX;
    const startVecY = e.clientY - centerClientY;
    const startDist = Math.max(12, Math.hypot(startVecX, startVecY));
    const startAngle = Math.atan2(startVecY, startVecX) * (180 / Math.PI);

    hasMovedRef.current = false;
    setInteraction({
      mode,
      itemId: item.id,
      groupIds: nextGroupIds,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      centerClientX,
      centerClientY,
      startDist,
      startAngle,
      orig: { ...item },
      origMap
    });
  };

  const handlePointerMoveSheet = (e) => {
    if (!interaction || !sheetRef.current) return;
    e.preventDefault();
    const moveDist = Math.hypot(e.clientX - interaction.startClientX, e.clientY - interaction.startClientY);
    if (!hasMovedRef.current && moveDist < 4) {
      return;
    }
    hasMovedRef.current = true;
    const rect = sheetRef.current.getBoundingClientRect();
    let dx = (e.clientX - interaction.startX) / rect.width;
    let dy = (e.clientY - interaction.startY) / rect.height;
    const orig = interaction.orig;

    let vGuide = null;
    let hGuide = null;

    if (interaction.mode === 'drag') {
      const groupIds = interaction.groupIds || [interaction.itemId];
      // Clamp group delta so no selected item leaves the sheet
      for (const gid of groupIds) {
        const gOrig = interaction.origMap?.[gid];
        if (!gOrig) continue;
        dx = Math.max(-gOrig.x, Math.min(1 - gOrig.w - gOrig.x, dx));
        dy = Math.max(-gOrig.y, Math.min(1 - gOrig.h - gOrig.y, dy));
      }

      if (smartSnap && groupIds.length === 1) {
        const snapTol = 0.018;
        let nx = orig.x + dx;
        let ny = orig.y + dy;
        const centerX = nx + orig.w / 2;
        const centerY = ny + orig.h / 2;

        if (Math.abs(centerX - 0.5) < snapTol) {
          dx = 0.5 - orig.w / 2 - orig.x;
          vGuide = 0.5;
        }
        if (Math.abs(centerY - 0.5) < snapTol) {
          dy = 0.5 - orig.h / 2 - orig.y;
          hGuide = 0.5;
        }

        const siblings = items.filter(s => s.id !== orig.id && (s.pageIndex || 1) === (orig.pageIndex || 1));
        nx = orig.x + dx;
        ny = orig.y + dy;
        for (const sib of siblings) {
          if (Math.abs(nx - sib.x) < snapTol) { dx = sib.x - orig.x; vGuide = sib.x; }
          else if (Math.abs((nx + orig.w / 2) - (sib.x + sib.w / 2)) < snapTol) {
            dx = sib.x + sib.w / 2 - orig.w / 2 - orig.x;
            vGuide = sib.x + sib.w / 2;
          }
          if (Math.abs(ny - sib.y) < snapTol) { dy = sib.y - orig.y; hGuide = sib.y; }
          else if (Math.abs((ny + orig.h / 2) - (sib.y + sib.h / 2)) < snapTol) {
            dy = sib.y + sib.h / 2 - orig.h / 2 - orig.y;
            hGuide = sib.y + sib.h / 2;
          }
        }
      }

      setItems(prev => prev.map((it) => {
        if (!groupIds.includes(it.id)) return it;
        const gOrig = interaction.origMap?.[it.id] || it;
        return {
          ...it,
          x: Math.max(0, Math.min(1 - it.w, gOrig.x + dx)),
          y: Math.max(0, Math.min(1 - it.h, gOrig.y + dy))
        };
      }));
    } else if (interaction.mode === 'rotate_resize') {
      // Single corner handle: pull radially for Big/Small + drag around center to Rotate in place
      const groupIds = interaction.groupIds || [interaction.itemId];
      const cx = rect.left + (orig.x + orig.w / 2) * rect.width;
      const cy = rect.top + (orig.y + orig.h / 2) * rect.height;
      const curDx = e.clientX - cx;
      const curDy = e.clientY - cy;
      const curDist = Math.max(12, Math.hypot(curDx, curDy));
      const scaleRatio = curDist / Math.max(12, interaction.startDist);

      const curAngle = Math.atan2(curDy, curDx) * (180 / Math.PI);
      let angleDelta = curAngle - interaction.startAngle;
      while (angleDelta > 180) angleDelta -= 360;
      while (angleDelta < -180) angleDelta += 360;

      let rawDeg = ((Number(orig.rotation || 0) + angleDelta) % 360 + 360) % 360;
      if (!e.shiftKey) {
        for (const cardinal of [0, 90, 180, 270, 360]) {
          if (Math.abs(rawDeg - cardinal) <= 4) {
            rawDeg = cardinal % 360;
            break;
          }
        }
      }
      const snappedPrimaryRot = Math.round(rawDeg);
      const rotStepDelta = snappedPrimaryRot - (Number(orig.rotation) || 0);

      setItems(prev => prev.map((it) => {
        if (!groupIds.includes(it.id)) return it;
        const gOrig = interaction.origMap?.[it.id] || it;
        const gCenterX = gOrig.x + gOrig.w / 2;
        const gCenterY = gOrig.y + gOrig.h / 2;
        let nextW = Math.max(0.08, Math.min(0.96, gOrig.w * scaleRatio));
        let nextH = (nextW * pageAspect) / Math.max(0.15, gOrig.aspectRatio);
        if (nextH > 0.96) {
          nextH = 0.96;
          nextW = Math.max(0.08, (nextH * gOrig.aspectRatio) / pageAspect);
        }
        const nextX = Math.max(0, Math.min(1 - nextW, gCenterX - nextW / 2));
        const nextY = Math.max(0, Math.min(1 - nextH, gCenterY - nextH / 2));
        const nextRot = (((Number(gOrig.rotation) || 0) + rotStepDelta) % 360 + 360) % 360;
        return {
          ...it,
          x: nextX,
          y: nextY,
          w: nextW,
          h: nextH,
          rotation: nextRot
        };
      }));
    } else {
      const groupIds = interaction.groupIds || [interaction.itemId];
      const targetScale = Math.max(0.08, orig.w + dx) / Math.max(0.05, orig.w);
      setItems(prev => prev.map((it) => {
        if (!groupIds.includes(it.id)) return it;
        const gOrig = interaction.origMap?.[it.id] || it;
        const nextW = Math.max(0.08, Math.min(1 - gOrig.x, gOrig.w * targetScale));
        const nextH = (nextW * pageAspect) / Math.max(0.15, gOrig.aspectRatio);
        if (gOrig.y + nextH > 1) {
          const clampedH = 1 - gOrig.y;
          const clampedW = (clampedH * gOrig.aspectRatio) / pageAspect;
          return { ...it, w: Math.max(0.08, clampedW), h: clampedH };
        }
        return { ...it, w: nextW, h: nextH };
      }));
    }

    setGuides({ v: vGuide, h: hGuide });
  };

  const handlePointerUpSheet = () => {
    if (interaction && interaction.mode === 'drag' && !hasMovedRef.current) {
      // Plain click (no drag) on one image unselects all others and selects ONLY clicked image
      setSelectedIds([interaction.itemId]);
      setUndoStack(prev => prev.slice(0, -1));
    }
    hasMovedRef.current = false;
    setInteraction(null);
    setGuides({ v: null, h: null });
  };

  const nudgeSelected = (dxMm, dyMm) => {
    if (!selectedItem) return;
    const dx = dxMm / pageMmW;
    const dy = dyMm / pageMmH;
    updateSelected(it => ({
      ...it,
      x: Math.max(0, Math.min(1 - it.w, it.x + dx)),
      y: Math.max(0, Math.min(1 - it.h, it.y + dy))
    }));
  };

  const setSelectedWidthPercent = (pct) => {
    if (activeTargetIds.length === 0) return;
    const targetW = Math.max(0.08, Math.min(0.98, pct / 100));
    updateSelected(it => {
      let targetH = (targetW * pageAspect) / Math.max(0.15, it.aspectRatio);
      let finalW = targetW;
      if (targetH > 0.96) {
        targetH = 0.96;
        finalW = (targetH * it.aspectRatio) / pageAspect;
      }
      return {
        ...it,
        w: finalW,
        h: targetH,
        x: Math.max(0, Math.min(1 - finalW, it.x)),
        y: Math.max(0, Math.min(1 - targetH, it.y))
      };
    });
  };

  const snapSelectedToMmWidth = (mmWidth) => {
    if (activeTargetIds.length === 0) return;
    updateSelected(it => {
      const wFrac = Math.min(0.94, mmWidth / pageMmW);
      const hFrac = Math.min(0.94, (mmWidth / Math.max(0.2, it.aspectRatio)) / pageMmH);
      return {
        ...it,
        w: wFrac,
        h: hFrac,
        x: Math.max(0, Math.min(1 - wFrac, it.x)),
        y: Math.max(0, Math.min(1 - hFrac, it.y))
      };
    });
  };

  const alignSelected = (axis, pos) => {
    if (!selectedItem) return;
    updateSelected(it => {
      if (axis === 'x') {
        const nx = pos === 'left' ? 0.04 : pos === 'right' ? 0.96 - it.w : (1 - it.w) / 2;
        return { ...it, x: Math.max(0, Math.min(1 - it.w, nx)) };
      }
      const ny = pos === 'top' ? 0.04 : pos === 'bottom' ? 0.96 - it.h : (1 - it.h) / 2;
      return { ...it, y: Math.max(0, Math.min(1 - it.h, ny)) };
    });
  };

  const moveSelectedToPage = (targetPage) => {
    if (!selectedItem) return;
    updateSelected(it => ({
      ...it,
      pageIndex: targetPage,
      x: Math.max(0.04, (1 - it.w) / 2),
      y: it.y > 0.7 ? 0.08 : it.y
    }));
    setActivePage(targetPage);
  };

  // Swap Page 1 <-> Page 2 (or move First <-> Last)
  const swapPageOrder = () => {
    if (items.length < 2) return;
    pushUndo();
    const maxP = Math.max(...items.map(it => Number(it.pageIndex) || 1));
    if (maxP <= 1) {
      // If all on Page 1, reverse order / positions cleanly
      setItems(prev => {
        const reversed = [...prev].reverse();
        return reversed.map((it, idx) => ({ ...it, pageIndex: idx + 1 }));
      });
      setActivePage(1);
      return;
    }
    setItems(prev => prev.map(it => {
      const p = Number(it.pageIndex) || 1;
      const nextP = maxP + 1 - p; // reverses 1<->maxP, 2<->maxP-1
      return { ...it, pageIndex: nextP };
    }));
    setActivePage(1);
  };

  const applyRequirementPreset = (preset) => {
    if (items.length === 0) return;
    pushUndo();

    if (preset === 'separate_pages' && items.length >= 2) {
      const idW = Math.min(0.46, ID_CARD_MM.width / pageMmW);
      setItems(prev => prev.map((it, idx) => {
        const h = (idW * pageAspect) / Math.max(0.2, it.aspectRatio);
        return {
          ...it,
          pageIndex: idx + 1,
          x: (1 - idW) / 2,
          y: 0.08,
          w: idW,
          h: Math.min(0.88, h)
        };
      }));
      setActivePage(1);
      return;
    }

    if (preset === 'up_down' && items.length >= 2) {
      const idW = Math.min(0.55, ID_CARD_MM.width / pageMmW);
      const gapY = 12 / pageMmH;
      const h1 = (idW * pageAspect) / Math.max(0.2, items[0].aspectRatio);
      setItems(prev => prev.map((it, idx) => {
        const h = (idW * pageAspect) / Math.max(0.2, it.aspectRatio);
        return {
          ...it,
          pageIndex: 1,
          x: (1 - idW) / 2,
          y: idx === 0 ? 0.06 : Math.min(0.95 - h, 0.06 + h1 + gapY),
          w: idW,
          h: Math.min(0.44, h)
        };
      }));
      setActivePage(1);
      return;
    }

    if ((preset === 'side_top' || preset === 'side_center') && items.length >= 2) {
      const idW = Math.min(0.44, ID_CARD_MM.width / pageMmW);
      const gapX = 10 / pageMmW;
      const h1 = (idW * pageAspect) / Math.max(0.2, items[0].aspectRatio);
      const h2 = (idW * pageAspect) / Math.max(0.2, items[1].aspectRatio);
      const totalW = idW * 2 + gapX;
      const sx = (1 - totalW) / 2;
      const sy = preset === 'side_top' ? 0.06 : Math.max(0.04, (1 - Math.max(h1, h2)) / 2);

      setItems(prev => prev.map((it, idx) => {
        const h = (idW * pageAspect) / Math.max(0.2, it.aspectRatio);
        if (idx === 0) return { ...it, pageIndex: 1, x: sx, y: sy, w: idW, h };
        if (idx === 1) return { ...it, pageIndex: 1, x: sx + idW + gapX, y: sy, w: idW, h };
        return { ...it, pageIndex: 1 };
      }));
      setActivePage(1);
    }
  };

  const handleApplyCropResult = async (result) => {
    if (!cropItem) return;
    pushUndo();

    const targetIds = result.applyScope === 'all'
      ? items.map(it => it.id)
      : result.applyScope === 'selected' && activeTargetIds.length > 0
        ? (activeTargetIds.includes(cropItem.id) ? activeTargetIds : [...activeTargetIds, cropItem.id])
        : [cropItem.id];

    const rotationSteps = result.rotationSteps || 0;
    const resultMap = {
      [cropItem.id]: {
        rawUrl: result.rawUrl,
        croppedUrl: result.croppedUrl,
        corners: result.corners,
        filter: result.filter,
        brightness: result.brightness,
        contrast: result.contrast,
        aspectRatio: result.aspectRatio,
        naturalWidth: result.naturalWidth || cropItem.naturalWidth,
        naturalHeight: result.naturalHeight || cropItem.naturalHeight
      }
    };

    for (const tid of targetIds) {
      if (tid === cropItem.id) continue;
      const target = items.find(it => it.id === tid);
      if (!target) continue;

      // Fast reuse when same source image and no extra rotation
      if (rotationSteps === 0 && target.rawUrl === cropItem.rawUrl) {
        resultMap[tid] = { ...resultMap[cropItem.id] };
        continue;
      }

      let targetRaw = target.rawUrl || target.croppedUrl;
      for (let r = 0; r < rotationSteps; r++) {
        targetRaw = await rotateImage90(targetRaw);
      }

      let targetCorners;
      if (result.cropPresetMode === 'full') {
        targetCorners = FULL_CORNERS.map(c => ({ ...c }));
      } else if (result.cropPresetMode === 'auto') {
        targetCorners = await detectAutoEdges(targetRaw);
      } else {
        targetCorners = (result.corners || DEFAULT_CORNERS).map(c => ({ ...c }));
      }

      const rendered = await warpAndFilterDocument(targetRaw, targetCorners, {
        filter: result.filter,
        brightness: result.brightness,
        contrast: result.contrast,
        maxDim: 1800
      });

      resultMap[tid] = {
        rawUrl: targetRaw,
        croppedUrl: rendered.dataUrl,
        corners: targetCorners,
        filter: result.filter,
        brightness: result.brightness,
        contrast: result.contrast,
        aspectRatio: rendered.width / Math.max(1, rendered.height),
        naturalWidth: rendered.width,
        naturalHeight: rendered.height
      };
    }

    setItems(prev => prev.map(it => {
      const upd = resultMap[it.id];
      if (!upd) return it;
      const newAspect = upd.aspectRatio || it.aspectRatio;
      let nextW = it.w;
      let nextH = (nextW * pageAspect) / Math.max(0.15, newAspect);
      if (nextH > 0.95) {
        nextH = 0.95;
        nextW = Math.min(0.95, (nextH * newAspect) / pageAspect);
      }
      return {
        ...it,
        ...upd,
        w: nextW,
        h: nextH,
        x: Math.max(0, Math.min(1 - nextW, it.x)),
        y: Math.max(0, Math.min(1 - nextH, it.y))
      };
    }));
    setCropTargetId(null);
    flashNotice(
      targetIds.length > 1
        ? `Applied crop & filter to all ${targetIds.length} images`
        : 'Applied crop & filter to image'
    );
  };

  const handleRotateSelected = async () => {
    if (activeTargetIds.length === 0) return;
    pushUndo();
    const targetIds = [...activeTargetIds];
    const rotatedResults = {};

    for (const tid of targetIds) {
      const target = items.find(it => it.id === tid);
      if (!target) continue;
      const nextCropped = await rotateImage90(target.croppedUrl || target.rawUrl);
      const nextRaw = target.rawUrl ? await rotateImage90(target.rawUrl) : nextCropped;
      const rotatedCorners = (target.corners || DEFAULT_CORNERS).map(pt => ({
        x: 1 - pt.y,
        y: pt.x
      }));
      const reordered = [rotatedCorners[3], rotatedCorners[0], rotatedCorners[1], rotatedCorners[2]];
      rotatedResults[tid] = { nextCropped, nextRaw, reordered };
    }

    setItems(prev => prev.map(it => {
      const res = rotatedResults[it.id];
      if (!res) return it;
      const newAspect = 1 / Math.max(0.15, it.aspectRatio || 1);
      let newW = it.h / pageAspect;
      let newH = (newW * pageAspect) / newAspect;
      if (newW > 0.94) {
        newW = 0.94;
        newH = (newW * pageAspect) / newAspect;
      }
      if (newH > 0.94) {
        newH = 0.94;
        newW = (newH * newAspect) / pageAspect;
      }
      return {
        ...it,
        rawUrl: res.nextRaw,
        croppedUrl: res.nextCropped,
        corners: res.reordered,
        rotation: 0,
        aspectRatio: newAspect,
        naturalWidth: it.naturalHeight || 800,
        naturalHeight: it.naturalWidth || 1200,
        w: newW,
        h: newH,
        x: Math.max(0, Math.min(1 - newW, it.x)),
        y: Math.max(0, Math.min(1 - newH, it.y))
      };
    }));
  };

  const handleAppearanceChange = (nextFilter, nextBrightness, nextContrast) => {
    if (activeTargetIds.length === 0) return;
    const targetIds = [...activeTargetIds];
    const targets = items.filter(it => targetIds.includes(it.id));

    setItems(prev => prev.map(it => (
      targetIds.includes(it.id)
        ? { ...it, filter: nextFilter, brightness: nextBrightness, contrast: nextContrast }
        : it
    )));

    if (appearanceTimerRef.current) clearTimeout(appearanceTimerRef.current);
    appearanceTimerRef.current = setTimeout(async () => {
      setIsApplyingAppearance(true);
      try {
        const renderedMap = {};
        for (const t of targets) {
          const rawUrl = t.rawUrl || t.croppedUrl;
          const corners = t.corners || DEFAULT_CORNERS;
          const res = await warpAndFilterDocument(rawUrl, corners, {
            filter: nextFilter,
            brightness: nextBrightness,
            contrast: nextContrast,
            maxDim: 900
          });
          renderedMap[t.id] = res;
        }
        setItems(prev => prev.map(it => {
          const res = renderedMap[it.id];
          return res
            ? { ...it, croppedUrl: res.dataUrl, naturalWidth: res.width, naturalHeight: res.height }
            : it;
        }));
      } finally {
        setIsApplyingAppearance(false);
      }
    }, 60);
  };

  const handleApplyBestPrintPreset = () => {
    if (!selectedItem) return;
    const bestFilter = colorMode === 'bw' ? 'bw_scan' : 'magic_color';
    const bestBrightness = colorMode === 'bw' ? -4 : 0;
    const bestContrast = colorMode === 'bw' ? 16 : 12;
    handleAppearanceChange(bestFilter, bestBrightness, bestContrast);
  };

  const handleSaveSheet = async (andPrint = false) => {
    setIsExporting(true);
    try {
      const rendered = await composeMultiPageSheets({
        items,
        paperSize,
        orientation,
        colorMode,
        showCutGuides,
        dpi: 300
      });
      await onSave({
        printDataUrl: rendered.printDataUrl,
        previewDataUrl: rendered.previewDataUrl,
        pagePreviews: rendered.pagePreviews,
        pageCount: rendered.pageCount,
        isMultiPagePdf: rendered.isMultiPagePdf,
        paperSize,
        orientation,
        colorMode,
        copies,
        showCutGuides,
        items
      }, andPrint);
    } finally {
      setIsExporting(false);
    }
  };

  const hasOverlap = (() => {
    for (let i = 0; i < visibleItems.length; i++) {
      for (let j = i + 1; j < visibleItems.length; j++) {
        const a = visibleItems[i];
        const b = visibleItems[j];
        if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) {
          return true;
        }
      }
    }
    return false;
  })();

  const selWidthPct = selectedItem ? Math.round(selectedItem.w * 100) : 50;
  const selMmW = selectedItem ? (selectedItem.w * pageMmW).toFixed(1) : '0';
  const selMmH = selectedItem ? (selectedItem.h * pageMmH).toFixed(1) : '0';
  const selMmX = selectedItem ? (selectedItem.x * pageMmW).toFixed(0) : '0';
  const selMmY = selectedItem ? (selectedItem.y * pageMmH).toFixed(0) : '0';
  const selDpi = selectedItem && selectedItem.w > 0
    ? Math.round((selectedItem.naturalWidth || 1200) / ((selectedItem.w * pageMmW) / 25.4))
    : 300;

  const selRot = Math.round(Number(selectedItem?.rotation) || 0);
  const selBr = selectedItem?.brightness || 0;
  const selCt = selectedItem?.contrast || 0;
  const printSafetyMsg = selBr > 10
    ? { type: 'warn', text: `Brightness +${selBr} may erase light text/stamps. Safe range: -5 to +8.` }
    : selCt < -12
      ? { type: 'warn', text: `Low contrast (${selCt}) may look washed out when printed.` }
      : { type: 'ok', text: 'Optimal Print Quality — Text & stamps stay sharp' };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-none sm:rounded-2xl w-full sm:w-[96vw] max-w-5xl h-dvh sm:h-auto sm:max-h-[94vh] flex flex-col overflow-hidden shadow-2xl border-0 sm:border border-slate-200 mx-auto">
        {/* Header */}
        <div className="bg-[#1E293B] text-white px-3.5 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] text-amber-400 font-extrabold uppercase tracking-wider">
              Print Layout Studio • {paperSize} {orientation}
            </p>
            <h3 className="text-xs sm:text-sm font-bold truncate">{title}</h3>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {undoStack.length > 0 && (
              <button
                type="button"
                onClick={handleUndo}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1"
              >
                <Undo2 className="w-3.5 h-3.5" /> Undo
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Workspace: Pinned Top Canvas + Tabbed Controls on Mobile, 2-Column on Desktop */}
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 overflow-hidden">
          {/* Left / Top: Live Paper Canvas */}
          <div className="shrink-0 lg:shrink lg:col-span-6 bg-slate-200/80 p-2.5 sm:p-5 flex flex-col items-center justify-center border-b lg:border-b-0 lg:border-r border-slate-300">
            {/* Page Tabs + Swap Order */}
            <div className="w-full max-w-md flex flex-wrap items-center justify-between gap-1.5 mb-1.5 sm:mb-2.5">
              <div className="flex flex-wrap items-center gap-1">
                {pageNumbers.map(pNum => {
                  const countOnPage = items.filter(it => (it.pageIndex || 1) === pNum).length;
                  return (
                    <button
                      key={pNum}
                      type="button"
                      onClick={() => {
                        setActivePage(pNum);
                        const firstOnPage = items.find(it => (it.pageIndex || 1) === pNum);
                        if (firstOnPage) setSelectedIds([firstOnPage.id]);
                      }}
                      className={`px-2 sm:px-2.5 py-1 rounded-xl text-[11px] sm:text-xs font-extrabold border transition-all flex items-center gap-1 ${
                        activePage === pNum
                          ? 'bg-[#1E293B] text-white border-[#1E293B] shadow-xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <span>{pNum === 1 ? 'P1' : pNum === pageNumbers.length && pageNumbers.length > 1 ? `P${pNum} (Last)` : `P${pNum}`}</span>
                      <span className={`px-1.5 rounded-full text-[10px] ${
                        activePage === pNum ? 'bg-amber-500 text-slate-950' : 'bg-slate-200 text-slate-700'
                      }`}>
                        {countOnPage}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleDuplicateActivePage}
                  className="px-2 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-[10px] sm:text-[11px] font-extrabold text-amber-950 flex items-center gap-1"
                  title="Duplicate entire current page as a new page"
                >
                  <FilePlus2 className="w-3 h-3 text-amber-600" />
                  +Page
                </button>
                {items.length >= 2 && (
                  <button
                    type="button"
                    onClick={swapPageOrder}
                    className="px-2 py-1 rounded-xl bg-white hover:bg-amber-50 border border-slate-300 text-[10px] sm:text-[11px] font-bold text-slate-800 flex items-center gap-1"
                    title="Swap First and Last Page order"
                  >
                    <ArrowLeftRight className="w-3 h-3 text-amber-600" />
                    Swap
                  </button>
                )}
              </div>
            </div>

            {studioNotice && (
              <div className="mb-1.5 px-3 py-0.5 rounded-full bg-[#1E293B] text-amber-300 text-[10px] sm:text-[11px] font-bold shadow-sm">
                {studioNotice}
              </div>
            )}

            {isInitializing ? (
              <div className="h-44 sm:h-80 flex items-center justify-center gap-2 text-xs font-bold text-slate-600">
                <Loader2 className="w-5 h-5 animate-spin text-amber-600" />
                Loading Page Canvas...
              </div>
            ) : (
              <div
                ref={sheetRef}
                onPointerMove={handlePointerMoveSheet}
                onPointerUp={handlePointerUpSheet}
                onPointerCancel={handlePointerUpSheet}
                style={{
                  aspectRatio: `${pageMmW} / ${pageMmH}`,
                  backgroundImage:
                    'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)',
                  backgroundSize: '10% 10%'
                }}
                className={`relative bg-white shadow-xl border border-slate-300 rounded-xs overflow-hidden touch-none select-none ${
                  orientation === 'landscape'
                    ? 'w-[76vw] max-w-[340px] sm:w-full sm:max-w-[480px] h-auto'
                    : 'h-[31dvh] sm:h-[42dvh] lg:h-[58vh] max-h-[540px] w-auto max-w-full'
                }`}
              >
                <div className="absolute inset-[1.5%] border border-dashed border-slate-200 pointer-events-none" />

                {guides.v !== null && (
                  <div
                    style={{ left: `${guides.v * 100}%` }}
                    className="absolute top-0 bottom-0 w-px border-l border-dashed border-rose-500 z-30 pointer-events-none"
                  />
                )}
                {guides.h !== null && (
                  <div
                    style={{ top: `${guides.h * 100}%` }}
                    className="absolute left-0 right-0 h-px border-t border-dashed border-rose-500 z-30 pointer-events-none"
                  />
                )}

                {visibleItems.length === 0 ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-slate-400 gap-1.5">
                    <Layers className="w-7 h-7 text-slate-300" />
                    <p className="text-xs font-bold">Page {activePage} is empty</p>
                    <p className="text-[11px]">
                      Select an image and move or paste it onto Page {activePage}
                    </p>
                  </div>
                ) : (
                  visibleItems.map((it) => {
                    const isSel = activeTargetIds.includes(it.id);
                    const isPrimary = it.id === selectedItem?.id;
                    const rot = Number(it.rotation) || 0;
                    return (
                      <div
                        key={it.id}
                        onPointerDown={(e) => handlePointerDownItem(e, it, 'drag')}
                        style={{
                          left: `${it.x * 100}%`,
                          top: `${it.y * 100}%`,
                          width: `${it.w * 100}%`,
                          height: `${it.h * 100}%`,
                          transform: rot ? `rotate(${rot}deg)` : undefined,
                          transformOrigin: 'center center'
                        }}
                        className={`absolute cursor-move transition-shadow ${
                          isSel
                            ? 'ring-2 ring-amber-500 shadow-lg z-20'
                            : 'ring-1 ring-slate-300/80 hover:ring-amber-400 z-10'
                        }`}
                      >
                        <img
                          src={it.croppedUrl}
                          alt={it.label}
                          draggable={false}
                          style={{
                            filter: colorMode === 'bw' ? 'grayscale(100%) contrast(112%)' : undefined
                          }}
                          className="w-full h-full object-fill pointer-events-none"
                        />

                        <span
                          className={`absolute -top-5 left-0 text-[9px] font-extrabold px-1.5 py-0.5 rounded shadow-xs pointer-events-none whitespace-nowrap ${
                            isSel ? 'bg-amber-500 text-slate-950' : 'bg-slate-800/80 text-white'
                          }`}
                        >
                          {it.label}{rot ? ` • ${rot}°` : ''}
                        </span>

                        {isPrimary && (
                          <>
                            {/* Top-Right Corner: All-in-One Rotate + Big/Small Resize at Same Place */}
                            <button
                              type="button"
                              onPointerDown={(e) => handlePointerDownItem(e, it, 'rotate_resize')}
                              title="Drag corner to Rotate & Resize together at same place"
                              aria-label="Rotate and resize from corner"
                              className="absolute -top-3.5 -right-3.5 w-8 h-8 sm:w-7 sm:h-7 rounded-full bg-[#1E293B] border-2 border-amber-400 text-amber-300 shadow-md cursor-grab active:cursor-grabbing flex items-center justify-center touch-none z-30"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>

                            {/* Bottom-Right Corner: Straight Big/Small Resize */}
                            <button
                              type="button"
                              onPointerDown={(e) => handlePointerDownItem(e, it, 'resize')}
                              title="Drag corner to resize straight (Big / Small)"
                              aria-label="Resize corner"
                              className="absolute -bottom-3.5 -right-3.5 w-8 h-8 sm:w-7 sm:h-7 rounded-full flex items-center justify-center touch-none cursor-nwse-resize z-30"
                            >
                              <span className="w-5 h-5 rounded-full bg-[#F59E0B] border-2 border-white shadow-md flex items-center justify-center">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />
                              </span>
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            <div className="mt-1.5 sm:mt-2.5 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              {selectedItem && (
                <div className="text-[10px] sm:text-[11px] font-semibold text-slate-700 bg-white px-2.5 py-0.5 sm:py-1 rounded-full border border-slate-300 shadow-2xs">
                  {selMmW}×{selMmH}mm • X:{selMmX}, Y:{selMmY}{selRot ? ` • ${selRot}°` : ''}
                </div>
              )}
              {selectedItem && (
                <div
                  className={`text-[10px] sm:text-[11px] font-bold px-2 py-0.5 sm:py-1 rounded-full border ${
                    selDpi >= 180
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  ~{selDpi} DPI
                </div>
              )}
              {hasOverlap && (
                <div className="text-[10px] sm:text-[11px] font-bold px-2 py-0.5 sm:py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> Overlap
                </div>
              )}
            </div>
          </div>

          {/* Mobile App Quick Tool Tab Switcher (Hidden on Desktop lg+) */}
          <div className="lg:hidden shrink-0 grid grid-cols-4 gap-1 bg-slate-100 border-b border-slate-200 px-2 py-1.5">
            {[
              { id: 'edit', label: 'Copy & Crop' },
              { id: 'size', label: 'Size & Rotate' },
              { id: 'color', label: 'Color' },
              { id: 'paper', label: 'Paper & Page' }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileTab(tab.id)}
                className={`py-2 px-1 rounded-xl text-[11px] font-extrabold transition-all ${
                  mobileTab === tab.id
                    ? 'bg-[#1E293B] text-amber-400 shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Right / Bottom: Calm, Uncluttered Controls (Tabbed on Mobile, All Visible on Desktop) */}
          <div className="lg:col-span-6 flex-1 min-h-0 p-3 sm:p-4 space-y-3 bg-white overflow-y-auto">
            {/* Section 1: Quick Multi-Image Presets */}
            {items.length >= 2 && (
              <div className={`${mobileTab === 'paper' ? 'block' : 'hidden'} lg:block bg-amber-50/70 border border-amber-200 rounded-2xl p-3 space-y-2`}>
                <span className="text-[11px] font-extrabold text-amber-950 uppercase flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  1-Tap Layout Style
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyRequirementPreset('side_top')}
                    className="py-2 px-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-200 text-[10px] font-extrabold text-slate-900 flex flex-col items-center gap-1 text-center"
                  >
                    <Columns className="w-3.5 h-3.5 text-amber-600" />
                    Side-by-Side (1 Pg)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyRequirementPreset('up_down')}
                    className="py-2 px-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-200 text-[10px] font-extrabold text-slate-900 flex flex-col items-center gap-1 text-center"
                  >
                    <Rows className="w-3.5 h-3.5 text-amber-600" />
                    Up &amp; Down (1 Pg)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyRequirementPreset('separate_pages')}
                    className="py-2 px-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-200 text-[10px] font-extrabold text-slate-900 flex flex-col items-center gap-1 text-center"
                  >
                    <Layers className="w-3.5 h-3.5 text-amber-600" />
                    Separate Pages
                  </button>
                </div>
              </div>
            )}

            {/* Paper, Orientation, Color & Copies */}
            <div className={`${mobileTab === 'paper' ? 'block' : 'hidden'} lg:block bg-slate-50 rounded-2xl border border-slate-200 p-3 space-y-2.5`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-600 uppercase">
                  1. Paper, Color &amp; Copies
                </span>
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-1.5 py-0.5">
                  <span className="text-[10px] font-bold text-slate-500 px-1">Copies</span>
                  <button
                    type="button"
                    onClick={() => setCopies(c => Math.max(1, c - 1))}
                    className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="w-5 text-center text-xs font-extrabold text-slate-900">{copies}</span>
                  <button
                    type="button"
                    onClick={() => setCopies(c => Math.min(100, c + 1))}
                    className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <select
                  value={paperSize}
                  onChange={(e) => handlePaperOrOrientationChange(e.target.value, orientation)}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                >
                  <option value="A4">A4</option>
                  <option value="A3">A3</option>
                  <option value="Legal">Legal</option>
                </select>
                <select
                  value={orientation}
                  onChange={(e) => handlePaperOrOrientationChange(paperSize, e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
                <select
                  value={colorMode}
                  onChange={(e) => setColorMode(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                >
                  <option value="color">Colour</option>
                  <option value="bw">B&amp;W</option>
                </select>
              </div>
            </div>

            {/* Section 2: Selected Image, Page Order & Copy/Crop (split visibility for mobile tabs) */}
            {selectedItem && (
              <div className={`${mobileTab === 'edit' || mobileTab === 'color' ? 'block' : 'hidden'} lg:block bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-3`}>
                <div className={`${mobileTab === 'edit' ? 'block' : 'hidden'} lg:block space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1 items-center">
                    <button
                      type="button"
                      onClick={handleSelectAllOnPage}
                      title="Select all images on this page (Ctrl+A)"
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border flex items-center gap-1 ${
                        visibleItems.length > 0 && visibleItems.every(v => activeTargetIds.includes(v.id)) && activeTargetIds.length >= visibleItems.length
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                      }`}
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      Select All (Ctrl+A)
                    </button>
                    {items.length > visibleItems.length && (
                      <button
                        type="button"
                        onClick={handleSelectAllPages}
                        title="Select every image across all pages"
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                          activeTargetIds.length === items.length
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        All Pages ({items.length})
                      </button>
                    )}
                    {items.map((it) => {
                      const sel = activeTargetIds.includes(it.id);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={(e) => {
                            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              setSelectedIds(prev => (
                                prev.includes(it.id)
                                  ? (prev.length > 1 ? prev.filter(id => id !== it.id) : prev)
                                  : [...prev, it.id]
                              ));
                            } else {
                              setSelectedIds([it.id]);
                              setActivePage(it.pageIndex || 1);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            sel
                              ? 'bg-[#1E293B] text-white border-[#1E293B]'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {it.label} (P{it.pageIndex || 1})
                        </button>
                      );
                    })}
                  </div>

                  {items.length >= 2 && (
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-500">Page:</span>
                      {pageNumbers.map(pNum => (
                        <button
                          key={pNum}
                          type="button"
                          onClick={() => moveSelectedToPage(pNum)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border ${
                            (selectedItem.pageIndex || 1) === pNum
                              ? 'bg-[#F59E0B] text-slate-950 border-amber-500'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {pNum === 1 ? '1st' : pNum === pageNumbers.length ? `${pNum} (Last)` : pNum}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {isMultiSelected && (
                  <div className="px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-bold flex items-center justify-between">
                    <span>✓ {activeTargetIds.length} images selected — Crop, Size, Filter, Brightness, Rotate &amp; Move apply to ALL</span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(selectedItem ? [selectedItem.id] : [])}
                      className="text-[10px] underline font-extrabold ml-2"
                    >
                      Select 1
                    </button>
                  </div>
                )}

                {/* Copy / Paste / Same-Page Duplicate / Delete Bar */}
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopySelected}
                    title="Copy selected image(s) (Ctrl+C)"
                    className="py-1.5 px-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-800 flex items-center justify-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-600" />
                    Copy{isMultiSelected ? ` (${activeTargetIds.length})` : ''}
                  </button>
                  <button
                    type="button"
                    disabled={clipboardItems.length === 0}
                    onClick={() => handlePasteToActivePage()}
                    title={`Paste copied image(s) onto Page ${activePage} (Ctrl+V)`}
                    className="py-1.5 px-2 rounded-lg bg-white hover:bg-amber-50 disabled:opacity-40 border border-slate-200 text-[11px] font-bold text-slate-800 flex items-center justify-center gap-1"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-amber-600" />
                    Paste P{activePage}
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicateSelectedOnSamePage}
                    title="Add duplicate copy on this same page"
                    className="py-1.5 px-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[11px] font-extrabold text-amber-900 flex items-center justify-center gap-1"
                  >
                    <CopyPlus className="w-3.5 h-3.5 text-amber-600" />
                    +1 Here
                  </button>
                  <button
                    type="button"
                    disabled={items.length <= activeTargetIds.length}
                    onClick={handleDeleteSelected}
                    title="Delete selected copy/copies (Del)"
                    className="py-1.5 px-2 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-35 border border-rose-200 text-[11px] font-bold text-rose-700 flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>

                {/* Crop & Rotate */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCropTargetId(selectedItem.id)}
                    className="py-2 px-3 rounded-xl bg-[#F59E0B] hover:bg-amber-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <Crop className="w-4 h-4" />
                    4-Dot Crop
                  </button>
                  <button
                    type="button"
                    onClick={handleRotateSelected}
                    className="py-2 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <RotateCw className="w-4 h-4" />
                    Rotate 90°
                  </button>
                </div>
                </div>

                {/* Color, Brightness & Print Quality Advisor */}
                <div className={`${mobileTab === 'color' ? 'block' : 'hidden'} lg:block lg:pt-2 lg:border-t border-slate-200 space-y-2`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-600 uppercase flex items-center gap-1">
                      2. Color &amp; Brightness
                      {isApplyingAppearance && <Loader2 className="w-3 h-3 animate-spin text-amber-600" />}
                    </span>
                    <button
                      type="button"
                      onClick={handleApplyBestPrintPreset}
                      className="text-[10px] font-extrabold px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3 h-3" /> Best Print Preset
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { id: 'original', label: 'Original' },
                      { id: 'magic_color', label: 'Magic' },
                      { id: 'bw_scan', label: 'B&W Scan' },
                      { id: 'grayscale_hd', label: 'Gray' }
                    ].map(f => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => handleAppearanceChange(f.id, selBr, selCt)}
                        className={`py-1.5 rounded-lg border text-[11px] font-bold ${
                          (selectedItem.filter || 'original') === f.id
                            ? 'bg-[#1E293B] text-white border-[#1E293B]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[10px] font-bold text-slate-600 mb-0.5">
                        <span>Brightness (Safe: -5..+8)</span>
                        <span>{selBr > 0 ? `+${selBr}` : selBr}</span>
                      </div>
                      <input
                        type="range"
                        min={-30}
                        max={30}
                        value={selBr}
                        onChange={(e) => handleAppearanceChange(selectedItem.filter || 'original', Number(e.target.value), selCt)}
                        className="w-full accent-amber-500"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-bold text-slate-600 mb-0.5">
                        <span>Contrast (Text Sharpness)</span>
                        <span>{selCt > 0 ? `+${selCt}` : selCt}</span>
                      </div>
                      <input
                        type="range"
                        min={-30}
                        max={35}
                        value={selCt}
                        onChange={(e) => handleAppearanceChange(selectedItem.filter || 'original', selBr, Number(e.target.value))}
                        className="w-full accent-amber-500"
                      />
                    </div>
                  </div>

                  <div
                    className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold flex items-center gap-1.5 border ${
                      printSafetyMsg.type === 'warn'
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    {printSafetyMsg.type === 'warn' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    <span>{printSafetyMsg.text}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Section 3: Size on Page, Free Rotation & Align */}
            {selectedItem && (
              <div className={`${mobileTab === 'size' ? 'block' : 'hidden'} lg:block bg-slate-50 rounded-2xl border border-slate-200 p-3 space-y-2.5`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-600 uppercase">
                    3. Size ({selWidthPct}%) &amp; Align
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => snapSelectedToMmWidth(85.6)}
                      className="text-[10px] font-extrabold px-2 py-1 rounded-lg bg-amber-100 text-amber-900 hover:bg-amber-200 flex items-center gap-1"
                    >
                      <CreditCard className="w-3 h-3" /> ID (85.6mm)
                    </button>
                    <button
                      type="button"
                      onClick={() => snapSelectedToMmWidth(35)}
                      className="text-[10px] font-extrabold px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                    >
                      Passport
                    </button>
                  </div>
                </div>

                <input
                  type="range"
                  min={12}
                  max={96}
                  value={selWidthPct}
                  onChange={(e) => setSelectedWidthPercent(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />

                <div className="grid grid-cols-4 gap-1.5">
                  {[25, 50, 75, 95].map(pct => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setSelectedWidthPercent(pct)}
                      className="py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-slate-200 text-[11px] font-bold text-slate-700"
                    >
                      {pct === 95 ? 'Full' : `${pct}%`}
                    </button>
                  ))}
                </div>

                {/* Free In-Place Angle Slider + 0° Reset (Syncs with Corner Rotate+Resize Handle) */}
                <div className="pt-1 border-t border-slate-200/80 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                    <span>Rotate in Place ({selRot}°) — or drag top-right ↻ corner</span>
                    {selRot !== 0 && (
                      <button
                        type="button"
                        onClick={() => updateSelected(it => ({ ...it, rotation: 0 }))}
                        className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-extrabold"
                      >
                        0° Reset
                      </button>
                    )}
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={359}
                    value={selRot}
                    onChange={(e) => {
                      const nextDeg = Number(e.target.value);
                      updateSelected(it => ({ ...it, rotation: nextDeg }), false);
                    }}
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="grid grid-cols-6 gap-1">
                  {[
                    { fn: () => alignSelected('x', 'left'), icon: AlignLeft, title: 'Align Left' },
                    { fn: () => alignSelected('x', 'center'), icon: AlignCenter, title: 'Align Center' },
                    { fn: () => alignSelected('x', 'right'), icon: AlignRight, title: 'Align Right' },
                    { fn: () => alignSelected('y', 'top'), icon: ArrowUp, title: 'Align Top' },
                    { fn: () => alignSelected('y', 'center'), icon: MoveVertical, title: 'Align Middle' },
                    { fn: () => alignSelected('y', 'bottom'), icon: ArrowDown, title: 'Align Bottom' }
                  ].map((btn, idx) => {
                    const Icon = btn.icon;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={btn.fn}
                        title={btn.title}
                        className="py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700"
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => nudgeSelected(-2, 0)}
                    className="py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[10px] font-bold flex items-center justify-center gap-0.5"
                  >
                    <ArrowLeft className="w-3 h-3" /> Left
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelected(0, -2)}
                    className="py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[10px] font-bold flex items-center justify-center gap-0.5"
                  >
                    <ArrowUp className="w-3 h-3" /> Up
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelected(0, 2)}
                    className="py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[10px] font-bold flex items-center justify-center gap-0.5"
                  >
                    <ArrowDown className="w-3 h-3" /> Down
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelected(2, 0)}
                    className="py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[10px] font-bold flex items-center justify-center gap-0.5"
                  >
                    Right <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 pt-0.5">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showCutGuides}
                      onChange={(e) => setShowCutGuides(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Cut marks
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smartSnap}
                      onChange={(e) => setSmartSnap(e.target.checked)}
                      className="accent-amber-500"
                    />
                    <Move className="w-3 h-3" /> Smart Snap
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="bg-white border-t border-slate-200 px-3 sm:px-4 py-2.5 sm:py-3 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isExporting || items.length === 0}
            onClick={() => handleSaveSheet(false)}
            className="px-4 py-2.5 rounded-xl bg-[#1E293B] hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5"
          >
            {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 text-amber-400" />}
            Save Layout
          </button>
          {showPrintButton && (
            <button
              type="button"
              disabled={isExporting || items.length === 0}
              onClick={() => handleSaveSheet(true)}
              className="px-5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-amber-500 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-4 h-4" />
              Save &amp; Prepare Print ({copies} {copies === 1 ? 'Copy' : 'Copies'})
            </button>
          )}
        </div>
      </div>

      {/* Live 4-Dot Crop Modal */}
      <LiveCropModal
        isOpen={Boolean(cropItem)}
        title={cropItem ? `Crop & Filter: ${cropItem.label}` : ''}
        initialUrl={cropItem?.rawUrl}
        initialCorners={cropItem?.corners}
        initialFilter={cropItem?.filter}
        initialBrightness={cropItem?.brightness}
        initialContrast={cropItem?.contrast}
        selectedCount={activeTargetIds.length}
        totalCount={items.length}
        onClose={() => setCropTargetId(null)}
        onApply={handleApplyCropResult}
      />
    </div>
  );
}
