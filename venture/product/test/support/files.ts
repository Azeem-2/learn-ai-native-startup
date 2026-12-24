// Small files that are really whole, made here. Nothing in them comes from a person.
import { deflateSync } from "node:zlib";
const bytes = (...parts: (string | number[] | Uint8Array)[]) => new Uint8Array(Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p)))));
const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (name: string, data: Uint8Array) => bytes(u32(data.length), name, data, [0, 0, 0, 0]);
/** A picture of one dot. `note` makes each one different. */
export const png = (note = "", side = 1) => bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], chunk("IHDR", bytes(u32(side), u32(side), [8, 0, 0, 0, 0])), chunk("tEXt", bytes(`n\0${note}`)), chunk("IDAT", new Uint8Array(deflateSync(Buffer.from([0, 0])))), chunk("IEND", new Uint8Array()));
export const jpeg = (note = "", side = 1) => bytes([0xff, 0xd8, 0xff, 0xfe, 0, note.length + 2], note, [0xff, 0xc0, 0, 11, 8, side >> 8, side & 255, side >> 8, side & 255, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0x12, 0xff, 0xd9]);
export const pdf = (body = "1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj", tail = "%%EOF\n") => bytes(`%PDF-1.7\n${body}\ntrailer <</Root 1 0 R>>\n`, tail);
export const packed = (inside: string, filter = "/Filter /FlateDecode") => { const z = new Uint8Array(deflateSync(Buffer.from(inside, "latin1"))); return bytes("%PDF-1.7\n5 0 obj <</Type /ObjStm /N 1 ", filter, ` /Length ${z.length}>>\nstream\n`, z, "\nendstream endobj\n%%EOF\n"); };
