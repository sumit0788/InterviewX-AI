import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const LIGHT = { text: "#0f172a", plate: "#ffffff", line: "#334155", soft: "#94a3b8", body: "#cbd5e1", face: "#e2e8f0" };
const DARK = { text: "#f1f5f9", plate: "#1d2840", line: "#cbd5e1", soft: "#64748b", body: "#94a3b8", face: "#475569" };
const BLUE = "#2563eb", ORANGE = "#ea580c", GREEN = "#059669", WATER = "#0ea5e9";
const PAINT = { red: "#dc2626", blue: "#2563eb", green: "#16a34a", yellow: "#facc15", black: "#1e293b", white: "#ffffff", orange: "#ea580c" };
const SYMBOLS = { star: "★", circle: "○", square: "□", triangle: "△", cross: "✚", dot: "●" };
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
const HALF = Math.PI / 2;
const PI = 22 / 7;
const clamp = (value) => Math.min(1, Math.max(0, value));
const ease = (value) => value * value * (3 - 2 * value);
const tidy = (value) => String(Math.round(value * 100) / 100);

function picture(size, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = size[0]; canvas.height = size[1];
  draw(canvas.getContext("2d"), size[0], size[1]);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
const matte = (options) => new THREE.MeshStandardMaterial({ roughness: 0.75, ...options });
const glass = (color, opacity) => matte({ color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide });

/** Text that always faces the reader and keeps the same size on screen. */
function label(text, colors, accent) {
  const font = "600 44px system-ui, sans-serif";
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = font;
  const width = Math.ceil(probe.measureText(text).width) + 36;
  const map = picture([width, 68], (g, w, h) => {
    g.fillStyle = accent || colors.plate; g.beginPath(); g.roundRect(0, 0, w, h, 18); g.fill();
    g.font = font; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = accent ? "#ffffff" : colors.text; g.fillText(text, w / 2, h / 2 + 2);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: false, transparent: true }));
  sprite.renderOrder = 10;
  sprite.scale.set(width / 68, 1, 1).multiplyScalar(0.037);
  sprite.userData.ignore = true;
  return sprite;
}
const at = (object, x, y, z) => { object.position.set(x, y, z); return object; };
function line(points, color, dashed) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => new THREE.Vector3(...point)));
  const object = new THREE.Line(geometry, dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.08, gapSize: 0.06 }) : new THREE.LineBasicMaterial({ color }));
  if (dashed) object.computeLineDistances();
  return object;
}
const outline = (geometry, color) => new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 30), new THREE.LineBasicMaterial({ color }));

function dieFace(value) {
  return picture([128, 128], (g) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128);
    g.fillStyle = value === 1 ? "#dc2626" : "#0f172a";
    for (const [x, y] of PIPS[value]) { g.beginPath(); g.arc(64 + x * 32, 64 + y * 32, value === 1 ? 17 : 12, 0, Math.PI * 2); g.fill(); }
  });
}
/** A standard die with `top` facing up: opposite faces add to 7, and 1, 2, 3 run anticlockwise round their corner. */
function die(top) {
  const [side, front] = [1, 2, 3].filter((value) => value !== top && value !== 7 - top);
  const faces = [side, 7 - side, top, 7 - top, front, 7 - front];
  const axis = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((v) => new THREE.Vector3(...v));
  const [one, two, three] = [1, 2, 3].map((value) => axis[faces.indexOf(value)]);
  if (one.clone().cross(two).dot(three) < 0) [faces[4], faces[5]] = [faces[5], faces[4]];
  return new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 3, 0.1), faces.map((value) => matte({ map: dieFace(value), roughness: 0.45 })));
}

