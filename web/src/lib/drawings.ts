/**
 * The sample's pictures. Illustrations on purpose, so that nobody takes them for
 * someone's home. Before and after share one scene, so only the damage differs.
 */
export type Drawing = 'room-in' | 'room-out' | 'room-tenant' | 'tap-in' | 'tap-out'

const FILE_NAMES: Record<Drawing, string> = {
  'room-in': 'sample-living-room-move-in.svg',
  'room-out': 'sample-living-room-move-out.svg',
  'room-tenant': 'sample-picture-hole-close-up.svg',
  'tap-in': 'sample-kitchen-tap-move-in.svg',
  'tap-out': 'sample-kitchen-tap-move-out.svg',
}

const line = (d: string, color: string, width: number) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`

/** An empty living room: the wall on the left is the one that changes. */
const room = (wall: string) => `
<rect width="480" height="360" fill="#e9e1cf"/>
<path d="M0 0h480v22H0z" fill="#f7f4ec"/><path d="M0 22h480v5H0z" fill="#d5cab2"/>
<path d="M0 268h480v92H0z" fill="#b98d62"/>
${line('M0 292h480M0 322h480', '#a3784f', 2)}
${line('M70 268 40 292M190 268l-14 24M310 268l4 24M420 268l22 24M120 292l-34 30M260 292v30M380 292l24 30M50 322 6 360M190 322l-18 38M330 322l12 38M450 322l30 32', '#a3784f', 2)}
<path d="m262 292 150 0 44 68H236z" fill="#f3d9a4" opacity=".45"/>
<path d="M0 252h480v16H0z" fill="#fbfaf6"/><path d="M0 266h480v3H0z" fill="#8c6844"/>
<path d="M276 58h148v140H276z" fill="#fff"/>
<path d="M286 68h128v120H286z" fill="#bfdcec"/>
<path d="M286 150h26v-22h24v14h20v-30h26v24h32v52H286z" fill="#93b6c9"/>
<path d="M286 172q30-18 62-4t66-6v26H286z" fill="#7da37c"/>
<path d="M346 58h8v140h-8zM276 120h148v6H276z" fill="#fff"/>
<path d="M268 196h164v10H268z" fill="#fff"/><path d="M268 206h164v3H268z" fill="#c9bea5"/>
<path d="M256 46h188v6H256z" fill="#6d7a83"/>
<path d="M260 50h26q-2 90-14 156h-14q6-80 2-156zM440 50h-26q2 90 14 156h14q-6-80-2-156z" fill="#d8876a"/>
${line('M270 54q0 80-6 148M430 54q0 80 6 148', '#bd6d52', 2)}
<rect x="300" y="216" width="100" height="34" rx="3" fill="#fff"/>
${line('M312 221v24M324 221v24M336 221v24M348 221v24M360 221v24M372 221v24M384 221v24', '#cfd5d8', 4)}
${wall}
<rect x="204" y="222" width="24" height="17" rx="2.5" fill="#fff" stroke="#c9bea5" stroke-width="1.5"/>
<circle cx="212" cy="230.500" r="1.800" fill="#6d7a83"/><circle cx="220" cy="230.500" r="1.800" fill="#6d7a83"/>`

/** A nail hole with the plaster chipped off around it. */
const hole = (x: number, y: number) => `<g transform="translate(${x} ${y})">
<path d="m-15-4 7-10 12-3 11 8 2 11-8 10-13 3-10-8z" fill="#fdfcf8" stroke="#a79878" stroke-width="1.500"/>
<circle r="5.500" fill="#3b3427"/>
${line('m12-10 12-10 3-9M-10 11l-9 13 2 9M13 7l14 6', '#7c6e54', 2)}</g>`

const WALL_AFTER = `
<path d="M44 70h74v92H44zM146 92h66v58h-66z" fill="#f4eee0"/>
${line('M44 70h74v92H44zM146 92h66v58h-66z', '#cbbd9d', 2)}
${hole(81, 76)}${hole(179, 98)}
<path d="M26 206q40-16 92-4t92-8" fill="none" stroke="#5e5443" stroke-width="7" stroke-linecap="round" opacity=".7"/>
<path d="M54 226q34-10 74 0M150 214l34 8" fill="none" stroke="#5e5443" stroke-width="5" stroke-linecap="round" opacity=".55"/>`

const CLOSE_UP = `
<rect width="480" height="360" fill="#e9e1cf"/>
<path d="M96 0v360H0V0z" fill="#f4eee0"/>${line('M96 0v360', '#cbbd9d', 3)}
<g transform="translate(236 150) scale(1.500)">
<path d="m-15-4 7-10 12-3 11 8 2 11-8 10-13 3-10-8z" fill="#fdfcf8" stroke="#a79878"/>
<circle r="5.500" fill="#3b3427"/>${line('m12-10 9-7', '#7c6e54', 1.5)}</g>
<path d="M120 226h330v62H120z" fill="#f2c14e"/><path d="M120 226h330v6H120z" fill="#d9a532"/>
${line('M140 232v26M170 232v16M200 232v16M230 232v26M260 232v16M290 232v16M320 232v26M350 232v16M380 232v16M410 232v26M440 232v16', '#4a3b14', 3)}
<g font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="#4a3b14"><text x="134" y="280">0</text><text x="224" y="280">1</text><text x="314" y="280">2</text><text x="396" y="280">3 cm</text></g>`

const TILES = Array.from({ length: 4 }, (_, row) =>
  Array.from({ length: 8 }, (_, column) => {
    const shade = (row * 3 + column * 5) % 7 === 0 ? '#d3e2e0' : '#e3edeb'
    return `<rect x="${column * 62 - 8}" y="${row * 56 + 2}" width="58" height="52" rx="3" fill="${shade}"/>`
  }).join(''),
).join('')

/** The kitchen sink, seen from the front. The lever on the right is what breaks. */
const kitchen = (lever: string, front: string) => `
<rect width="480" height="360" fill="#c6d6d4"/>${TILES}
<path d="M0 226h480v26H0z" fill="#d9cbb6"/><path d="M0 252h480v7H0z" fill="#b7a58a"/><path d="M0 259h480v101H0z" fill="#46606b"/>
${line('M150 272v88M330 272v88', '#3a515b', 4)}
<rect x="120" y="290" width="22" height="6" rx="3" fill="#c3ccd0"/><rect x="338" y="290" width="22" height="6" rx="3" fill="#c3ccd0"/>
<path d="M112 224h256l-16 22H128z" fill="#aeb9be"/><path d="M126 228h228l-10 14H136z" fill="#7f8d94"/>
<path d="M400 226v-40q0-6 6-6h4v-12h16v12h4q6 0 6 6v40z" fill="#6fae8f"/><path d="M404 196h28v18h-28z" fill="#f7f4ec"/>
<path d="M36 226h52l-6-30H42z" fill="#c8704f"/>
<path d="M62 198q-34-20-30-52 26 12 30 44 0-42 24-58 10 34-16 62z" fill="#5d8f5b"/>
<rect x="222" y="212" width="52" height="14" rx="4" fill="#8f9ca3"/>
<path d="M236 214V128q0-50-46-50t-46 46v18h20v-18q0-27 26-27t26 31v86z" fill="#b9c4c9"/>
<path d="M243 214V126q0-55-53-55" fill="none" stroke="#eef2f4" stroke-width="4" stroke-linecap="round"/>
<rect x="140" y="138" width="28" height="10" rx="3" fill="#8f9ca3"/>
<rect x="232" y="164" width="34" height="24" rx="5" fill="#8f9ca3"/>
${lever}${front}`

const LEVER_ON = `<path d="M262 170l48-24q9-4 12 3t-5 11l-49 23z" fill="#b9c4c9" stroke="#8f9ca3" stroke-width="2"/>`
const LEVER_OFF = `
<path d="m264 166 9-5-2 9 8 0-7 6 5 7-12 1z" fill="#3b4a51"/>
<g transform="translate(300 214) rotate(14)"><path d="M0-7l50-1q9 1 9 8t-9 8L0 7l5-5-7-3z" fill="#b9c4c9" stroke="#5f6e75" stroke-width="2.500"/></g>`
const DRY = ''
const LEAK = `
<path d="M282 162q26-22 44-4M280 172q34-8 48 16M276 182q22 6 26 26" fill="none" stroke="#2f86c1" stroke-width="5" stroke-linecap="round" stroke-dasharray="11 9"/>
<path d="M150 154q-10 16 0 21 10-5 0-21zM156 190q-9 15 0 20 9-5 0-20z" fill="#2f86c1"/>
<path d="M196 232q70-14 176-2 34 6 12 16-24 7-60 6 6 20-4 38-10 8-14-4 0-20-8-34-60 2-94-6-24-8-8-14z" fill="#4fa3d8" opacity=".9"/>
<path d="M230 234q50-6 90-2" fill="none" stroke="#d5ecf9" stroke-width="4" stroke-linecap="round"/>`

const DRAWINGS: Record<Drawing, string> = {
  'room-in': room(''),
  'room-out': room(WALL_AFTER),
  'room-tenant': CLOSE_UP,
  'tap-in': kitchen(LEVER_ON, DRY),
  'tap-out': kitchen(LEVER_OFF, LEAK),
}

const svgOf = (drawing: Drawing) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360" width="960" height="720">${DRAWINGS[drawing]}</svg>`.replace(
    /\n/g,
    '',
  )

export function drawingFile(drawing: Drawing): File {
  return new File([svgOf(drawing)], FILE_NAMES[drawing], { type: 'image/svg+xml' })
}

export const drawingUrl = (drawing: Drawing) =>
  `data:image/svg+xml,${encodeURIComponent(svgOf(drawing))}`
