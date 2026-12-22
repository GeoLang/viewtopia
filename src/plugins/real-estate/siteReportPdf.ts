import { jsPDF } from 'jspdf';
import { DISC_COLOR, REPORT_MAP_MM, TRADE_AREA_COLOR } from './reportMap';
import type { ReportCell, ReportTable, SiteReport } from './siteReport';

type Rgb = [number, number, number];

const INK: Rgb = [31, 41, 55];
const MUTED: Rgb = [100, 110, 125];
const RULE: Rgb = [205, 211, 220];
const HEADER_FILL: Rgb = [234, 239, 245];
const STRIPE_FILL: Rgb = [248, 250, 252];
const WHITE: Rgb = [255, 255, 255];

const MARGIN_MM = 12;
const FOOTER_MM = 14;
const MM_PER_POINT = 25.4 / 72;
const LINE_SPACING = 1.25;
const CELL_PADDING_MM = 1.6;
const SECTION_GAP_MM = 8;
const TABLE_FONT_SIZE = 8.5;
const DETAIL_FONT_SIZE = 7;
const BODY_FONT_SIZE = 9.5;
const NAME_COLUMN_WIDTH_MM = 38;
const TEXT_COLUMN_WIDTH_MM = 30;
const LEGEND_COLUMNS = 2;

const lineHeight = (fontSize: number) => fontSize * MM_PER_POINT * LINE_SPACING;

class ReportPages {
  readonly doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  readonly width = this.doc.internal.pageSize.getWidth() - MARGIN_MM * 2;
  readonly bottom = this.doc.internal.pageSize.getHeight() - FOOTER_MM;
  y = MARGIN_MM;

  newPage(): void {
    this.doc.addPage();
    this.y = MARGIN_MM;
  }

  keepTogether(height: number): void {
    if (this.y + height > this.bottom) this.newPage();
  }

  style(fontSize: number, color: Rgb, bold = false): void {
    this.doc.setFont('helvetica', bold ? 'bold' : 'normal');
    this.doc.setFontSize(fontSize);
    this.doc.setTextColor(...color);
  }

  lines(value: string, width: number): string[] {
    return this.doc.splitTextToSize(value, width) as string[];
  }

  paragraph(value: string, fontSize: number, color: Rgb, bold = false): void {
    this.style(fontSize, color, bold);
    for (const line of this.lines(value, this.width)) {
      this.keepTogether(lineHeight(fontSize));
      this.style(fontSize, color, bold);
      this.doc.text(line, MARGIN_MM, this.y, { baseline: 'top' });
      this.y += lineHeight(fontSize);
    }
  }

  heading(value: string, spaceBelow: number): void {
    this.keepTogether(lineHeight(13) + spaceBelow);
    this.paragraph(value, 13, INK, true);
    this.y += 1.5;
  }
}

function longestWordWidth(pages: ReportPages, value: string): number {
  return Math.max(...value.split(/\s+/).map((word) => pages.doc.getTextWidth(word)));
}

function columnWidths(pages: ReportPages, table: ReportTable): number[] {
  return table.columns.map((column, index) => {
    pages.style(TABLE_FONT_SIZE, INK, true);
    const headerWidth = longestWordWidth(pages, column.header);
    const cells = table.rows.map((row) => row[index]);
    const cellWidth = Math.max(
      0,
      ...cells.map((cell) =>
        column.isNumber ? pages.doc.getTextWidth(cell.text) : longestWordWidth(pages, cell.text),
      ),
    );
    const least = Math.max(headerWidth, cellWidth) + CELL_PADDING_MM * 2;
    if (column.isNumber) return least;
    return Math.max(least, index < table.keyColumnCount ? NAME_COLUMN_WIDTH_MM : TEXT_COLUMN_WIDTH_MM);
  });
}

// a table too wide for the page goes on in a second block instead of losing columns
function columnBlocks(widths: number[], keyColumnCount: number, pageWidth: number): number[][] {
  const keys = widths.slice(0, keyColumnCount).map((_, index) => index);
  const total = (indexes: number[]) => indexes.reduce((sum, index) => sum + widths[index], 0);
  const blocks: number[][] = [];
  let block = [...keys];
  for (let index = keyColumnCount; index < widths.length; index++) {
    if (block.length > keyColumnCount && total([...block, index]) > pageWidth) {
      blocks.push(block);
      block = [...keys];
    }
    block.push(index);
  }
  return [...blocks, block];
}

