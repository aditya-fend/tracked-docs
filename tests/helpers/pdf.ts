import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export async function makePdf(pageCount: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    const page = doc.addPage([420, 594]);
    page.drawText(`Tracked Docs test PDF — page ${pageNumber}`, {
      x: 40,
      y: 540,
      size: 16,
      font,
      color: rgb(0.1, 0.1, 0.1),
    });
  }
  return Buffer.from(await doc.save());
}
