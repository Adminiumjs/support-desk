/**
 * The Hearth Thermostat's manual: the file Hearth's help centre offers on
 * "Pairing the thermostat with the app" (`seeds/files/`), written by
 * `npm run sample` from this text. It agrees with the help centre's own
 * articles (pairing, schedules and Eco mode, a device that shows offline).
 *
 * The PDF is drawn here, by hand, with the two fonts every PDF reader has
 * (Helvetica and Helvetica Bold), so the same text always makes the same
 * bytes: no date, no producer, nothing that changes between runs. The text is
 * plain ASCII, which both fonts' standard encoding prints as written.
 */
import { createHash } from "node:crypto";

/** One block of the manual: a heading, a paragraph, a numbered or a bulleted list. */
export type ManualBlock = { h: string } | { p: string } | { ol: readonly string[] } | { ul: readonly string[] };

export const MANUAL_FILE = "seeds/files/hearth-thermostat-manual.pdf";
export const MANUAL_TITLE = "Hearth Thermostat - User manual";

export const MANUAL: readonly ManualBlock[] = [
  { p: "Thank you for choosing the Hearth Thermostat. It keeps your home at the temperature you set, learns nothing you have not told it, and lets you change everything from the Hearth app. Keep this manual with your other home papers." },
  { h: "In the box" },
  { ul: ["The Hearth Thermostat", "A wall plate, two screws and two wall plugs", "Wire labels", "This manual"] },
  { h: "Before you start" },
  {
    ul: [
      "Turn off the power to your heating system at the fuse box or breaker. Leave it off until the thermostat is on the wall.",
      "The thermostat works with most 24 V heating and cooling systems. If your old thermostat is marked 120 V or 240 V, do not connect it: ask an installer.",
      "You need a 2.4 GHz Wi-Fi network and the Hearth app on your phone. The thermostat does not join 5 GHz networks.",
    ],
  },
  { h: "Fit it to the wall" },
  {
    ol: [
      "Take the old thermostat off its plate. Before you disconnect anything, put a wire label on each wire with the letter of the terminal it was in (R, C, W, Y or G).",
      "Disconnect the wires and remove the old plate.",
      "Hold the Hearth wall plate in place, level it, and mark the two screw holes. Drill, add the wall plugs, and screw the plate on.",
      "Push each labelled wire into the terminal with the same letter until it clicks. A C wire is needed for power: without one the thermostat cannot stay online.",
      "Press the thermostat onto the plate until it clicks, then turn the power back on. The ring pulses white while it starts.",
    ],
  },
  { h: "Pair it with the app" },
  { p: "Pairing takes about five minutes. Have your Wi-Fi password handy and keep your phone within a few feet of the thermostat, with Bluetooth on." },
  {
    ol: [
      "In the app, tap + then Thermostat.",
      "Press and hold the dial until the ring turns blue.",
      "Choose your 2.4 GHz Wi-Fi network and enter the password.",
      "Wait for the ring to turn solid green. That means it is online.",
    ],
  },
  { p: "If the ring never turns blue, hold the dial for 15 seconds to restart it, then try again. Standing closer to your router while pairing helps too." },
  { h: "What the ring tells you" },
  {
    ul: [
      "Pulsing white: starting up.",
      "Blue: ready to pair.",
      "Solid green: online and following your schedule.",
      "Amber: offline. It keeps your schedule, but the app cannot reach it.",
      "Red: a wiring fault. Turn off the power and check each wire against its label.",
    ],
  },
  { h: "Schedules and Eco mode" },
  { p: "A schedule warms or cools your home before you need it and eases off while you sleep or are out. Open the thermostat in the app and tap Schedule, then add a set point for each part of your day. Drag a point to change its time, or tap it to change the temperature." },
  { p: "Turn on Eco and the thermostat relaxes to an energy-saving range whenever every phone in your home has left, and returns to your schedule when someone comes back. Start with two set points, a comfortable evening and a cooler night, and add more once you see how it feels." },
  { h: "Restart and reset" },
  {
    ul: [
      "Restart: hold the dial for 15 seconds. Your schedule and settings stay.",
      "Reset to factory settings: in the app, open the thermostat, then Settings, then Reset. The thermostat forgets your Wi-Fi and schedule, and you pair it again as new.",
    ],
  },
  { h: "If something is not right" },
  {
    ul: [
      "The app says Offline: check your internet on another device, restart the thermostat, and give it two full minutes. Restart your router if more than one Hearth device is offline.",
      "The screen stays dark: check that the power to your heating system is on and that a wire sits in the C terminal.",
      "The heating does not come on: check the schedule in the app, and that Eco has not lowered the set point because everyone is out.",
    ],
  },
  { h: "Specifications" },
  {
    ul: [
      "Power: 24 V AC from the heating system (C wire)",
      "Wi-Fi: 2.4 GHz, 802.11 b/g/n. Bluetooth LE for setup only",
      "Works between 0 and 40 degrees C, indoors only",
      "Size: 84 mm across, 28 mm deep",
    ],
  },
  { h: "Help and warranty" },
  { p: "Hearth's help centre answers most questions, under Setup & install and Connectivity. To ask about your warranty, send us a request with the serial number from the back of the thermostat and the date you bought it." },
];

