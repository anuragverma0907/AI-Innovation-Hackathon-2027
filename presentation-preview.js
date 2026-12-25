import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const execFileAsync = promisify(execFile);
const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const pendingConversions = new Map();
let conversionQueue = Promise.resolve();

function enqueue(task) {
  const run = conversionQueue.then(task, task);
  conversionQueue = run.catch(() => {});
  return run;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function decodeXmlEntities(value) {
  return String(value ?? "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function readZipEntries(buffer) {
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error("Invalid PPTX archive (missing ZIP directory).");

  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map();
  let offset = centralDirOffset;

  for (let index = 0; index < entryCount && offset + 46 <= buffer.length; index++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const compressionMethod = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const fileName = buffer.toString("utf8", offset + 46, offset + 46 + fileNameLength);
    offset += 46 + fileNameLength + extraLength + commentLength;

    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;
    const localNameLength = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) continue;

    const raw = buffer.subarray(dataStart, dataEnd);
    entries.set(fileName, () => {
      if (compressionMethod === 0) return raw;
      if (compressionMethod === 8) return zlib.inflateRawSync(raw);
      throw new Error(`Unsupported ZIP compression method ${compressionMethod} for ${fileName}`);
    });
  }
  return entries;
}

function mimeForMedia(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".gif") return "image/gif";
  if (ext === ".webp") return "image/webp";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".bmp") return "image/bmp";
  return "";
}

function parseRelationships(xml) {
  const map = new Map();
  const relRegex = /<Relationship\b([^>]*?)\/?>/g;
  let match;
  while ((match = relRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const id = /\bId="([^"]+)"/.exec(attrs)?.[1];
    const target = /\bTarget="([^"]+)"/.exec(attrs)?.[1];
    if (id && target) map.set(id, target);
  }
  return map;
}

function extractSlideContent(slideXml, relsMap, entries) {
  const blocks = [];
  const shapeRegex = /<p:sp\b[\s\S]*?<\/p:sp>/g;
  let shapeMatch;
  while ((shapeMatch = shapeRegex.exec(slideXml)) !== null) {
    const shapeXml = shapeMatch[0];
    const phType = /<p:ph\b[^>]*\btype="([^"]+)"/.exec(shapeXml)?.[1] || "";
    const isTitle = ["title", "ctrTitle"].includes(phType);
    const isSubtitle = phType === "subTitle";

    const paragraphs = [];
    const pRegex = /<a:p\b[\s\S]*?<\/a:p>/g;
    let pMatch;
    while ((pMatch = pRegex.exec(shapeXml)) !== null) {
      const pXml = pMatch[0];
      const level = Number(/\blvl="(\d+)"/.exec(pXml)?.[1] || 0);
      const hasBullet = /<a:buChar\b|<a:buAutoNum\b/.test(pXml) && !/<a:buNone\b/.test(pXml);
      const tokens = [];
      const tokenRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/>/g;
      let tokenMatch;
      while ((tokenMatch = tokenRegex.exec(pXml)) !== null) {
        if (tokenMatch[1] !== undefined) tokens.push(decodeXmlEntities(tokenMatch[1]));
        else tokens.push("\n");
      }
      const text = tokens.join("").replace(/\s+\n/g, "\n").trim();
      if (text) paragraphs.push({ text, level, hasBullet });
    }
    if (paragraphs.length) blocks.push({ isTitle, isSubtitle, paragraphs });
  }

  // Fallback for text in grouped shapes or tables if no <p:sp> blocks matched
  if (!blocks.length) {
    const allTexts = [];
    const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
    let m;
    while ((m = tRegex.exec(slideXml)) !== null) {
      const t = decodeXmlEntities(m[1]).trim();
      if (t) allTexts.push(t);
    }
    if (allTexts.length) {
      blocks.push({ isTitle: false, isSubtitle: false, paragraphs: allTexts.map(text => ({ text, level: 0, hasBullet: false })) });
    }
  }

  const images = [];
  const seenTargets = new Set();
  const blipRegex = /<a:blip\b[^>]*\br:embed="([^"]+)"/g;
  let blipMatch;
  while ((blipMatch = blipRegex.exec(slideXml)) !== null) {
    const target = relsMap.get(blipMatch[1]);
    if (!target) continue;
    const normalized = target.startsWith("/")
      ? path.posix.normalize(target.slice(1))
      : path.posix.normalize(path.posix.join("ppt/slides", target));
    if (seenTargets.has(normalized)) continue;
    seenTargets.add(normalized);
    const reader = entries.get(normalized);
    const mime = mimeForMedia(normalized);
    if (!reader || !mime) continue;
    try {
      const dataUri = `data:${mime};base64,${reader().toString("base64")}`;
      images.push({ name: path.posix.basename(normalized), dataUri });
    } catch {
      // Skip unreadable media entries
    }
  }

  return { blocks, images };
}

