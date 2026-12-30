/**
 * Reads a solid-geometry question and says which solid to draw. Every size comes from the question itself, and
 * `answer` is worked out from that solid, so the tests can compare each model with the answer key.
 */
const numbers = (text) => text.match(/\d+(?:\.\d+)?/g).map(Number);
const list = (text) => text.split(",").map((item) => item.trim());
const root3 = (value) => Math.round(Math.cbrt(value));
const PI = 22 / 7;
const tidy = (value) => String(Math.round(value * 100) / 100);
const GROUPS = { no: 0, one: 1, two: 2, three: 3 };

/** How many small cubes of an n × n × n painted cube have this many painted faces. */
export const paintedCount = (n, faces) => [(n - 2) ** 3, 6 * (n - 2) ** 2, 12 * (n - 2), 8][faces];

const RULES = [
  [/^\d+ standard dice are thrown and the top faces show ([\d, ]+)\..*bottom faces/, ([, shown]) => {
    const tops = numbers(shown);
    return { kind: "dice", tops, answer: tops.length * 7 - tops.reduce((sum, top) => sum + top, 0), slider: "Turn the dice over", caption: `Each bottom face is 7 minus its top face: ${tops.map((top) => 7 - top).join(" + ")}.` };
  }],
  [/^(\d+) standard dice are stacked in a tower\. The top face of the tower shows (\d)/, ([, count, top]) => ({
    kind: "tower", count: +count, top: +top, answer: count * 7 - top, slider: "Separate the dice", caption: `Each die has one face up and one face down, and they add to 7. Only the ${top} on top is not counted.`,
  })],
  [/^How many cubes of side (\d+) cm can be cut from a cube of side (\d+) cm/, ([, small, big]) => pieces(big / small, `${big} ÷ ${small} = ${big / small} pieces fit along each edge.`)],
  [/^A metal cube of side (\d+) cm is melted and made into small cubes of side (\d+) cm/, ([, big, small]) => pieces(big / small, `The metal is the same, so it is like cutting: ${big} ÷ ${small} = ${big / small} pieces along each edge.`)],
  [/^What is the smallest number of straight cuts needed to divide a cube into (\d+)/, ([, count]) => {
    const n = root3(+count);
    return { kind: "cuts", n, answer: 3 * (n - 1), slider: "Make the cuts", caption: `${n} pieces along an edge need ${n - 1} cuts, and there are 3 directions.` };
  }],
  [/^A cube painted (\w+) on all faces is cut into (\d+) .* have (?:exactly )?(no|one|two|three) faces? painted/, ([, paint, count, faces]) => {
    const n = root3(+count);
    return { kind: "painted", n, paint, faces: GROUPS[faces], answer: paintedCount(n, GROUPS[faces]), slider: "Pull the pieces apart", caption: "Corners have 3 painted faces, edges 2, the middle of each face 1, and the inside none." };
  }],
  [/^Two views of the same cube show the faces (.+?) and the faces (.+?)\. The six faces are (.+?)\. Which face is opposite (.+?)\?/, ([, first, second, all, asked]) => {
    const views = [list(first), list(second)];
    const beside = views.map((view) => view.filter((face) => face !== asked));
    const left = list(all).filter((face) => face !== asked && !beside.flat().includes(face));
    if (beside.some((view) => view.length !== 2) || left.length !== 1) return null;
    return { kind: "views", asked, beside, opposite: left[0], answer: left[0], caption: `${asked[0].toUpperCase()}${asked.slice(1)} touches ${beside.flat().join(", ")}. The face it never touches is on the other side.` };
  }],
  [/^A cube's net is a vertical strip of four squares, from top to bottom (\w), (\w), (\w), (\w)\. Square (\w) is attached to the left and (\w) to the right of square (\w)\..*opposite (\w)\?/, ([, a, b, c, d, left, right, at, asked]) => {
    const strip = [a, b, c, d];
    const place = strip.indexOf(asked);
    const opposite = place >= 0 ? strip[(place + 2) % 4] : asked === left ? right : left;
    return { kind: "net", strip, left, right, at: strip.indexOf(at), asked, opposite, answer: opposite, slider: "Fold the net", caption: place >= 0 ? "Two squares apart in the strip, so they end up facing each other." : "The two side squares fold up on opposite sides of the strip." };
  }],
  [/^The surface area of a cube is (\d+) cm²\. What is its volume/, ([, area]) => { const a = Math.sqrt(area / 6); return box([a, a, a], "unfold", a ** 3, `Six equal faces of ${tidy(area / 6)} cm², so each edge is ${tidy(a)} cm.`); }],
  [/^The volume of a cube is (\d+) cm³\. What is its total surface area/, ([, volume]) => { const a = root3(+volume); return box([a, a, a], "unfold", 6 * a * a, `Each edge is ${a} cm, so each of the six faces is ${a * a} cm².`); }],
  [/^What is the volume of a box (.+?)\?/, ([, size]) => { const [l, b, h] = numbers(size); return box([l, b, h], "fill", l * b * h, `One layer 1 cm high holds ${l} × ${b} = ${l * b} cm³. There are ${h} layers.`); }],
  [/^What is the total surface area of a box (.+?)\?/, ([, size]) => { const [l, b, h] = numbers(size); return box([l, b, h], "unfold", 2 * (l * b + b * h + h * l), `Three pairs of equal faces: 2 × (${l * b} + ${b * h} + ${h * l}).`); }],
  [/longest rod that fits in a room (.+?)\?/, ([, size]) => {
    const [l, b, h] = numbers(size);
    return { kind: "rod", size: [l, b, h], unit: "m", answer: Math.sqrt(l * l + b * b + h * h), caption: "The rod runs from a floor corner to the opposite ceiling corner. The dashed line is the floor diagonal below it." };
  }],
  [/^Find the volume of a cylinder of radius (\d+(?:\.\d+)?) cm and height (\d+(?:\.\d+)?) cm/, ([, r, h]) => ({ kind: "cylinder", action: "fill", r: +r, h: +h, answer: PI * r * r * h, slider: "Fill the cylinder", caption: `The base is πr² = ${tidy(PI * r * r)} cm², carried up through ${h} cm.` })],
  [/^Find the curved surface area of a cylinder of radius (\d+(?:\.\d+)?) cm and height (\d+(?:\.\d+)?) cm/, ([, r, h]) => ({ kind: "cylinder", action: "unroll", r: +r, h: +h, answer: 2 * PI * r * h, slider: "Unroll the side", caption: `Unrolled, the side is a rectangle: 2πr = ${tidy(2 * PI * r)} cm wide and ${h} cm high.` })],
  [/^Find the volume of a cone of radius (\d+(?:\.\d+)?) cm and height (\d+(?:\.\d+)?) cm/, ([, r, h]) => ({ kind: "cone", r: +r, h: +h, answer: PI * r * r * h / 3, slider: "Pour in three cones", caption: "Three of these cones exactly fill a cylinder of the same radius and height, so one cone is a third of it." })],
  [/^A solid sphere of radius (\d+) cm is melted into small spheres of radius (\d+) cm/, ([, big, small]) => ({ kind: "spheres", big: +big, small: +small, n: big / small, answer: (big / small) ** 3, slider: "Melt the sphere", caption: `The radius is ${big / small} times smaller, so the volume is ${big / small}³ times smaller.` })],
  [/^A cube of side (\d+) cm is fully sunk in a tank with a base (.+?)\. By how much/, ([, side, base]) => {
    const [l, b] = numbers(base);
    return { kind: "tank", side: +side, base: [l, b], answer: side ** 3 / (l * b), slider: "Lower the cube", caption: `The cube pushes away ${side ** 3} cm³ of water, which spreads over a base of ${l * b} cm².` };
  }],
];

function pieces(n, caption) { return { kind: "cut", n, answer: n ** 3, slider: "Pull the pieces apart", caption }; }
function box(size, action, answer, caption) { return { kind: "box", size, action, unit: "cm", answer, slider: action === "fill" ? "Fill the box" : "Unfold the faces", caption }; }

/** The solid for a question, or null when there is nothing useful to draw. */
export function solidFor(prompt) {
  for (const [pattern, read] of RULES) {
    const match = pattern.exec(prompt);
    if (match) return read(match);
  }
  return null;
}
export const SOLID_TOPICS = ["cubes-dice", "mensuration-3d"];