// ── drawing it ───────────────────────────────────────────────────────────────

/** Helvetica's advance widths, in thousandths of the font size, for the printable ASCII characters (32 to 126). */
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
/** Helvetica Bold's, the same way. */
const HELVETICA_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

const PAGE = { width: 595, height: 842, margin: 64 } as const;
const BODY = { size: 10.5, leading: 15 } as const;

const widthOf = (text: string, size: number, bold: boolean): number => {
  const table = bold ? HELVETICA_BOLD : HELVETICA;
  let sum = 0;
  for (const ch of text) sum += table[ch.charCodeAt(0) - 32] ?? 556;
  return (sum * size) / 1000;
};

/** Words in lines no wider than `room` points. */
function wrap(text: string, room: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line === "" ? word : `${line} ${word}`;
    if (line !== "" && widthOf(next, size, bold) > room) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line !== "") lines.push(line);
  return lines;
}

const escape = (text: string): string => text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const fixed = (n: number): string => (Math.round(n * 100) / 100).toString();

interface Line {
  x: number;
  y: number;
  font: "F1" | "F2";
  size: number;
  text: string;
}

/** The manual laid out: each page's lines, with a footer of its page number. */
function layout(): Line[][] {
  const pages: Line[][] = [[]];
  const room = PAGE.width - 2 * PAGE.margin;
  let y = PAGE.height - PAGE.margin;
  const page = () => pages[pages.length - 1]!;
  const need = (height: number) => {
    if (y - height < PAGE.margin + 24) {
      pages.push([]);
      y = PAGE.height - PAGE.margin;
    }
  };
  const put = (x: number, font: Line["font"], size: number, text: string, leading: number) => {
    need(leading);
    y -= leading;
    page().push({ x, y, font, size, text });
  };
  for (const line of wrap(MANUAL_TITLE, room, 20, true)) put(PAGE.margin, "F2", 20, line, 26);
  y -= 10;
  for (const block of MANUAL) {
    if ("h" in block) {
      // A heading keeps its first lines with it.
      need(22 + 3 * BODY.leading);
      y -= 10;
      put(PAGE.margin, "F2", 13, block.h, 18);
      y -= 2;
    } else if ("p" in block) {
      for (const line of wrap(block.p, room, BODY.size)) put(PAGE.margin, "F1", BODY.size, line, BODY.leading);
      y -= 6;
    } else {
      const items = "ol" in block ? block.ol : block.ul;
      items.forEach((item, index) => {
        const mark = "ol" in block ? `${String(index + 1)}.` : "-";
        const lines = wrap(item, room - 18, BODY.size);
        need(lines.length * BODY.leading);
        lines.forEach((line, at) => {
          if (at === 0) {
            y -= BODY.leading;
            page().push({ x: PAGE.margin, y, font: "F1", size: BODY.size, text: mark });
            page().push({ x: PAGE.margin + 18, y, font: "F1", size: BODY.size, text: line });
          } else put(PAGE.margin + 18, "F1", BODY.size, line, BODY.leading);
        });
        y -= 2;
      });
      y -= 6;
    }
  }
  pages.forEach((lines, index) => {
    const footer = `Hearth Thermostat - page ${String(index + 1)} of ${String(pages.length)}`;
    lines.push({ x: PAGE.width - PAGE.margin - widthOf(footer, 8.5, false), y: PAGE.margin - 20, font: "F1", size: 8.5, text: footer });
  });
  return pages;
}

/** The manual as a PDF: the same bytes every time. */
export function manualPdf(): Buffer {
  const pages = layout();
  const objects: string[] = [];
  const add = (body: string): number => objects.push(body);
  const catalog = add("");
  const tree = add("");
  const regular = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const bold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids: number[] = [];
  for (const lines of pages) {
    const stream = lines.map((line) => `BT /${line.font} ${fixed(line.size)} Tf ${fixed(line.x)} ${fixed(line.y)} Td (${escape(line.text)}) Tj ET`).join("\n");
    const content = add(`<< /Length ${String(Buffer.byteLength(stream, "latin1"))} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${String(tree)} 0 R /MediaBox [0 0 ${String(PAGE.width)} ${String(PAGE.height)}] /Resources << /Font << /F1 ${String(regular)} 0 R /F2 ${String(bold)} 0 R >> >> /Contents ${String(content)} 0 R >>`));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${String(tree)} 0 R >>`;
  objects[tree - 1] = `<< /Type /Pages /Kids [${kids.map((kid) => `${String(kid)} 0 R`).join(" ")}] /Count ${String(kids.length)} >>`;
  const info = add(`<< /Title (${escape(MANUAL_TITLE)}) /Author (Hearth) >>`);

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${String(index + 1)} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${String(objects.length + 1)} /Root ${String(catalog)} 0 R /Info ${String(info)} 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

export const manualSha256 = (): string => createHash("sha256").update(manualPdf()).digest("hex");
