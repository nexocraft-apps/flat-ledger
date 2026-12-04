import { compareFlatNumbers } from './flat.model';

describe('compareFlatNumbers', () => {
  it('orders prefixed flats before numeric flats and sorts naturally within each group', () => {
    const flatNumbers = ['401', 'G-10', '101', 'G-2', 'G-1', '201'];

    expect(flatNumbers.sort(compareFlatNumbers)).toEqual([
      'G-1',
      'G-2',
      'G-10',
      '101',
      '201',
      '401',
    ]);
  });
});
