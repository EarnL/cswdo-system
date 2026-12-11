export function reportDisplayName(value = '') {
  return String(value)
    .replace(/\bform\s*6\b(?:\s*[-:]\s*child development worker profile)?/gi, 'Child Development Worker Profile')
    .replace(/\bform\s*7\b(?:\s*[-:]\s*child development center profile)?/gi, 'Child Development Center Profile')
    .replace(/Special Needs Assessment Summary/gi, 'ECCD Child Development Summary')
    .replace(/Special Needs Assessment/gi, 'ECCD Child Development Checklist');
}
