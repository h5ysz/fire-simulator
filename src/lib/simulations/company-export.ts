// Company-approved results workbook (Microsoft Forms-style export).
// Column order is intentionally fixed so the file can be uploaded to the
// company's official system without rearranging it:
// ID, times, email/name/total/feedback/grade-posted, identity questions,
// then answer/feedback/points for every knowledge question.

export type CompanyCell = string | number | Date | null;

export interface CompanyExportQuestion {
  id: string;
  header: string;
  answer: string | null;
  points: number | null;
}

export interface CompanyExportAttempt {
  startedAt: Date | null;
  submittedAt: Date | null;
  email: string | null;
  totalPoints: number | null;
  traineeName: string | null;
  nationalId: string | null;
  companyName: string | null;
  city: string | null;
  questions: CompanyExportQuestion[];
}

const NBSP = "\u00a0";

export const COMPANY_IDENTITY_HEADERS = [
  "ID",
  "Start time",
  "Completion time",
  "Email",
  "Name",
  "Total points",
  "Quiz feedback",
  "Grade posted time",
  `Name${NBSP}اسم`,
  `Points - Name${NBSP}اسم`,
  `Feedback - Name${NBSP}اسم`,
  `National ID or Iqama${NBSP} رقم الهوية${NBSP}`,
  `Points - National ID or Iqama${NBSP} رقم الهوية${NBSP}`,
  `Feedback - National ID or Iqama${NBSP} رقم الهوية${NBSP}`,
  `Company Name${NBSP}اسم الشركة`,
  `Points - Company Name${NBSP}اسم الشركة`,
  `Feedback - Company Name${NBSP}اسم الشركة`,
  `City المدينة${NBSP}`,
  `Points - City المدينة${NBSP}`,
  `Feedback - City المدينة${NBSP}`,
] as const;

interface StoredQuestion {
  id?: unknown;
  textEn?: unknown;
  textAr?: unknown;
  options?: Array<{ id?: unknown; en?: unknown; ar?: unknown }>;
}
interface StoredDetail {
  id?: unknown;
  selectedId?: unknown;
  earnedPoints?: unknown;
}

/** Extracts answered knowledge questions from a finalized attempt JSON. */
export function companyQuestionsFromAnswers(answers: string | null | undefined): CompanyExportQuestion[] {
  if (!answers) return [];
  try {
    const parsed = JSON.parse(answers) as {
      sim3dQuestions?: { bank?: StoredQuestion[]; detail?: StoredDetail[] };
    };
    const bank = Array.isArray(parsed.sim3dQuestions?.bank) ? parsed.sim3dQuestions.bank : [];
    const detail = new Map(
      (Array.isArray(parsed.sim3dQuestions?.detail) ? parsed.sim3dQuestions.detail : []).map((row) => [String(row.id), row]),
    );
    return bank.flatMap((question) => {
      const id = typeof question.id === "string" ? question.id : "";
      if (!id) return [];
      const textEn = typeof question.textEn === "string" ? question.textEn.trim() : "";
      const textAr = typeof question.textAr === "string" ? question.textAr.trim() : "";
      const header = [textEn, textAr].filter(Boolean).join("\n") || id;
      const row = detail.get(id);
      const selected = Array.isArray(question.options)
        ? question.options.find((option) => option.id === row?.selectedId)
        : undefined;
      const answer = selected
        ? [selected.en, selected.ar].filter((value): value is string => typeof value === "string" && Boolean(value.trim())).join(" / ") || null
        : null;
      return [{
        id,
        header,
        answer,
        points: typeof row?.earnedPoints === "number" && Number.isFinite(row.earnedPoints) ? row.earnedPoints : null,
      }];
    });
  } catch {
    return [];
  }
}

export function buildCompanyExportRows(attempts: CompanyExportAttempt[]): CompanyCell[][] {
  const questionOrder: Array<{ id: string; header: string }> = [];
  const seen = new Set<string>();
  for (const attempt of attempts) {
    for (const question of attempt.questions) {
      if (seen.has(question.id)) continue;
      seen.add(question.id);
      questionOrder.push({ id: question.id, header: question.header });
    }
  }

  const header: CompanyCell[] = [...COMPANY_IDENTITY_HEADERS];
  for (const question of questionOrder) {
    header.push(question.header, `Feedback - ${question.header}`, `Points - ${question.header}`);
  }

  const rows = attempts.map((attempt, index) => {
    const byId = new Map(attempt.questions.map((question) => [question.id, question]));
    const row: CompanyCell[] = [
      index + 1,
      attempt.startedAt,
      attempt.submittedAt,
      attempt.email?.trim() || "anonymous",
      null, // Forms leaves Name blank for anonymous responses.
      attempt.totalPoints,
      null, // Quiz feedback
      null, // Grade posted time
      attempt.traineeName,
      null,
      null,
      attempt.nationalId,
      null,
      null,
      attempt.companyName,
      null,
      null,
      attempt.city,
      null,
      null,
    ];
    for (const question of questionOrder) {
      const answered = byId.get(question.id);
      row.push(answered?.answer ?? null, null, answered?.points ?? null);
    }
    return row;
  });
  return [header, ...rows];
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

function excelDate(date: Date): number {
  // Excel serials are naive local time: render Asia/Riyadh wall time
  // (UTC+3, no DST) so the company system shows the real course time,
  // not UTC three hours earlier.
  return (date.getTime() + 3 * 60 * 60 * 1000) / 86_400_000 + 25_569;
}

export function companySheetXml(rows: CompanyCell[][]): string {
  const width = Math.max(1, ...rows.map((row) => row.length));
  const body = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      if (value == null || value === "") return "";
      const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
      if (value instanceof Date) {
        // Style 1 is the template's m/d/yy h:mm:ss date format.
        return `<c r="${ref}" s="1"><v>${excelDate(value)}</v></c>`;
      }
      if (typeof value === "number") return `<c r="${ref}"><v>${value}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${columnName(width - 1)}${Math.max(1, rows.length)}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="20" customWidth="1"/></cols><sheetData>${body}</sheetData></worksheet>`;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Minimal stored-entry ZIP writer; enough for a valid .xlsx package. */
function zipStore(files: Array<{ name: string; data: Buffer }>): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const crc = crc32(file.data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6); // UTF-8 names
    header.writeUInt16LE(0, 8); // stored
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(file.data.length, 18);
    header.writeUInt32LE(file.data.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, file.data);

    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50, 0);
    directory.writeUInt16LE(20, 4);
    directory.writeUInt16LE(20, 6);
    directory.writeUInt16LE(0x0800, 8);
    directory.writeUInt32LE(crc, 16);
    directory.writeUInt32LE(file.data.length, 20);
    directory.writeUInt32LE(file.data.length, 24);
    directory.writeUInt16LE(name.length, 28);
    directory.writeUInt32LE(offset, 42);
    central.push(directory, name);
    offset += header.length + name.length + file.data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}

export function buildCompanyWorkbook(attempts: CompanyExportAttempt[]): Buffer {
  const rows = buildCompanyExportRows(attempts);
  const files = [
    {
      name: "[Content_Types].xml",
      data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    },
    {
      name: "_rels/.rels",
      data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    },
    {
      name: "xl/workbook.xml",
      data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    },
    {
      name: "xl/styles.xml",
      data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="m/d/yy h:mm:ss"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.from(companySheetXml(rows), "utf8") },
  ];
  return zipStore(files);
}
