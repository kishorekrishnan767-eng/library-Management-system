import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

/** Everything printed on the books is drawn on canvases, so there are no image files to load. */

const GILT = "#e3c27a";
const SERIF = "Georgia, 'Times New Roman', serif";

function draw(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void, color = true) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Woven grain, used as a bump map on the bindings. */
export function clothTexture() {
  const texture = draw(256, 256, (ctx) => {
    const image = ctx.createImageData(256, 256);
    for (let i = 0; i < image.data.length; i += 4) {
      const x = (i / 4) % 256;
      const y = Math.floor(i / 4 / 256);
      const value = 128 + (x % 3 === 0 ? 26 : 0) + (y % 3 === 0 ? 26 : 0) + (Math.random() - 0.5) * 90;
      image.data.set([value, value, value, 255], i);
    }
    ctx.putImageData(image, 0, 0);
  }, false);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

/** The stacked leaves seen from the side. `vertical` picks which way the lines run. */
export function pageEdgeTexture(vertical: boolean) {
  return draw(256, 256, (ctx) => {
    ctx.fillStyle = "#efe5cf";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 3) {
      ctx.fillStyle = `rgba(120, 96, 60, ${0.12 + Math.random() * 0.3})`;
      if (vertical) ctx.fillRect(i, 0, 1, 256);
      else ctx.fillRect(0, i, 256, 1);
    }
  });
}

/** Gilt lettering along the spine, with raised bands at both ends. Reads left to right when the book lies flat. */
export function spineTexture(color: string, title: string, thickness: number, length: number) {
  const width = Math.round(thickness * 1.2 * 340);
  const height = Math.round(length * 340);
  return draw(width, height, (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = GILT;
    for (const at of [0.07, 0.095, 0.17, 0.83, 0.905, 0.93]) ctx.fillRect(0, height * at, width, 5);
    ctx.translate(width / 2, height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(width * 0.3)}px ${SERIF}`;
    ctx.fillText(title.toUpperCase(), 0, 0, height * 0.6);
  });
}

/** Gilt frame and title for the front board, on a transparent ground. */
export function coverTexture(title: string) {
  return draw(512, 720, (ctx) => {
    ctx.strokeStyle = ctx.fillStyle = GILT;
    ctx.lineWidth = 6;
    ctx.strokeRect(34, 34, 444, 652);
    ctx.lineWidth = 2;
    ctx.strokeRect(50, 50, 412, 620);
    ctx.textAlign = "center";
    ctx.font = `600 50px ${SERIF}`;
    ctx.fillText(title.toUpperCase(), 256, 250, 370);
    ctx.fillRect(176, 285, 160, 3);
    ctx.font = `90px ${SERIF}`;
    ctx.fillText("❦", 256, 450);
  });
}

function paper(ctx: CanvasRenderingContext2D, side: "left" | "right") {
  ctx.fillStyle = "#f6efdd";
  ctx.fillRect(0, 0, 512, 720);
  // Shade falling into the gutter.
  const gutter = side === "left" ? ctx.createLinearGradient(512, 0, 432, 0) : ctx.createLinearGradient(0, 0, 80, 0);
  gutter.addColorStop(0, "rgba(90, 66, 30, 0.34)");
  gutter.addColorStop(1, "rgba(90, 66, 30, 0)");
  ctx.fillStyle = gutter;
  ctx.fillRect(0, 0, 512, 720);
  ctx.fillStyle = "#2f2a22";
  ctx.textAlign = "center";
}

function wrap(ctx: CanvasRenderingContext2D, text: string, y: number, lineHeight: number) {
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > 380) {
      ctx.fillText(line, 256, y);
      y += lineHeight;
      line = word;
    } else line = next;
  }
  ctx.fillText(line, 256, y);
}

/** S. R. Ranganathan's Five Laws of Library Science (1931). */
const LAWS = [
  ["First law", "Books are for use."],
  ["Second law", "Every reader his or her book."],
  ["Third law", "Every book its reader."],
  ["Fourth law", "Save the time of the reader."],
  ["Fifth law", "The library is a growing organism."],
];

/** Six pages, read as three spreads: a title page, then one law to a page. */
export function pageTextures() {
  const title = draw(512, 720, (ctx) => {
    paper(ctx, "left");
    ctx.font = `600 46px ${SERIF}`;
    ctx.fillText("The Five Laws", 256, 270);
    ctx.fillText("of Library Science", 256, 328);
    ctx.fillRect(196, 372, 120, 2);
    ctx.font = `italic 30px ${SERIF}`;
    ctx.fillText("S. R. Ranganathan, 1931", 256, 430);
  });
  const laws = LAWS.map(([heading, law], index) => draw(512, 720, (ctx) => {
    paper(ctx, index % 2 === 0 ? "right" : "left");
    ctx.font = `28px ${SERIF}`;
    ctx.fillText(heading.toUpperCase(), 256, 220);
    ctx.fillRect(226, 250, 60, 2);
    ctx.font = `italic 48px ${SERIF}`;
    wrap(ctx, law, 340, 62);
    ctx.font = `22px ${SERIF}`;
    ctx.fillText(String(index + 2), 256, 662);
  }));
  return [title, ...laws];
}
