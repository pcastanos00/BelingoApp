// Shared A4 geometry so the on-screen preview, browser printing and the PDF are identical.
export const PAGE = { w: 210, h: 297, mx: 12, mt: 12, mb: 14 };

export const LAYOUTS = {
  2: { label: 'Grandes', hint: 'Números enormes, ideales para mayores', cardH: 112, header: 11, num: 12.5, title: 6.4, meta: 3.2 },
  4: { label: 'Normales', hint: 'El tamaño clásico del bingo', cardH: 60, header: 8.5, num: 9, title: 5.2, meta: 2.8 },
  6: { label: 'Ahorro', hint: 'Seis por hoja para gastar menos papel', cardH: 40.5, header: 6.6, num: 6.4, title: 4, meta: 2.3 },
};

/** Card rectangles (mm) for one A4 sheet. */
export function sheetSlots(perPage) {
  const L = LAYOUTS[perPage];
  const usable = PAGE.h - PAGE.mt - PAGE.mb;
  const slotH = usable / perPage;
  const cardW = PAGE.w - PAGE.mx * 2;
  const cardH = Math.min(L.cardH, slotH - 8);
  return Array.from({ length: perPage }, (_, i) => {
    const top = PAGE.mt + i * slotH;
    return { slotTop: top, slotH, x: PAGE.mx, y: top + (slotH - cardH) / 2, w: cardW, h: cardH };
  });
}

export function paginate(cards, perPage) {
  const pages = [];
  for (let i = 0; i < cards.length; i += perPage) pages.push(cards.slice(i, i + perPage));
  return pages;
}

export function seriesLabel(card) {
  return card.series ? `Serie ${card.series} · ${card.seriesIndex}/6` : '';
}

/** Generates and downloads a vector A4 PDF of the cards. */
export async function downloadPdf(cards, { perPage, title, cutLines }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const L = LAYOUTS[perPage];
  const slots = sheetSlots(perPage);
  const pages = paginate(cards, perPage);
  const pt = (mm) => mm * 2.8346;
  doc.setProperties({ title: `${title} · ${cards.length} cartones`, creator: 'Belingo' });

  pages.forEach((page, p) => {
    if (p) doc.addPage();
    if (cutLines) {
      doc.setDrawColor(150);
      doc.setLineWidth(0.2);
      doc.setLineDashPattern([2, 1.6], 0);
      for (let i = 1; i < perPage; i++) {
        const y = slots[i].slotTop;
        doc.line(4, y, PAGE.w - 4, y);
      }
      doc.setLineDashPattern([], 0);
    }
    page.forEach((card, i) => drawCard(doc, card, slots[i], L, title, pt));
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(140);
    doc.text(`Hoja ${p + 1} de ${pages.length}  ·  ${cards.length} cartones`, PAGE.w / 2, PAGE.h - 6, { align: 'center' });
  });
  doc.save(`cartones-belingo-${cards.length}.pdf`);
}

function drawCard(doc, card, r, L, title, pt) {
  const cellW = r.w / 9;
  const cellH = (r.h - L.header) / 3;
  const gy = r.y + L.header;
  doc.setTextColor(17, 22, 32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(pt(L.title));
  doc.text(title, r.x + 3, r.y + L.header * 0.68);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(pt(L.meta));
  doc.setTextColor(90);
  const series = seriesLabel(card);
  if (series) doc.text(series, r.x + r.w / 2, r.y + L.header * 0.66, { align: 'center' });
  doc.setTextColor(17, 22, 32);
  doc.setFont('helvetica', 'bold');
  doc.text(`Nº ${card.id}`, r.x + r.w - 3, r.y + L.header * 0.66, { align: 'right' });

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 9; col++) {
      const n = card.grid[row][col];
      const x = r.x + col * cellW;
      const y = gy + row * cellH;
      if (n == null) {
        doc.setFillColor(238, 240, 243);
        doc.rect(x, y, cellW, cellH, 'F');
        continue;
      }
      doc.setFontSize(pt(L.num));
      const text = String(n);
      const cy = y + cellH / 2 + L.num * 0.36;
      doc.text(text, x + cellW / 2, cy, { align: 'center' });
      if (n === 6 || n === 9) {
        const tw = doc.getTextWidth(text);
        doc.setLineWidth(L.num * 0.07);
        doc.line(x + cellW / 2 - tw / 2, cy + L.num * 0.14, x + cellW / 2 + tw / 2, cy + L.num * 0.14);
      }
    }
  }
  doc.setDrawColor(190, 196, 204);
  doc.setLineWidth(0.25);
  for (let c = 1; c < 9; c++) doc.line(r.x + c * cellW, gy, r.x + c * cellW, r.y + r.h);
  for (let row = 1; row < 3; row++) doc.line(r.x, gy + row * cellH, r.x + r.w, gy + row * cellH);
  doc.setDrawColor(27, 35, 48);
  doc.setLineWidth(0.5);
  doc.line(r.x, gy, r.x + r.w, gy);
  doc.roundedRect(r.x, r.y, r.w, r.h, 1.6, 1.6, 'S');
}