export function renderPptxToHtml(pptxPath, title = "Presentation Preview") {
  const entries = readZipEntries(fs.readFileSync(pptxPath));
  const slideEntries = Array.from(entries.keys())
    .map(name => ({ name, match: /^ppt\/slides\/slide(\d+)\.xml$/i.exec(name) }))
    .filter(item => item.match)
    .sort((a, b) => Number(a.match[1]) - Number(b.match[1]));

  if (!slideEntries.length) throw new Error("No slides found inside the PPTX file.");

  const slidesHtml = slideEntries.map(({ name, match }) => {
    const slideNumber = Number(match[1]);
    const slideXml = entries.get(name)().toString("utf8");
    const relsPath = `ppt/slides/_rels/slide${slideNumber}.xml.rels`;
    const relsMap = entries.has(relsPath) ? parseRelationships(entries.get(relsPath)().toString("utf8")) : new Map();
    const { blocks, images } = extractSlideContent(slideXml, relsMap, entries);

    const blocksHtml = blocks.map(block => {
      if (block.isTitle) {
        return `<h2 class="slide-title">${block.paragraphs.map(p => escapeHtml(p.text).replaceAll("\n", "<br>")).join("<br>")}</h2>`;
      }
      if (block.isSubtitle) {
        return `<p class="slide-subtitle">${block.paragraphs.map(p => escapeHtml(p.text).replaceAll("\n", "<br>")).join("<br>")}</p>`;
      }
      return `<div class="slide-body">${block.paragraphs.map(p => {
        const cls = p.hasBullet || p.level > 0 ? "bullet" : "para";
        const pad = Math.min(p.level, 4) * 18;
        return `<p class="${cls}" style="margin-left:${pad}px">${escapeHtml(p.text).replaceAll("\n", "<br>")}</p>`;
      }).join("")}</div>`;
    }).join("");

    const imagesHtml = images.length
      ? `<div class="slide-media">${images.map(img => `<img src="${img.dataUri}" alt="${escapeHtml(img.name)}" loading="lazy">`).join("")}</div>`
      : "";

    return `<section class="slide-card">
      <div class="slide-meta"><span>Slide ${slideNumber} of ${slideEntries.length}</span></div>
      <div class="slide-content${images.length ? " has-media" : ""}">
        <div class="slide-text">${blocksHtml || '<p class="empty-note">Visual slide (no extractable text)</p>'}</div>
        ${imagesHtml}
      </div>
    </section>`;
  }).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #0f172a; color: #e2e8f0; line-height: 1.5; }
  .banner { max-width: 980px; margin: 0 auto 18px; padding: 10px 14px; border-radius: 10px; background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.3); color: #bae6fd; font-size: 13px; }
  .deck { max-width: 980px; margin: 0 auto; display: grid; gap: 20px; }
  .slide-card { background: #ffffff; color: #0f172a; border-radius: 14px; overflow: hidden; box-shadow: 0 12px 32px rgba(2, 6, 23, 0.45); border: 1px solid #cbd5e1; }
  .slide-meta { display: flex; justify-content: space-between; align-items: center; padding: 10px 18px; background: #f1f5f9; border-bottom: 1px solid #e2e8f0; font-size: 12px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #475569; }
  .slide-content { padding: 24px 28px; display: grid; gap: 20px; }
  .slide-content.has-media { grid-template-columns: minmax(0, 1.25fr) minmax(200px, 0.9fr); align-items: start; }
  @media (max-width: 720px) { .slide-content.has-media { grid-template-columns: 1fr; } }
  .slide-title { margin: 0 0 12px; font-size: 22px; line-height: 1.25; color: #0f172a; }
  .slide-subtitle { margin: 0 0 14px; font-size: 15px; color: #475569; font-weight: 500; }
  .slide-body p { margin: 0 0 8px; font-size: 14.5px; color: #1e293b; }
  .slide-body p.bullet { position: relative; padding-left: 16px; }
  .slide-body p.bullet::before { content: "•"; position: absolute; left: 2px; color: #2563eb; font-weight: 700; }
  .slide-media { display: grid; gap: 12px; }
  .slide-media img { width: 100%; max-height: 360px; object-fit: contain; border-radius: 8px; border: 1px solid #e2e8f0; background: #f8fafc; }
  .empty-note { color: #64748b; font-style: italic; margin: 0; }
</style>
</head>
<body>
  <div class="banner">Quick inline slide preview (text and embedded images extracted from PowerPoint). Download or open in PowerPoint for full animations and exact slide formatting.</div>
  <main class="deck">${slidesHtml}</main>
</body>
</html>`;
}

async function runPowerPointCom(tempInput, tempPdf) {
  const scriptPath = path.join(projectRoot, "scripts", "convert-presentation.ps1");
  try {
    await execFileAsync("powershell.exe", [
      "-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File",
      scriptPath, "-InputFile", tempInput, "-OutputFile", tempPdf
    ], { windowsHide: true, timeout: 180000, maxBuffer: 2 * 1024 * 1024 });
  } catch (error) {
    const details = [error.stderr, error.stdout, error.message].filter(Boolean).join(" | ").trim();
    throw new Error(details || "PowerPoint COM conversion failed.");
  }
  if (!fs.existsSync(tempPdf) || fs.statSync(tempPdf).size === 0) {
    throw new Error("PowerPoint did not produce a PDF preview.");
  }
}

async function runLibreOfficeFallback(tempInput, tempDir, tempPdf) {
  const candidates = ["soffice"];
  if (process.platform === "win32") {
    candidates.push(
      "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
      "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe"
    );
  }
  for (const binary of candidates) {
    if (binary.includes("\\") && !fs.existsSync(binary)) continue;
    try {
      await execFileAsync(binary, [
        "--headless", "--norestore", "--convert-to", "pdf", "--outdir", tempDir, tempInput
      ], { windowsHide: true, timeout: 120000, maxBuffer: 2 * 1024 * 1024 });
      const produced = path.join(tempDir, `${path.basename(tempInput, path.extname(tempInput))}.pdf`);
      if (fs.existsSync(produced) && fs.statSync(produced).size > 0) {
        if (produced !== tempPdf) fs.renameSync(produced, tempPdf);
        return true;
      }
    } catch {
      // LibreOffice not installed or failed; try next candidate
    }
  }
  return false;
}

export function isPdfFile(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const header = Buffer.alloc(5);
    const bytesRead = fs.readSync(fd, header, 0, 5, 0);
    return bytesRead === 5 && header.toString("ascii") === "%PDF-";
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

export function isPreviewPdfFresh(inputFile, previewFile) {
  try {
    if (!fs.existsSync(previewFile)) return false;
    const previewStat = fs.statSync(previewFile);
    if (previewStat.size === 0) return false;
    const inputStat = fs.statSync(inputFile);
    return previewStat.mtimeMs >= inputStat.mtimeMs && isPdfFile(previewFile);
  } catch {
    return false;
  }
}

export async function convertPowerPointToPdf(inputFile, outputFile, originalFileName = "") {
  if (pendingConversions.has(outputFile)) {
    return pendingConversions.get(outputFile);
  }

  const job = enqueue(async () => {
    if (!fs.existsSync(inputFile)) {
      throw new Error("Source presentation file is missing.");
    }
    if (isPreviewPdfFresh(inputFile, outputFile)) {
      return outputFile;
    }
    if (isPdfFile(inputFile)) {
      const stagingFile = `${outputFile}.${process.pid}.${Date.now()}.tmp`;
      fs.copyFileSync(inputFile, stagingFile);
      fs.renameSync(stagingFile, outputFile);
      return outputFile;
    }

    const ext = path.extname(originalFileName || inputFile).toLowerCase() || ".pptx";
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ssvgi-ppt-"));
    const tempInput = path.join(tempDir, `source${ext}`);
    const tempPdf = path.join(tempDir, "preview.pdf");

    try {
      fs.copyFileSync(inputFile, tempInput);

      let converted = false;
      let lastError = null;

      if (process.platform === "win32") {
        try {
          await runPowerPointCom(tempInput, tempPdf);
          converted = isPdfFile(tempPdf);
        } catch (error) {
          lastError = error;
        }
      }

      if (!converted) {
        converted = (await runLibreOfficeFallback(tempInput, tempDir, tempPdf)) && isPdfFile(tempPdf);
      }

      if (!converted) {
        throw lastError || new Error("No local PowerPoint or LibreOffice PDF converter succeeded.");
      }

      if (!fs.existsSync(inputFile)) {
        return null;
      }

      const stagingFile = `${outputFile}.${process.pid}.${Date.now()}.tmp`;
      fs.copyFileSync(tempPdf, stagingFile);
      fs.renameSync(stagingFile, outputFile);
      return outputFile;
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }).finally(() => {
    pendingConversions.delete(outputFile);
  });

  pendingConversions.set(outputFile, job);
  return job;
}

export async function convertPendingPresentations(pool, uploadsDir) {
  const [rows] = await pool.execute(
    "SELECT id, proposalFileName, proposalFilePath FROM registrations WHERE category='School Level' AND leaderClass IN ('11','12') AND proposalFilePath IS NOT NULL AND proposalFilePath<>''"
  );
  const uploadRoot = path.resolve(uploadsDir) + path.sep;
  const totals = { total: 0, converted: 0, alreadyConverted: 0, failed: 0 };
  for (const file of rows) {
    const extension = path.extname(file.proposalFileName || "").toLowerCase();
    if (![".ppt", ".pptx"].includes(extension)) continue;
    totals.total++;
    const inputFile = path.resolve(file.proposalFilePath);
    if (!inputFile.startsWith(uploadRoot) || !fs.existsSync(inputFile)) {
      totals.failed++;
      continue;
    }
    const outputFile = `${inputFile}.preview.pdf`;
    try {
      if (isPreviewPdfFresh(inputFile, outputFile)) {
        totals.alreadyConverted++;
        continue;
      }
      const produced = await convertPowerPointToPdf(inputFile, outputFile, file.proposalFileName);
      if (produced) totals.converted++;
      else totals.failed++;
    } catch (error) {
      totals.failed++;
      console.error(`PowerPoint conversion failed for registration ${file.id}:`, error.message);
    }
  }
  return totals;
}
