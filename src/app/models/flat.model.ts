export interface Flat {
  id?: string;
  flatNumber: string;
  isActive: boolean;
  isPublic: boolean;
}

export function compareFlatNumbers(left: string, right: string): number {
  const leftIsNumeric = /^\d+$/.test(left);
  const rightIsNumeric = /^\d+$/.test(right);
  if (leftIsNumeric !== rightIsNumeric) {
    return leftIsNumeric ? 1 : -1;
  }

  return left.localeCompare(right, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}