const BUILD = {
  dice({ tops }, { group, colors }) {
    const dice = tops.map((top, index) => { const x = (index - (tops.length - 1) / 2) * 1.45; const mesh = at(die(top), x, 0, 0); group.add(mesh); return mesh; });
    const signs = tops.map((top, index) => { const x = dice[index].position.x; const pair = [label(String(top), colors), label(String(7 - top), colors, BLUE)]; pair.forEach((sign) => group.add(at(sign, x, -1.05, 0.5))); return pair; });
    return { from: [0, 1.5, 1.5], update(amount) {
      dice.forEach((mesh, index) => { const turn = ease(clamp(amount * (1 + tops.length * 0.25) - index * 0.25)); mesh.rotation.x = Math.PI * turn; mesh.position.y = Math.sin(Math.PI * turn) * 0.5; signs[index][0].visible = turn < 0.5; signs[index][1].visible = turn >= 0.5; });
    } };
  },
  tower({ count, top }, { group, colors }) {
    const dice = Array.from({ length: count }, (_, index) => { const mesh = die(index ? (index * 2 + top) % 6 + 1 : top); mesh.rotation.y = index ? index * 0.35 : 0; group.add(mesh); return mesh; });
    const signs = dice.map((_, index) => { const sign = index ? label("7 hidden", colors) : label(`7 − ${top} = ${7 - top}`, colors, BLUE); group.add(sign); return sign; });
    return { from: [1.4, 0.55, 2], update(amount) {
      dice.forEach((mesh, index) => { mesh.position.y = ((count - 1) / 2 - index) * (1.02 + amount * 0.7); at(signs[index], 1.5, mesh.position.y, -0.9); });
    } };
  },
  cut(solid, scene) { return cubelets(solid.n, scene, { spread: (amount) => [amount, amount, amount] }); },
  cuts(solid, scene) { return cubelets(solid.n, scene, { spread: (amount) => [0, 1, 2].map((axis) => ease(clamp(amount * 3 - axis))) }); },
  painted({ n, paint, faces }, scene) {
    const built = cubelets(n, scene, { paint: PAINT[paint] || BLUE, spread: (amount) => [amount, amount, amount] });
    return { ...built, modes: ["3", "2", "1", "0"], mode: String(faces) };
  },
  views({ asked, beside, opposite }, { group, colors }) {
    const [[front, right], [back, left]] = beside;
    const face = (name) => matte({ map: picture([256, 256], (g) => {
      const paint = PAINT[name]; g.fillStyle = paint || (name === asked ? BLUE : name === opposite ? ORANGE : "#f8fafc"); g.fillRect(0, 0, 256, 256); g.strokeStyle = "#334155"; g.lineWidth = 8; g.strokeRect(0, 0, 256, 256);
      const light = paint ? !["yellow", "white"].includes(name) : name === asked || name === opposite;
      g.fillStyle = light ? "#ffffff" : "#0f172a"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = paint ? "600 52px system-ui, sans-serif" : "600 150px system-ui, sans-serif"; g.fillText(SYMBOLS[name] || name, 128, 136);
    }) });
    group.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), [right, left, asked, opposite, front, back].map(face)));
    group.add(at(label(`${asked}: in both views`, colors), 0, 1.75, 0), at(label(`${opposite}: opposite ${asked}`, colors), 0, -1.75, 0));
    return { from: [1, 0.9, 1.2], modes: ["First view", "Second view", "Opposite face"], mode: "First view", look: { "First view": [1, 0.9, 1.2], "Second view": [-1.2, 0.9, -1], "Opposite face": [1, -1.3, 1.2] }, update() {} };
  },
  net({ strip, left, right, at: root, asked, opposite }, scene) {
    const sizes = strip.map(() => [1, 1]);
    const built = foldable(scene, { strip: strip.map((name, index) => ({ name, size: sizes[index] })), root, left: { name: left, size: [1, 1] }, right: { name: right, size: [1, 1] }, paint: (name) => name === asked ? BLUE : name === opposite ? ORANGE : null });
    return { ...built, modes: [`See ${asked}`, `See ${opposite}`], look: { [`See ${asked}`]: () => built.facing(asked), [`See ${opposite}`]: () => built.facing(opposite) }, needsEnd: true };
  },
  box({ size, action, unit }, scene) {
    const [l, b, h] = size.map((value) => value * 2.2 / Math.max(...size));
    const names = size.map((value) => `${tidy(value)} ${unit}`);
    const { group, colors } = scene;
    if (action === "fill") {
      const shell = new THREE.BoxGeometry(l, h, b);
      group.add(new THREE.Mesh(shell, glass(colors.body, 0.18)), outline(shell, colors.line));
      const inside = new THREE.Mesh(new THREE.BoxGeometry(l * 0.995, 1, b * 0.995), matte({ color: BLUE, transparent: true, opacity: 0.75 }));
      group.add(inside, at(label(names[0], colors), 0, -h / 2 - 0.16, b / 2 + 0.1), at(label(names[1], colors), l / 2 + 0.2, -h / 2 - 0.1, 0), at(label(names[2], colors), -l / 2 - 0.22, 0, b / 2));
      return { from: [1, 0.75, 1.5], update(amount) { inside.scale.y = Math.max(0.001, h * amount * 0.998); inside.position.y = -h / 2 + inside.scale.y / 2; } };
    }
    const [L, B, H] = size;
    const area = (one, two) => `${tidy(one * two)} cm²`;
    const lid = { name: area(L, B), size: [l, b], tint: BLUE }, wall = { name: area(L, H), size: [l, h], tint: ORANGE }, end = { name: area(B, H), size: [h, b], tint: GREEN };
    const built = foldable(scene, { strip: [wall, lid, wall, lid], root: 1, left: end, right: end, paint: (_, face) => face.tint, small: true });
    return { ...built, update: (amount) => built.update(1 - amount) };
  },
  rod({ size, unit, answer }, { group, colors }) {
    const [l, b, h] = size.map((value) => value * 2.4 / Math.max(...size));
    const room = new THREE.BoxGeometry(l, h, b);
    group.add(new THREE.Mesh(room, glass(colors.body, 0.1)), outline(room, colors.line));
    const start = new THREE.Vector3(-l / 2, -h / 2, b / 2), end = new THREE.Vector3(l / 2, h / 2, -b / 2);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, start.distanceTo(end), 16), matte({ color: ORANGE }));
    rod.position.lerpVectors(start, end, 0.5); rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
    group.add(rod, line([start.toArray(), [l / 2, -h / 2, -b / 2]], colors.line, true));
    const names = size.map((value) => `${tidy(value)} ${unit}`);
    group.add(at(label(`${tidy(answer)} ${unit}`, colors, ORANGE), 0, 0.2, 0), at(label(names[0], colors), 0, -h / 2 - 0.16, b / 2 + 0.1), at(label(names[1], colors), l / 2 + 0.2, -h / 2 - 0.1, 0), at(label(names[2], colors), -l / 2 - 0.22, 0, b / 2));
    return { from: [0.7, 0.65, 1.5], update() {} };
  },
  cylinder({ r: radius, h: height, action }, { group, colors }) {
    const scale = 2.2 / Math.max(radius * 2, height), r = radius * scale, h = height * scale;
    if (action === "fill") {
      const shell = new THREE.CylinderGeometry(r, r, h, 64);
      const inside = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.99, r * 0.99, 1, 64), matte({ color: BLUE, transparent: true, opacity: 0.75 }));
      group.add(new THREE.Mesh(shell, glass(colors.body, 0.18)), outline(shell, colors.line), inside, line([[0, h / 2, 0], [r, h / 2, 0]], ORANGE), at(label(`r = ${radius} cm`, colors), r / 2, h / 2 + 0.18, 0), at(label(`h = ${height} cm`, colors), r + 0.25, 0, 0));
      return { from: [0.6, 0.7, 1.6], update(amount) { inside.scale.y = Math.max(0.001, h * amount * 0.998); inside.position.y = -h / 2 + inside.scale.y / 2; } };
    }
    const columns = 96, sheet = new THREE.PlaneGeometry(1, h, columns, 1), points = sheet.getAttribute("position");
    const side = new THREE.Mesh(sheet, matte({ color: BLUE, side: THREE.DoubleSide }));
    const ends = [h / 2, -h / 2].map((y) => { const disc = at(new THREE.Mesh(new THREE.CircleGeometry(r, 64), glass(colors.body, 0.5)), 0, y, 0); disc.rotation.x = -HALF; return disc; });
    const long = label(`2πr = ${tidy(2 * PI * radius)} cm`, colors, BLUE), tall = label(`h = ${height} cm`, colors), round = label(`r = ${radius} cm`, colors);
    group.add(side, ...ends, long, tall, at(round, 0, h / 2 + 0.18, 0));
    return { from: [0.25, 0.45, 1.6], follow: true, update(amount) {
      const bend = Math.max(1 - amount, 0.0001);
      for (let row = 0; row < 2; row++) for (let column = 0; column <= columns; column++) {
        const angle = (column / columns * 2 - 1) * Math.PI * bend;
        points.setXYZ(row * (columns + 1) + column, r / bend * Math.sin(angle), row ? -h / 2 : h / 2, r + r / bend * (Math.cos(angle) - 1));
      }
      points.needsUpdate = true; sheet.computeVertexNormals(); sheet.computeBoundingBox();
      ends.forEach((disc) => { disc.material.opacity = 0.5 * clamp(1 - amount * 2); disc.visible = amount < 0.5; });
      round.visible = amount < 0.5; long.visible = amount > 0.6; at(long, 0, -h / 2 - 0.2, r); at(tall, sheet.boundingBox.max.x * 0.8, amount < 0.5 ? 0 : h / 2 + 0.2, r * amount);
    } };
  },
  cone({ r: radius, h: height }, { group, colors }) {
    const scale = 1.9 / Math.max(radius * 2, height), r = radius * scale, h = height * scale, gap = r + 0.35;
    const cone = new THREE.ConeGeometry(r, h, 64), shell = new THREE.CylinderGeometry(r, r, h, 64);
    const inside = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.99, r * 0.99, 1, 64), matte({ color: BLUE, transparent: true, opacity: 0.75 }));
    inside.position.x = gap;
    const count = [0, 1, 2, 3].map((full) => { const sign = label(full === 1 ? "1 cone" : `${full} cones`, colors, BLUE); group.add(at(sign, gap, h / 2 + 0.2, 0)); return sign; });
    group.add(at(new THREE.Mesh(cone, matte({ color: BLUE })), -gap, 0, 0), at(new THREE.Mesh(shell, glass(colors.body, 0.18)), gap, 0, 0), at(outline(shell, colors.line), gap, 0, 0), inside);
    for (const level of [1, 2]) group.add(line(Array.from({ length: 65 }, (_, step) => [gap + r * Math.cos(step / 32 * Math.PI), -h / 2 + h * level / 3, r * Math.sin(step / 32 * Math.PI)]), colors.soft));
    group.add(at(label(`r = ${radius} cm`, colors), -gap, -h / 2 - 0.2, r), at(label(`h = ${height} cm`, colors), 0, 0.1, 0));
    return { from: [0.1, 0.45, 1.6], update(amount) { inside.scale.y = Math.max(0.001, h * amount * 0.998); inside.position.y = -h / 2 + inside.scale.y / 2; const full = Math.floor(amount * 3 + 0.001); count.forEach((sign, index) => { sign.visible = index === full; }); } };
  },
  spheres({ n, big, small }, { group, colors }) {
    const r = 1, tiny = r / n, step = tiny * 2.25, total = n ** 3, width = step * n;
    const ball = at(new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), matte({ color: BLUE })), -r - 0.35, 0, 0);
    const many = new THREE.InstancedMesh(new THREE.SphereGeometry(tiny, n > 5 ? 10 : 20, n > 5 ? 8 : 14), matte({ color: ORANGE }), total);
    const matrix = new THREE.Matrix4(), name = label(`radius ${big} cm`, colors);
    for (let index = 0; index < total; index++) many.setMatrixAt(index, matrix.makeTranslation(0.35 + width / 2 + (index % n - (n - 1) / 2) * step, (Math.floor(index / (n * n)) - (n - 1) / 2) * step, (Math.floor(index / n) % n - (n - 1) / 2) * step));
    many.computeBoundingBox(); many.computeBoundingSphere();
    group.add(ball, many, at(name, -r - 0.35, -r - 0.3, 0), at(label(`radius ${small} cm each`, colors), 0.35 + width / 2, -width / 2 - 0.3, 0));
    // The metal never changes in total: what leaves the big sphere appears as small ones.
    return { from: [0.3, 0.35, 1.6], update(amount) { many.count = Math.round(total * amount); ball.scale.setScalar(Math.max(0.0001, Math.cbrt(1 - many.count / total))); name.visible = many.count < total; } };
  },
  tank({ side, base, answer }, { group, colors }) {
    const [L, B] = base, scale = 2.2 / Math.max(L, B, side * 1.6), l = L * scale, b = B * scale, a = side * scale, rise = answer * scale;
    const start = Math.max(a * 1.05, a + 0.05), h = start + rise + 0.25, floor = -h / 2;
    const wall = new THREE.BoxGeometry(l, h, b);
    const water = new THREE.Mesh(new THREE.BoxGeometry(l * 0.995, 1, b * 0.995), matte({ color: WATER, transparent: true, opacity: 0.45, depthWrite: false }));
    const cube = new THREE.Mesh(new THREE.BoxGeometry(a, a, a), matte({ color: ORANGE }));
    const ring = [[-l / 2, 0, -b / 2], [l / 2, 0, -b / 2], [l / 2, 0, b / 2], [-l / 2, 0, b / 2], [-l / 2, 0, -b / 2]];
    const grown = label(`+${tidy(answer)} cm`, colors, BLUE), name = label(`${side} cm cube`, colors);
    group.add(new THREE.Mesh(wall, glass(colors.body, 0.12)), outline(wall, colors.line), cube, water, at(line(ring, colors.line, true), 0, floor + start, 0), grown, name, at(label(`${L} cm`, colors), 0, floor - 0.16, b / 2 + 0.1), at(label(`${B} cm`, colors), l / 2 + 0.2, floor - 0.1, 0));
    return { from: [0.7, 0.4, 1.6], update(amount) {
      const bottom = floor + (1 - amount) * (h + 0.3), area = l * b, still = floor + start;
      // Where the water settles depends on how deep the cube already is.
      const partly = (still * area - bottom * a * a) / (area - a * a), level = bottom >= still ? still : partly <= bottom + a ? partly : still + a ** 3 / area;
      cube.position.y = bottom + a / 2; water.scale.y = level - floor; water.position.y = floor + water.scale.y / 2;
      at(grown, l / 2 + 0.3, level, b / 2); grown.visible = level - still > rise * 0.98; at(name, 0, bottom + a + 0.15, 0);
    } };
  },
};

