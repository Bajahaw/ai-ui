import {
  FileArchiveIcon,
  FileAudioIcon,
  FileCodeIcon,
  FileIcon,
  FileImageIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FileVideoIcon,
  PresentationIcon,
  type LucideIcon,
} from "lucide-react";

export type FileFamily =
  | "pdf"
  | "word"
  | "sheet"
  | "slides"
  | "image"
  | "audio"
  | "video"
  | "archive"
  | "code"
  | "text"
  | "other";

interface FamilyStyle {
  Icon: LucideIcon;
  label: string;
  /** Fallback type mark when a file has no extension. */
  mark: string;
  /** Static classes: Tailwind cannot see interpolated color names. */
  tone: string;
  surface: string;
}

const families: Record<FileFamily, FamilyStyle> = {
  pdf: {
    Icon: FileTextIcon,
    label: "PDF",
    mark: "PDF",
    tone: "text-red-600 dark:text-red-400",
    surface: "bg-red-500/10",
  },
  word: {
    Icon: FileTextIcon,
    label: "Word document",
    mark: "DOC",
    tone: "text-blue-600 dark:text-blue-400",
    surface: "bg-blue-500/10",
  },
  sheet: {
    Icon: FileSpreadsheetIcon,
    label: "Spreadsheet",
    mark: "XLS",
    tone: "text-emerald-600 dark:text-emerald-400",
    surface: "bg-emerald-500/10",
  },
  slides: {
    Icon: PresentationIcon,
    label: "Presentation",
    mark: "PPT",
    tone: "text-orange-600 dark:text-orange-400",
    surface: "bg-orange-500/10",
  },
  image: {
    Icon: FileImageIcon,
    label: "Image",
    mark: "IMG",
    tone: "text-sky-600 dark:text-sky-400",
    surface: "bg-sky-500/10",
  },
  audio: {
    Icon: FileAudioIcon,
    label: "Audio",
    mark: "AUD",
    tone: "text-pink-600 dark:text-pink-400",
    surface: "bg-pink-500/10",
  },
  video: {
    Icon: FileVideoIcon,
    label: "Video",
    mark: "VID",
    tone: "text-violet-600 dark:text-violet-400",
    surface: "bg-violet-500/10",
  },
  archive: {
    Icon: FileArchiveIcon,
    label: "Archive",
    mark: "ZIP",
    tone: "text-amber-600 dark:text-amber-400",
    surface: "bg-amber-500/10",
  },
  code: {
    Icon: FileCodeIcon,
    label: "Code",
    mark: "CODE",
    tone: "text-teal-600 dark:text-teal-400",
    surface: "bg-teal-500/10",
  },
  text: {
    Icon: FileTextIcon,
    label: "Text",
    mark: "TXT",
    tone: "text-slate-600 dark:text-slate-300",
    surface: "bg-slate-500/10",
  },
  other: {
    Icon: FileIcon,
    label: "File",
    mark: "FILE",
    tone: "text-muted-foreground",
    surface: "bg-muted",
  },
};

const extensionFamilies: Record<string, FileFamily> = {};
function register(family: FileFamily, extensions: string[]) {
  for (const extension of extensions)
    extensionFamilies[extension] = family;
}

register("pdf", ["PDF"]);
register("word", ["DOC", "DOCX", "DOCM", "DOT", "DOTX", "ODT", "RTF", "PAGES"]);
register("sheet", ["XLS", "XLSX", "XLSM", "CSV", "TSV", "ODS", "NUMBERS"]);
register("slides", ["PPT", "PPTX", "PPS", "PPSX", "POTX", "ODP", "KEY"]);
register("image", [
  "PNG", "JPG", "JPEG", "GIF", "WEBP", "BMP", "SVG", "ICO", "ICNS",
  "HEIC", "HEIF", "AVIF", "TIFF", "TIF", "APNG", "PSD", "RAW",
]);
register("audio", [
  "MP3", "WAV", "OGG", "M4A", "AAC", "FLAC", "OPUS", "WMA", "AIFF", "MID",
]);
register("video", [
  "MP4", "MOV", "WEBM", "AVI", "MKV", "M4V", "MPEG", "MPG", "WMV", "FLV",
]);
register("archive", ["ZIP", "TAR", "GZ", "TGZ", "RAR", "7Z", "BZ2", "XZ", "ZST"]);
register("code", [
  "JS", "JSX", "MJS", "CJS", "TS", "TSX", "JSON", "JSONC", "GO", "PY", "RB",
  "JAVA", "C", "H", "CPP", "HPP", "CC", "CS", "PHP", "RS", "SWIFT", "KT",
  "SH", "BASH", "ZSH", "PS1", "SQL", "HTML", "HTM", "CSS", "SCSS", "SASS",
  "LESS", "XML", "YAML", "YML", "TOML", "INI", "ENV", "LUA", "R", "DART",
  "VUE", "SVELTE",
]);
register("text", ["TXT", "MD", "MDX", "RST", "LOG", "TEXT"]);
register("other", ["EXE", "DLL", "MSI", "APK", "DMG", "ISO", "BIN"]);

const mimeFamilies: Array<[RegExp, FileFamily]> = [
  [/^application\/pdf$/, "pdf"],
  [/^(application\/(msword|vnd\.ms-word|rtf)|text\/rtf)$/, "word"],
  [
    /^(application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.spreadsheetml|text\/csv|text\/tab-separated-values)/,
    "sheet",
  ],
  [
    /^(application\/vnd\.ms-powerpoint|application\/vnd\.openxmlformats-officedocument\.presentationml)/,
    "slides",
  ],
  [/^image\//, "image"],
  [/^audio\//, "audio"],
  [/^video\//, "video"],
  [/^(application\/(zip|x-tar|gzip|x-7z-compressed|x-rar-compressed|x-bzip2)|application\/zstd)/, "archive"],
  [
    /^(application\/(json|javascript|x-javascript|xml|x-sh|x-python|x-ruby|x-php|x-httpd-php)|text\/(x-python|x-sh|x-shellscript|html|css|xml|javascript|x-typescript))/,
    "code",
  ],
  [/^text\//, "text"],
];

export interface FileTypeInfo {
  family: FileFamily;
  label: string;
  /** Short mark shown on the document glyph. */
  extension: string;
  Icon: LucideIcon;
  tone: string;
  surface: string;
}

/** Uppercase extension without the dot; empty when the name has none. */
export function fileExtension(filename: string): string {
  const name = filename.split(/[?#]/)[0];
  const match = name.match(/\.([a-z0-9]{1,12})$/i);
  return match ? match[1].toUpperCase() : "";
}

function mimeFamily(mimeType: string): FileFamily {
  const type = mimeType.split(";")[0].trim().toLowerCase();
  if (!type) return "other";
  for (const [pattern, family] of mimeFamilies)
    if (pattern.test(type)) return family;
  return "other";
}

export function fileFamily(
  filename: string,
  mimeType?: string,
): FileFamily {
  const extension = fileExtension(filename);
  if (extension && Object.hasOwn(extensionFamilies, extension))
    return extensionFamilies[extension];
  return mimeFamily(mimeType ?? "");
}

export function fileTypeInfo(
  filename: string,
  mimeType?: string,
): FileTypeInfo {
  const family = fileFamily(filename, mimeType);
  const style = families[family];
  return {
    family,
    label: style.label,
    extension: (fileExtension(filename) || style.mark).slice(0, 5),
    Icon: style.Icon,
    tone: style.tone,
    surface: style.surface,
  };
}
