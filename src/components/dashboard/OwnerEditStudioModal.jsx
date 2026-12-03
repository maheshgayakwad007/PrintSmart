import React from 'react';
import FreePageLayoutStudio from '../shared/FreePageLayoutStudio';
import { uploadLargeDataUrlIfNeeded } from '../../utils/api';

export default function OwnerEditStudioModal({
  order,
  onClose,
  onSaveEdited
}) {
  if (!order) return null;

  const imageFiles = (order.files || []).filter(f => !f.isPdf && (f.originalUrl || f.previewUrl));
  const fallbackImg = !order.preview_url?.toLowerCase().endsWith('.pdf')
    ? (order.print_asset_url || order.preview_url)
    : '';

  const sourceImages = imageFiles.length > 0
    ? imageFiles.map((f, idx) => ({
        id: f.id || `img-${idx}`,
        label: f.name?.startsWith('FRONT_')
          ? 'Front Side'
          : f.name?.startsWith('BACK_')
            ? 'Back Side'
            : (f.name || `Image ${idx + 1}`),
        url: f.originalUrl || f.previewUrl
      }))
    : (fallbackImg
      ? [{ id: 'main', label: order.file_name || 'Document Image', url: fallbackImg }]
      : []);

  const savedItems = Array.isArray(order.editMeta?.layoutItems) && order.editMeta.layoutItems.length > 0
    ? order.editMeta.layoutItems
    : null;

  return (
    <FreePageLayoutStudio
      key={order.id}
      sessionKey={order.id}
      isOpen={true}
      title={`${order.customer_name} • Token #${order.token}`}
      sourceImages={sourceImages}
      initialItems={savedItems}
      initialPaperSize={order.editMeta?.paperSize || order.paper_size || 'A4'}
      initialOrientation={order.editMeta?.orientation || 'portrait'}
      initialColorMode={order.editMeta?.colorMode || order.color_mode || 'color'}
      initialCopies={order.copies || 1}
      initialLayoutPreset={order.editMeta?.layoutPreset || 'side_by_side'}
      isIdMode={order.service_type === 'id_card'}
      showPrintButton={true}
      onClose={onClose}
      onSave={async (result, andPrint) => {
        const uploadedEdited = await uploadLargeDataUrlIfNeeded(result.printDataUrl, order.shop_id);
        await onSaveEdited(order, {
          editedDataUrl: uploadedEdited,
          previewDataUrl: result.previewDataUrl,
          paper_size: result.paperSize,
          color_mode: result.colorMode,
          copies: result.copies || order.copies || 1,
          pages_count: result.pageCount || 1,
          editMeta: {
            layoutPreset: order.editMeta?.layoutPreset || 'custom',
            isMultiPagePdf: Boolean(result.isMultiPagePdf),
            paperSize: result.paperSize,
            orientation: result.orientation,
            colorMode: result.colorMode,
            showCutGuides: result.showCutGuides,
            layoutItems: (result.items || []).map(({ croppedUrl: _omit, ...rest }) => rest)
          }
        }, andPrint);
      }}
    />
  );
}
