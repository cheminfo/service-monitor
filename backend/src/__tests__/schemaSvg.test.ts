import { expect, test } from 'vitest';

import { FLAGS_LEGEND, drawSchema } from '../schema/drawSchema.ts';
import { siteTitle } from '../schema/siteTitle.ts';

import { fixtureOptions, groupOf } from './schemaFixture.ts';

test('two groups are drawn as a title, a legend, their frames, the links, the boxes and the triggers', async () => {
  const svg = drawSchema(fixtureOptions());

  await expect(svg).toMatchFileSnapshot('./__snapshots__/lendingDesk.svg');
});

test('the drawing says its size, and the same options draw the same bytes', () => {
  const svg = drawSchema(fixtureOptions());

  expect(
    svg.startsWith(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1121" viewBox="0 0 1600 1121">\n<rect width="1600" height="1121" fill="#f5f7fa"/>\n',
    ),
  ).toBe(true);
  expect(svg.endsWith('\n</svg>\n')).toBe(true);
  expect(drawSchema(fixtureOptions())).toBe(svg);
  expect(drawSchema(fixtureOptions({ minWidth: 500 }))).toContain(
    'width="730" height="1121" viewBox="0 0 730 1121"',
  );
});

test('the title is written in the colours of its pieces, and the legend under it', () => {
  const svg = drawSchema(fixtureOptions());

  expect(svg).toContain(
    '<tspan fill="#be185d">lend</tspan><tspan fill="#8a96a3">.</tspan><tspan fill="#0f766e">desk</tspan><tspan fill="#16202c"> — database schema</tspan></text>',
  );
  expect(svg).toContain(
    '<text x="40" y="68" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="#5b6875">Drawn by npm run schema. PK primary key · FK foreign key · UQ unique · NN not null.</text>',
  );
});

test('the flags have a legend of their own, and a site writes its name in its two colours', () => {
  expect(FLAGS_LEGEND).toBe(
    'PK primary key · FK foreign key · UQ unique · NN not null',
  );
  expect(
    siteTitle(
      { lead: 'chem', alt: 'bio' },
      { lead: '#365314', alt: '#c2410c' },
    ),
  ).toStrictEqual([
    { text: 'chem', color: '#365314' },
    { text: 'bio', color: '#c2410c' },
  ]);
  expect(
    siteTitle(
      { lead: 'molecules', alt: 'cheminfo', dot: true },
      { lead: '#be185d', alt: '#0f766e' },
    ),
  ).toStrictEqual([
    { text: 'molecules', color: '#be185d' },
    { text: '.', color: '#8a96a3' },
    { text: 'cheminfo', color: '#0f766e' },
  ]);
});

test('each group has a frame, dotted when a library owns its tables, a heading and its notes', () => {
  const svg = drawSchema(fixtureOptions());

  expect(svg).toContain(
    '<rect x="20" y="92" width="1560" height="442" rx="16" fill="none" stroke="#8a96a3" stroke-width="2" stroke-dasharray="0.1 6" stroke-linecap="round"/>',
  );
  expect(svg).toContain(
    '<rect x="20" y="570" width="1560" height="527" rx="16" fill="none" stroke="#c3cad3"/>',
  );
  expect(svg).toContain(
    '<text x="40" y="122" font-family="-apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, Helvetica, Arial, sans-serif" font-size="16" font-weight="700" fill="#16202c">db.sqlite — catalog 2.0</text>',
  );
  expect(svg).toContain(
    '<text x="40" y="146" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="#5b6875">Created and migrated by the catalog library.</text>',
  );
  expect(svg).toContain(
    '<text x="40" y="166" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="#5b6875">The desk never writes them.</text>',
  );
  expect(svg).toContain('>db.sqlite — lending desk</text>');
  expect(svg).toContain('>Written by the migrations of the desk.</text>');
});

