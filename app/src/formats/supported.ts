// File types the app accepts (no parsers imported, so the page can use it).
export const SUPPORTED = ['pdf', 'docx', 'xlsx', 'xls', 'ods', 'csv', 'pptx', 'md', 'markdown', 'txt', 'text', 'png', 'jpg', 'jpeg'];
export const extOf = (name: string) => (name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