/** An n × n × n cube made of small cubes that can move apart. With paint, the outer faces are coloured. */
function cubelets(n, { group, colors }, { paint, spread }) {
  const total = n ** 3, unit = 2 / n, matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), position = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  const cells = Array.from({ length: total }, (_, index) => { const cell = [index % n, Math.floor(index / n) % n, Math.floor(index / (n * n))]; const outside = cell.flatMap((value, axis) => [...(value === 0 ? [[axis, -1]] : []), ...(value === n - 1 ? [[axis, 1]] : [])]); return { cell, outside }; });
  const geometry = new THREE.BoxGeometry(unit * 0.97, unit * 0.97, unit * 0.97);
  const solid = new THREE.InstancedMesh(geometry, matte({ color: paint ? "#e7c79b" : "#ffffff" }), total);
  const ghost = new THREE.InstancedMesh(geometry, matte({ color: colors.soft, transparent: true, opacity: 0.07, depthWrite: false }), total);
  const sheets = paint && new THREE.InstancedMesh(new THREE.PlaneGeometry(unit * 0.97, unit * 0.97), matte({ color: paint }), 6 * n * n);
  if (!paint) cells.forEach(({ cell }, index) => solid.setColorAt(index, new THREE.Color((cell[0] + cell[1] + cell[2]) % 2 ? "#60a5fa" : "#2563eb")));
  const meshes = [solid, ghost, sheets].filter(Boolean);
  meshes.forEach((mesh) => { mesh.frustumCulled = false; }); group.add(...meshes);
  const turns = [0, 1, 2].map((axis) => [-1, 1].map((sign) => new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3().setComponent(axis, sign))));
  return { from: [1.1, 0.85, 1.4], update(amount, mode) {
    const gaps = spread(amount), counts = [0, 0, 0];
    for (const { cell, outside } of cells) {
      cell.forEach((value, axis) => position.setComponent(axis, (value - (n - 1) / 2) * unit * (1 + gaps[axis] * 0.75)));
      const chosen = !paint || mode === undefined || outside.length === Number(mode);
      matrix.compose(position, rotation, one);
      if (chosen) solid.setMatrixAt(counts[0]++, matrix); else ghost.setMatrixAt(counts[1]++, matrix);
      if (paint && chosen) for (const [axis, sign] of outside) { const spot = position.clone(); spot.setComponent(axis, spot.getComponent(axis) + sign * unit * 0.49); matrix.compose(spot, turns[axis][sign > 0 ? 1 : 0], one); sheets.setMatrixAt(counts[2]++, matrix); }
    }
    meshes.forEach((mesh) => { mesh.count = counts[[solid, ghost, sheets].indexOf(mesh)]; mesh.instanceMatrix.needsUpdate = true; mesh.boundingBox = mesh.boundingSphere = null; });
  } };
}