function drawTableBlock(pages: ReportPages, table: ReportTable, indexes: number[], leastWidths: number[]): void {
  const { doc } = pages;
  const spare = pages.width - indexes.reduce((sum, index) => sum + leastWidths[index], 0);
  // the wording columns take the room that is left, or every column when there is none
  const growing = indexes.some((index) => !table.columns[index].isNumber && index >= table.keyColumnCount)
    ? indexes.filter((index) => !table.columns[index].isNumber && index >= table.keyColumnCount)
    : indexes.filter((index) => index > 0);
  const widths = indexes.map((index) =>
    growing.includes(index) ? leastWidths[index] + spare / growing.length : leastWidths[index],
  );
  const lefts = widths.map((_, position) =>
    widths.slice(0, position).reduce((sum, width) => sum + width, MARGIN_MM),
  );

  const rowLines = (row: ReportCell[], bold: boolean) => {
    pages.style(TABLE_FONT_SIZE, INK, bold);
    return indexes.map((index, position) =>
      pages.lines(row[index].text, widths[position] - CELL_PADDING_MM * 2),
    );
  };
  const rowHeight = (row: ReportCell[], lines: string[][]) =>
    Math.max(
      ...lines.map(
        (cellLines, position) =>
          cellLines.length * lineHeight(TABLE_FONT_SIZE) +
          (row[indexes[position]].detail ? lineHeight(DETAIL_FONT_SIZE) : 0),
      ),
    ) +
    CELL_PADDING_MM * 2;

  const drawRule = () => {
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_MM, pages.y, MARGIN_MM + pages.width, pages.y);
  };

  const drawRow = (row: ReportCell[], lines: string[][], height: number, fill: Rgb, bold: boolean) => {
    doc.setFillColor(...fill);
    doc.rect(MARGIN_MM, pages.y, pages.width, height, 'F');
    drawRule();
    indexes.forEach((index, position) => {
      const isNumber = table.columns[index].isNumber;
      const x = isNumber
        ? lefts[position] + widths[position] - CELL_PADDING_MM
        : lefts[position] + CELL_PADDING_MM;
      const align = isNumber ? 'right' : 'left';
      let y = pages.y + CELL_PADDING_MM;
      pages.style(TABLE_FONT_SIZE, INK, bold);
      for (const line of lines[position]) {
        doc.text(line, x, y, { baseline: 'top', align });
        y += lineHeight(TABLE_FONT_SIZE);
      }
      const { detail } = row[index];
      if (!detail) return;
      pages.style(DETAIL_FONT_SIZE, MUTED);
      doc.text(detail, x, y, { baseline: 'top', align });
    });
    pages.y += height;
    drawRule();
  };

  const header = table.columns.map((column) => ({ text: column.header }));
  const headerLines = rowLines(header, true);
  const headerHeight = rowHeight(header, headerLines);
  const drawHeader = () => drawRow(header, headerLines, headerHeight, HEADER_FILL, true);

  drawHeader();
  table.rows.forEach((row, rowIndex) => {
    const lines = rowLines(row, false);
    const height = rowHeight(row, lines);
    if (pages.y + height > pages.bottom) {
      pages.newPage();
      drawHeader();
    }
    drawRow(row, lines, height, rowIndex % 2 === 0 ? WHITE : STRIPE_FILL, false);
  });
}

function drawTable(pages: ReportPages, table: ReportTable, introduction = ''): void {
  pages.heading(table.title, 30);
  if (introduction) {
    pages.paragraph(introduction, BODY_FONT_SIZE, INK);
    pages.y += 2;
  }
  if (table.note) {
    pages.paragraph(table.note, BODY_FONT_SIZE, MUTED);
    pages.y += 2;
  }
  const widths = columnWidths(pages, table);
  columnBlocks(widths, table.keyColumnCount, pages.width).forEach((indexes, block) => {
    if (block > 0) {
      pages.y += 4;
      pages.keepTogether(30);
    }
    drawTableBlock(pages, table, indexes, widths);
  });
  pages.y += SECTION_GAP_MM;
}

function drawList(pages: ReportPages, title: string, items: string[]): void {
  pages.heading(title, 12);
  for (const item of items) {
    pages.style(BODY_FONT_SIZE, INK);
    const lines = pages.lines(item, pages.width - 6);
    pages.keepTogether(lines.length * lineHeight(BODY_FONT_SIZE));
    pages.style(BODY_FONT_SIZE, INK);
    pages.doc.text('•', MARGIN_MM, pages.y, { baseline: 'top' });
    for (const line of lines) {
      pages.doc.text(line, MARGIN_MM + 4, pages.y, { baseline: 'top' });
      pages.y += lineHeight(BODY_FONT_SIZE);
    }
    pages.y += 1;
  }
  pages.y += SECTION_GAP_MM;
}

