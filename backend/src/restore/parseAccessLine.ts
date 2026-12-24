import { parseAddress } from '../access/addressRange.ts';

/**
 * What a line of an access log says of a request.
 */
export interface AccessLine {
  /**
   * When it arrived, to the second, in unix milliseconds.
   */
  at: number;
  address: string;
  method: string;
  /**
   * The address asked for, with its query.
   */
  url: string;
  status: number;
  /**
   * 0 when the line gives none.
   */
  bytes: number;
  /**
   * `''` when there is none.
   */
  referer: string;
  userAgent: string | null;
}

const QUOTED = String.raw`"((?:[^"\\]|\\.)*)"`;
const COMBINED = new RegExp(
  String.raw`^(\S+) \S+ \S+ \[([^\]]+)\] ${QUOTED} (\d{3}) (\d+|-) ${QUOTED} ${QUOTED}`,
);
const TIME =
  /^(?<day>\d{2})\/(?<month>[A-Z][a-z]{2})\/(?<year>\d{4}):(?<time>\d{2}:\d{2}:\d{2}) (?<hours>[+-]\d{2})(?<minutes>\d{2})$/;
const MONTHS = 'JanFebMarAprMayJunJulAugSepOctNovDec';

/**
 * Read a line of the Apache combined log format.
 * @param line - the line, without its line feed
 * @returns what it says, or null when it is not one
 */
export function parseAccessLine(line: string): AccessLine | null {
  const match = COMBINED.exec(line);
  if (match === null) return null;
  const [, client = '', time = '', request = ''] = match;
  const [, , , , status, size, referer = '', userAgent = ''] = match;
  const at = parseTime(time);
  const [method, url] = unescape(request).split(' ', 2);
  if (Number.isNaN(at) || !method || !url) return null;
  return {
    at,
    address: parseAddress(client)?.toString() ?? client,
    method,
    url,
    status: Number(status),
    bytes: Number(size) || 0,
    referer: referer === '-' ? '' : unescape(referer),
    userAgent: userAgent === '-' ? null : unescape(userAgent),
  };
}

function parseTime(text: string): number {
  const groups = TIME.exec(text)?.groups;
  if (groups === undefined) return Number.NaN;
  const { day, month = '', year, time, hours, minutes } = groups;
  const number = String(MONTHS.indexOf(month) / 3 + 1).padStart(2, '0');
  return Date.parse(`${year}-${number}-${day}T${time}${hours}:${minutes}`);
}

/**
 * Undo what Apache escapes: the quotes, the control characters, and the bytes
 * that are not ASCII.
 * @param text - the field
 * @returns what the client sent
 */
function unescape(text: string): string {
  if (!text.includes('\\')) return text;
  const bytes = text.replaceAll(
    /\\(?:x(?<hex>[\da-f]{2})|(?<character>.))/gi,
    (_, hex: string | undefined, character: string) => {
      if (hex !== undefined) {
        return String.fromCodePoint(Number.parseInt(hex, 16));
      }
      return character === 'n' ? '\n' : character;
    },
  );
  return Buffer.from(bytes, 'latin1').toString('utf8');
}