/** Six faces joined along their edges. They lie flat at 0 and close into a box at 1, printed side outwards. */
function foldable({ group, colors }, { strip, root, left, right, paint, small }) {
  const hinges = [], faces = new Map();
  const face = (item, parent) => {
    const [w, d] = item.size, tint = paint(item.name, item), sheet = new THREE.PlaneGeometry(w, d), middle = new THREE.Group();
    const map = picture([Math.round(256 * Math.min(1, w / d)), Math.round(256 * Math.min(1, d / w))].map((value) => Math.max(value, 48)), (g, width, height) => {
      g.fillStyle = tint || "#f8fafc"; g.fillRect(0, 0, width, height); g.fillStyle = tint ? "#ffffff" : "#0f172a"; g.textAlign = "center"; g.textBaseline = "middle";
      const upright = small && height > width * 1.4; if (upright) { g.translate(width / 2, height / 2); g.rotate(-HALF); g.translate(-height / 2, -width / 2); }
      const [along, across] = upright ? [height, width] : [width, height]; g.font = small ? `600 ${Math.min(across * 0.6, along / (item.name.length * 0.6))}px system-ui, sans-serif` : "600 150px system-ui, sans-serif"; g.fillText(item.name, along / 2, across / 2 + 4);
    });
    const front = new THREE.Mesh(sheet, matte({ map })), back = new THREE.Mesh(sheet, matte({ color: colors.face, side: THREE.BackSide })), edge = outline(sheet, colors.line);
    for (const part of [front, back, edge]) { part.rotation.x = -HALF; middle.add(part); }
    if (!faces.has(item.name)) faces.set(item.name, middle);
    parent.add(middle); return middle;
  };
  const join = (parent, size, item, axis, sign) => {
    const hinge = new THREE.Group(), reach = axis === "x" ? 1 : 0;
    hinge.position.setComponent(axis === "x" ? 0 : 2, sign * size[reach ? 0 : 1] / 2); parent.add(hinge);
    const middle = face(item, hinge); middle.position.setComponent(axis === "x" ? 0 : 2, sign * item.size[reach ? 0 : 1] / 2);
    hinges.push((angle) => { if (axis === "x") hinge.rotation.z = -sign * angle; else hinge.rotation.x = sign * angle; }); return middle;
  };
  const base = face(strip[root], group);
  for (let index = root + 1, parent = base; index < 4; index++) parent = join(parent, strip[index - 1].size, strip[index], "z", 1);
  for (let index = root - 1, parent = base; index >= 0; index--) parent = join(parent, strip[index + 1].size, strip[index], "z", -1);
  join(base, strip[root].size, left, "x", -1); join(base, strip[root].size, right, "x", 1);
  return { from: [0.55, 1.25, 1.25], follow: true, update(amount) { hinges.forEach((turn) => turn(HALF * amount)); }, facing(name) { group.updateMatrixWorld(true); const out = new THREE.Vector3(0, 1, 0).applyQuaternion(faces.get(name).getWorldQuaternion(new THREE.Quaternion())); return out.add(new THREE.Vector3(0.45, 0.4, 0.5)).toArray(); } };
}