function drawLegend(pages: ReportPages, report: SiteReport): void {
  const { doc } = pages;
  const rowHeight = 5.6;
  const discRadius = 2.1;
  const columnWidth = pages.width / LEGEND_COLUMNS;

  const drawDisc = (label: string, x: number, y: number) => {
    doc.setFillColor(DISC_COLOR);
    doc.circle(x + discRadius, y, discRadius, 'F');
    pages.style(7, WHITE, true);
    doc.text(label, x + discRadius, y, { align: 'center', baseline: 'middle' });
  };

  const keyY = pages.y + rowHeight / 2;
  drawDisc('1', MARGIN_MM, keyY);
  pages.style(TABLE_FONT_SIZE, INK);
  doc.text('Candidate site, numbered by rank', MARGIN_MM + 6, keyY, { baseline: 'middle' });
  if (report.tradeAreaLabel) {
    const x = MARGIN_MM + columnWidth;
    doc.setFillColor(TRADE_AREA_COLOR);
    doc.setDrawColor(TRADE_AREA_COLOR);
    doc.setGState(doc.GState({ opacity: 0.2 }));
    doc.rect(x, keyY - 1.8, 6, 3.6, 'F');
    doc.setGState(doc.GState({ opacity: 1 }));
    doc.setLineWidth(0.4);
    doc.rect(x, keyY - 1.8, 6, 3.6, 'S');
    doc.text(`${report.tradeAreaLabel}, darker where areas overlap`, x + 8, keyY, { baseline: 'middle' });
  }
  pages.y += rowHeight + 2;

  const rowCount = Math.ceil(report.sites.length / LEGEND_COLUMNS);
  for (let row = 0; row < rowCount; row++) {
    pages.keepTogether(rowHeight);
    for (let column = 0; column < LEGEND_COLUMNS; column++) {
      const site = report.sites[column * rowCount + row];
      if (!site) continue;
      const x = MARGIN_MM + column * columnWidth;
      const y = pages.y + rowHeight / 2;
      drawDisc(String(site.rank), x, y);
      pages.style(TABLE_FONT_SIZE, INK);
      const [name] = pages.lines(site.name, columnWidth - 24);
      doc.text(name, x + 6, y, { baseline: 'middle' });
      pages.style(TABLE_FONT_SIZE, INK, true);
      doc.text(site.total, x + columnWidth - 8, y, { align: 'right', baseline: 'middle' });
    }
    pages.y += rowHeight;
  }
  pages.y += SECTION_GAP_MM;
}

function drawFooters(pages: ReportPages, report: SiteReport): void {
  const { doc } = pages;
  const count = doc.getNumberOfPages();
  const y = pages.bottom + 6;
  for (let page = 1; page <= count; page++) {
    doc.setPage(page);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_MM, y - 3, MARGIN_MM + pages.width, y - 3);
    pages.style(7.5, MUTED);
    const [title] = pages.lines(report.title, pages.width - 60);
    doc.text(title, MARGIN_MM, y, { baseline: 'top' });
    doc.text(`${report.createdOn}   Page ${page} of ${count}`, MARGIN_MM + pages.width, y, {
      align: 'right',
      baseline: 'top',
    });
  }
}

export function siteReportPdf(report: SiteReport, mapImage: string): jsPDF {
  const pages = new ReportPages();
  const { doc } = pages;

  doc.setFillColor(DISC_COLOR);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 4, 'F');
  pages.paragraph(report.title, 20, INK, true);
  pages.y += 1;
  if (report.clientName) pages.paragraph(`Prepared for ${report.clientName}`, 11, INK);
  pages.paragraph(report.createdOn, BODY_FONT_SIZE, MUTED);
  pages.y += 3;
  pages.paragraph(report.summary, 10.5, INK);
  pages.y += 4;

  doc.addImage(mapImage, 'JPEG', MARGIN_MM, pages.y, REPORT_MAP_MM.width, REPORT_MAP_MM.height);
  doc.setDrawColor(...RULE);
  doc.setLineWidth(0.2);
  doc.rect(MARGIN_MM, pages.y, REPORT_MAP_MM.width, REPORT_MAP_MM.height, 'S');
  pages.y += REPORT_MAP_MM.height + 3;
  drawLegend(pages, report);

  pages.newPage();
  drawTable(pages, report.ranking);
  if (report.siteNotes.length > 0) drawList(pages, 'Sites merged or left out', report.siteNotes);
  if (report.tradeAreas) drawTable(pages, report.tradeAreas);
  if (report.comps) drawTable(pages, report.comps);
  drawTable(pages, report.measures, report.scoreText);
  drawTable(pages, report.sources);
  drawList(pages, 'Limits', report.limits);
  drawFooters(pages, report);
  return doc;
}
