import { ZipArchive, encodeText } from "@/lib/archive";
import { downloadBlob } from "@/lib/enhancements";
const escape = (s: unknown) =>
  String(s ?? "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
export async function exportExcel(rows: Record<string, unknown>[], name: string) {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const values = [keys, ...rows.map((r) => keys.map((k) => r[k]))];
  const archive = new ZipArchive();
  await archive.add(
    "[Content_Types].xml",
    encodeText(
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
  );
  await archive.add(
    "_rels/.rels",
    encodeText(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
  );
  await archive.add(
    "xl/workbook.xml",
    encodeText(
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Audit report" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
  );
  await archive.add(
    "xl/_rels/workbook.xml.rels",
    encodeText(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
  );
  const col = (i: number) => {
    let text = "";
    for (let n = i + 1; n; n = Math.floor((n - 1) / 26))
      text = String.fromCharCode(65 + ((n - 1) % 26)) + text;
    return text;
  };
  const xml =
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>' +
    values
      .map(
        (row, i) =>
          '<row r="' +
          (i + 1) +
          '">' +
          row
            .map((v, j) =>
              typeof v === "number" && Number.isFinite(v)
                ? `<c r="${col(j)}${i + 1}"><v>${v}</v></c>`
                : `<c r="${col(j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${escape(typeof v === "object" && v !== null ? JSON.stringify(v) : v)}</t></is></c>`,
            )
            .join("") +
          "</row>",
      )
      .join("") +
    "</sheetData></worksheet>";
  await archive.add("xl/worksheets/sheet1.xml", encodeText(xml));
  const blob = await archive.finish();
  if (blob) downloadBlob(blob, name + ".xlsx");
}