/** Draws one solid. It only renders when something changes, so an open model costs nothing while the reader thinks. */
export class SolidScene {
  constructor(container, solid, { dark = false, still = false, onAmount } = {}) {
    this.container = container; this.still = still; this.onAmount = onAmount; this.amount = 0; this.frame = 0; this.motion = 0;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // "pan-y" lets a finger still scroll the page over the model.
    this.renderer.domElement.style.cssText = "display:block;width:100%;height:100%;cursor:grab";
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene(); this.group = new THREE.Group();
    const sun = new THREE.DirectionalLight("#ffffff", 2); sun.position.set(2, 4, 3);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100); this.camera.add(at(new THREE.DirectionalLight("#ffffff", 1), 0, 0, 1));
    this.scene.add(this.group, new THREE.AmbientLight("#ffffff", 1.3), sun, this.camera);
    this.model = BUILD[solid.kind](solid, { group: this.group, colors: dark ? DARK : LIGHT });
    this.mode = this.model.look ? undefined : this.model.mode;
    this.center = new THREE.Vector3();
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableZoom = this.controls.enablePan = false; this.renderer.domElement.style.touchAction = "pan-y";
    this.controls.addEventListener("change", () => { this.direction = this.camera.position.clone().sub(this.controls.target).normalize(); this.draw(); });
    this.direction = new THREE.Vector3(...this.model.from).normalize();
    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(container);
    this.measure([0, 0.5, 1]); this.setAmount(0); this.resize();
  }
  /** The space the model takes up at these slider positions. */
  measure(amounts) {
    this.bounds = new THREE.Box3();
    const part = new THREE.Box3();
    for (const amount of amounts) { if (amount !== this.amount) this.model.update(amount); this.group.updateMatrixWorld(true); this.group.traverse((object) => { if (object.geometry && object.visible && !object.isSprite) this.bounds.union(part.setFromObject(object)); }); }
    this.bounds.getCenter(this.center);
  }
  resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false); this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
    this.fit();
  }
  /** Moves the camera as close as possible while the model still fits when it is turned all the way round. */
  fit() {
    const tall = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), wide = tall * this.camera.aspect, size = this.bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const start = new THREE.Vector3(...this.model.from).normalize(), up = new THREE.Vector3(0, 1, 0), corner = new THREE.Vector3();
    this.distance = 0;
    for (let step = 0; step < 24; step++) {
      const back = start.clone().applyAxisAngle(up, step * Math.PI / 12), right = up.clone().cross(back).normalize(), above = back.clone().cross(right);
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
        corner.set(x * size.x, y * size.y, z * size.z);
        this.distance = Math.max(this.distance, corner.dot(back) + 1.14 * Math.max(Math.abs(corner.dot(right)) / wide, Math.abs(corner.dot(above)) / tall));
      }
    }
    this.place(this.direction);
  }
  place(direction) { this.direction = direction; this.controls.target.copy(this.center); this.camera.position.copy(this.center).addScaledVector(direction, this.distance); this.controls.update(); this.draw(); }
  draw() { this.frame ||= requestAnimationFrame(() => { this.frame = 0; this.renderer.render(this.scene, this.camera); }); }
  setAmount(amount) { this.amount = amount; this.model.update(amount, this.mode); this.onAmount?.(amount); if (this.model.follow) { this.measure([amount]); this.fit(); } else this.draw(); }
  animate(duration, step) {
    cancelAnimationFrame(this.motion);
    if (this.still) { step(1); return; }
    const started = performance.now();
    const tick = (now) => { const part = clamp((now - started) / duration); step(ease(part)); if (part < 1) this.motion = requestAnimationFrame(tick); };
    this.motion = requestAnimationFrame(tick);
  }
  /** Shows the whole movement once. Touching the slider stops it. */
  play() { this.animate(1800, (part) => this.setAmount(part)); }
  stop() { cancelAnimationFrame(this.motion); }
  setMode(mode) {
    if (!this.model.look) { this.mode = mode; this.setAmount(this.amount); return; }
    this.stop(); if (this.model.needsEnd) this.setAmount(1);
    const look = this.model.look[mode], to = new THREE.Vector3(...(typeof look === "function" ? look() : look)).normalize();
    const from = this.direction.clone(), turn = new THREE.Quaternion().setFromUnitVectors(from, to), none = new THREE.Quaternion();
    this.animate(700, (part) => this.place(from.clone().applyQuaternion(none.clone().slerp(turn, part))));
  }
  turn(angle) { this.stop(); const from = this.direction.clone(); this.animate(300, (part) => this.place(from.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle * part))); }
  dispose() {
    this.stop(); cancelAnimationFrame(this.frame); this.frame = 1; this.observer.disconnect(); this.controls.dispose();
    this.scene.traverse((object) => { object.geometry?.dispose(); for (const material of [object.material].flat()) { material?.map?.dispose(); material?.dispose(); } if (object.isInstancedMesh) object.dispose(); });
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