test('every foreign key is a link, across the frames too, and a view hangs from the table it reads', () => {
  const svg = drawSchema(fixtureOptions());

  expect(svg).toContain(
    [
      // books.author_id → authors: one column, bulging out
      '<path d="M40 387.5C-20 387.5 -20 239.5 40 239.5" fill="none" stroke="#be185d" stroke-width="1.6"/>',
      '<circle cx="40" cy="387.5" r="3.5" fill="#be185d"/>',
      '<path d="M40 239.5l-9 -5v10Z" fill="#be185d"/>',
      // loans.book_id → books: from the desk's frame up into the catalog's
      '<path d="M400 697.5C360 697.5 368 368.5 328 368.5" fill="none" stroke="#be185d" stroke-width="1.6"/>',
      '<circle cx="400" cy="697.5" r="3.5" fill="#be185d"/>',
      '<path d="M328 368.5l9 -5v10Z" fill="#be185d"/>',
      // loans.reader_id → readers
      '<path d="M400 716.5C360 716.5 217 697.5 177 697.5" fill="none" stroke="#be185d" stroke-width="1.6"/>',
      '<circle cx="400" cy="716.5" r="3.5" fill="#be185d"/>',
      '<path d="M177 697.5l9 -5v10Z" fill="#be185d"/>',
      // overdue reads loans
      '<path d="M440 816V846" stroke="#8a96a3" stroke-width="1.6" stroke-dasharray="5 4"/>',
      // fines.reader_id → readers, from a table without a place
      '<path d="M40 1018.5C-20 1018.5 -20 697.5 40 697.5" fill="none" stroke="#be185d" stroke-width="1.6"/>',
      '<circle cx="40" cy="1018.5" r="3.5" fill="#be185d"/>',
      '<path d="M40 697.5l-9 -5v10Z" fill="#be185d"/>',
    ].join('\n'),
  );
});

test('the links come before the boxes, which come before the triggers', () => {
  const svg = drawSchema(fixtureOptions());
  const link = svg.indexOf('<path d="M40 387.5C');
  const firstBox = svg.indexOf('<g>');
  const triggers = svg.indexOf('>Triggers</text>');

  expect(svg.indexOf('<rect x="20" y="92"')).toBeLessThan(link);
  expect(link).toBeLessThan(firstBox);
  expect(firstBox).toBeLessThan(triggers);
  expect(triggers).toBeLessThan(svg.indexOf('</svg>'));
});

test('a table without a place is drawn under the others, in the neutral tint', () => {
  const svg = drawSchema(fixtureOptions());

  expect(svg).toContain(
    '<rect x="40" y="975" width="267" height="80" rx="10" fill="#ffffff" stroke="#c3cad3"/>\n<path d="M40 1005V985a10 10 0 0 1 10 -10H297a10 10 0 0 1 10 10V1005Z" fill="#5b6875"/>',
  );
});

test('the link colour draws the links and the flags that point along them, and nothing else', () => {
  const svg = drawSchema(fixtureOptions({ linkColor: '#abcdef' }));

  expect(svg.split('stroke="#abcdef" stroke-width="1.6"/>')).toHaveLength(5);
  expect(svg.split('<circle ')).toHaveLength(5);
  expect(svg).toContain('<tspan fill="#abcdef">  FK→authors NN</tspan>');
  expect(svg).toContain('<tspan fill="#abcdef">  PK FK→books</tspan>');
  expect(svg).toContain('<tspan fill="#5b6875">  PK</tspan>');
  expect(svg).not.toContain('stroke="#be185d"');
});

test('a view is drawn dashed with the word view, and what it selects has no type', () => {
  const svg = drawSchema(fixtureOptions());

  expect(svg).toContain(
    '<rect x="400" y="846" width="137" height="99" rx="10" fill="#ffffff" stroke="#c3cad3" stroke-dasharray="5 4"/>',
  );
  expect(svg).toContain('>overdue  (view)<tspan');
  expect(svg).toContain('<text x="412" y="895"');
});

test('a list of triggers stands beside the notes or under the last column, a group with none draws no list', () => {
  const svg = drawSchema(fixtureOptions());

  expect(svg).toContain(
    '<text x="400" y="122" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" fill="#16202c">Triggers</text>\n<text x="400" y="146" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="#5b6875">books_titles_insert: books</text>',
  );
  expect(svg).toContain(
    '<text x="400" y="997" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" fill="#16202c">Triggers — what a loan changes</text>',
  );
  expect(svg).toContain('y="1061"');
  expect(svg).toContain('>loans_delete: loans</text>');

  const catalog = groupOf(fixtureOptions(), 0);
  const lending = groupOf(fixtureOptions(), 1);
  const quiet = drawSchema(
    fixtureOptions({
      groups: [
        { ...catalog, schema: { ...catalog.schema, triggers: [] } },
        { ...lending, schema: { ...lending.schema, triggers: [] } },
      ],
    }),
  );

  expect(quiet).not.toContain('Triggers');
});
