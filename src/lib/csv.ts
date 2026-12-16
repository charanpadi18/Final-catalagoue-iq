export interface ParsedCsv {
  headers: string[];
  rows: string[][];
  parseErrors: string[];
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_ROWS = 25_000;

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export function parseCsv(text: string): ParsedCsv {
  const parseErrors: string[] = [];
  if (!text.trim()) {
    return { headers: [], rows: [], parseErrors: ['The file is empty.'] };
  }
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { headers: [], rows: [], parseErrors: ['The file has no readable rows.'] };
  }
  const headers = splitCsvLine(lines[0]);
  if (headers.every((h) => !h)) {
    return { headers: [], rows: [], parseErrors: ['The first row (header row) is empty or malformed.'] };
  }
  const rows: string[][] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    if (cells.length === 1 && cells[0] === '') {
      parseErrors.push(`Row ${i + 1}: empty row skipped.`);
      continue;
    }
    if (cells.length !== headers.length) {
      parseErrors.push(
        `Row ${i + 1}: expected ${headers.length} columns but found ${cells.length}; row kept with empty gaps.`
      );
      while (cells.length < headers.length) cells.push('');
    }
    rows.push(cells.slice(0, headers.length));
    if (rows.length >= MAX_ROWS) {
      parseErrors.push(`Row limit of ${MAX_ROWS.toLocaleString()} reached; remaining rows ignored.`);
      break;
    }
  }
  return { headers, rows, parseErrors };
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsText(file);
  });
}

export function detectEncodingIssue(text: string): boolean {
  // Common mojibake marker for UTF-8 read as Latin-1
  return /\uFFFD/.test(text);
}
