function addFile(files: File[], file: File | null | undefined) {
  if (!file || file.size === 0) return;
  files.push(file);
}

function fileFromDataUrl(src: string, index: number): File | null {
  if (!src || !src.startsWith("data:image/")) return null;
  const comma = src.indexOf(",");
  if (comma < 0) return null;

  const header = src.slice(5, comma);
  const payload = src.slice(comma + 1);
  const mime = header.split(";")[0] || "image/png";
  const isBase64 = /;base64/i.test(header);

  try {
    const bytes = isBase64
      ? Uint8Array.from(atob(payload), (char) => char.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(payload));
    if (bytes.length === 0) return null;
    const ext = mime.split("/")[1]?.split("+")[0] || "png";
    return new File([bytes], `pasted-image-${index}.${ext}`, { type: mime });
  } catch {
    return null;
  }
}

/**
 * WebView delivers a clipboard image as a base64 data URL inside text/html
 * (rather than as a file item), so pull the images out of the markup.
 */
function filesFromHtml(html: string): File[] {
  if (!html || !html.includes("data:image/")) return [];

  const sources: string[] = [];
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("img").forEach((img) => {
      const src = img.getAttribute("src");
      if (src) sources.push(src);
    });
  } else {
    const imgTag = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi;
    let match: RegExpExecArray | null;
    while ((match = imgTag.exec(html))) sources.push(match[1]);
  }

  const files: File[] = [];
  for (const src of sources) {
    addFile(files, fileFromDataUrl(src, files.length));
  }
  return files;
}

export function filesFromClipboard(
  data: DataTransfer | null | undefined,
): File[] {
  if (!data) return [];

  const fromFiles: File[] = [];
  const fileList = data.files;
  if (fileList) {
    for (let i = 0; i < fileList.length; i++) {
      addFile(fromFiles, fileList.item(i) ?? fileList[i]);
    }
  }
  if (fromFiles.length > 0) return fromFiles;

  const fromItems: File[] = [];
  const items = data.items;
  if (items) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item) continue;
      if (item.kind !== "file" && !item.type.startsWith("image/")) continue;
      addFile(fromItems, item.getAsFile());
    }
  }
  if (fromItems.length > 0) return fromItems;

  if (typeof data.getData === "function") {
    const fromHtml = filesFromHtml(data.getData("text/html"));
    if (fromHtml.length > 0) return fromHtml;

    const plain = data.getData("text/plain");
    if (plain && plain.startsWith("data:image/")) {
      const file = fileFromDataUrl(plain.trim(), 0);
      if (file) return [file];
    }
  }

  return [];
}

export async function readClipboardImageFiles(): Promise<File[]> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.read) {
    return [];
  }

  try {
    const items = await navigator.clipboard.read();
    const files: File[] = [];
    for (const item of items) {
      for (const type of item.types) {
        if (!type.startsWith("image/")) continue;
        const blob = await item.getType(type);
        const ext = type.split("/")[1]?.split("+")[0] || "png";
        files.push(
          new File([blob], `pasted-image.${ext}`, {
            type: blob.type || type,
          }),
        );
      }
    }
    return files;
  } catch {
    return [];
  }
}

export async function filesFromImageElements(
  images: ArrayLike<HTMLImageElement>,
): Promise<File[]> {
  const files: File[] = [];
  for (let i = 0; i < images.length; i++) {
    const src = images[i]?.currentSrc || images[i]?.src;
    if (!src || (!src.startsWith("blob:") && !src.startsWith("data:"))) {
      continue;
    }
    try {
      const blob = await (await fetch(src)).blob();
      if (!blob.size) continue;
      const type = blob.type || "image/png";
      const ext = type.split("/")[1]?.split("+")[0] || "png";
      files.push(new File([blob], `pasted-image.${ext}`, { type }));
    } catch {
      continue;
    }
  }
  return files;
}
