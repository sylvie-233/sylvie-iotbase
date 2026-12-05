/** 构建 CSV 文本：处理引号/逗号/换行，带 BOM 便于 Excel 打开 */
export function toCsv(rows: Array<Array<string | number | null | undefined>>): string {
  const escapeCell = (cell: string | number | null | undefined): string => {
    const value = cell === null || cell === undefined ? '' : String(cell);
    if (/[",\r\n]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  };
  return '﻿' + rows.map((row) => row.map(escapeCell).join(',')).join('\r\n');
}
