import type { TitleSpan } from './drawingTypes.ts';
import { FAINT } from './palette.ts';

/**
 * The name of a site, in the two halves it is written in.
 */
export interface SiteName {
  /** The first half. */
  lead: string;
  /** The second half. */
  alt: string;
  /**
   * Whether a faint dot separates the halves, as in an address-shaped name
   * such as `molecules.cheminfo`.
   * @default false
   */
  dot?: boolean;
}

/**
 * The colour of each half of a site's name.
 */
export interface SiteNameColors {
  /** The colour of the first half, any colour an SVG `fill` takes. */
  lead: string;
  /** The colour of the second half. */
  alt: string;
}

/**
 * Write a site's name as the title of its drawing: each half in its colour,
 * and the dot between them in the faint ink the family uses for it.
 * @param name - the name's two halves
 * @param colors - the colour of each half
 * @returns the pieces of the title, for `SchemaDrawingOptions.title`
 */
export function siteTitle(name: SiteName, colors: SiteNameColors): TitleSpan[] {
  const spans: TitleSpan[] = [{ text: name.lead, color: colors.lead }];
  if (name.dot === true) spans.push({ text: '.', color: FAINT });
  spans.push({ text: name.alt, color: colors.alt });
  return spans;
}
