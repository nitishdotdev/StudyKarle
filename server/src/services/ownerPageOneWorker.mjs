// Runs only in a separate, bounded subprocess with no runtime credentials.
// Input is one complete, version-verified PDF (bounded upstream); stdout is
// only a sanitized raster of page 1. Never execute document JavaScript/actions.
import { loadImage, createCanvas, DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
globalThis.DOMMatrix ??= DOMMatrix;
globalThis.ImageData ??= ImageData;
globalThis.Path2D ??= Path2D;
const MAX_INPUT = 6 * 1024 * 1024;
const MAX_OUTPUT = 8 * 1024;
const TARGET = 1024;

function stripCanvasMetadata(encoded) {
  // The canvas encoder may add its own ICC profile. Keep exactly one static
  // opaque VP8/VP8L frame; no source or encoder metadata, alpha or animation.
  if(encoded.length<20 || encoded.toString("ascii",0,4)!=="RIFF" ||
      encoded.toString("ascii",8,12)!=="WEBP" || encoded.readUInt32LE(4)!==encoded.length-8) throw Error("Raster format");
  let frame, offset=12;
  while(offset+8<=encoded.length){
    const tag=encoded.toString("ascii",offset,offset+4),length=encoded.readUInt32LE(offset+4);
    const end=offset+8+length+(length%2);
    if(end>encoded.length)throw Error("Raster length");
    if(tag==="VP8 "||tag==="VP8L"){
      if(frame)throw Error("Multiple raster frames");
      frame=encoded.subarray(offset,end);
    } else if(!["VP8X","ICCP","EXIF","XMP "].includes(tag))throw Error("Unsupported raster chunk");
    offset=end;
  }
  if(!frame||offset!==encoded.length)throw Error("Missing frame");
  const header=Buffer.alloc(12);header.write("RIFF");header.writeUInt32LE(4+frame.length,4);header.write("WEBP",8);
  return Buffer.concat([header,frame]);
}
function output(canvas) {
    // PDF.js may omit an oversized scan while reporting a successful render.
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.min(pixels[i], pixels[i+1], pixels[i+2]) < 235) ink++;
    }
    if (ink < 8) throw Error("Empty page");
    // Prefer a readable thumbnail close to 1 KiB. Try progressively lower
    // WebP quality, then a 96px-wide thumbnail. Never invent a size or replace
    // the page with a blank image; the strict encoded ceiling is 8 KiB.
    let image = stripCanvasMetadata(canvas.toBuffer("image/webp", 40));
    for (const quality of [20, 8]) {
      if (image.length <= TARGET) break;
      const candidate = stripCanvasMetadata(canvas.toBuffer("image/webp", quality));
      if (candidate.length < image.length) image = candidate;
    }
    if (image.length > TARGET && canvas.width > 96) {
      const factor = 96 / canvas.width;
      const smaller = createCanvas(96,Math.max(1,Math.round(canvas.height*factor)));
      smaller.getContext("2d").drawImage(canvas,0,0,smaller.width,smaller.height);
      const candidate=stripCanvasMetadata(smaller.toBuffer("image/webp",15));
      if (candidate.length < image.length) image=candidate;
    }
    if (!image.length || image.length > MAX_OUTPUT) throw Error("Raster exceeds budget");
    process.stdout.write(image);
}

async function run() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.byteLength;
    if (size > MAX_INPUT) throw Error("Input too large");
    chunks.push(chunk);
  }
  const data = new Uint8Array(Buffer.concat(chunks, size));
  if (process.argv[2] === "raster") {
    if (size > 512 * 1024) throw Error("Oversized raster");
    const image = await loadImage(Buffer.from(data));
    if (!image.width || !image.height || image.width * image.height > 1048576) throw Error("Invalid raster");
    const scale = Math.min(1, 160 / image.width, 240 / image.height);
    const canvas = createCanvas(Math.ceil(image.width * scale), Math.ceil(image.height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    output(canvas);
    return;
  }
  if (size < 8 || Buffer.from(data.subarray(0, 5)).toString() !== "%PDF-") throw Error("Unsupported document");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data, isEvalSupported: false, enableXfa: false, disableFontFace: true,
    useSystemFonts: false, disableAutoFetch: true, stopAtErrors: true,
    useWorkerFetch: false, maxImageSize: 1_048_576, canvasMaxAreaInBytes: 8 * 1024 * 1024,
  });
  let pdf;
  try {
    pdf = await task.promise;
    if (pdf.numPages < 1 || pdf.numPages > 250) throw Error("Unsupported page count");
    const page = await pdf.getPage(1);
    const initial = page.getViewport({ scale: 1 });
    if (!Number.isFinite(initial.width) || !Number.isFinite(initial.height) ||
        initial.width < 1 || initial.height < 1 || initial.width > 20_000 || initial.height > 20_000) {
      throw Error("Unsupported geometry");
    }
    const viewport = page.getViewport({ scale: Math.min(160 / initial.width, 240 / initial.height, 1) });
    const canvas = createCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0 }).promise;
    page.cleanup();
    output(canvas);
  } finally {
    if (pdf) await pdf.destroy(); else await task.destroy();
  }
}
// pdf.js may warn about a damaged PDF; suppress all stdout logs and never
// forward provider/document detail to the application. Only raster stdout is used.
console.log = console.warn = console.error = () => {};
run().catch(() => { process.exitCode = 1; });
